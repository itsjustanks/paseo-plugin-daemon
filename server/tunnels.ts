import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Tunnel } from "../shared/link";
import { Port } from "../shared/link";
import { TUNNEL_MAX_LIFETIME_MS, TUNNEL_MINUTES_MESSAGE, isTunnelMinutes, nextExpiry } from "../shared/tunnel-lease";
import { cloudflaredPath } from "./binaries";
import { createGate, type Gate } from "./gate";
import type { guestPage } from "./guest-page";
import { createServiceLease } from "./lease";
import { stopChild } from "./ssh";

type TunnelView<Expiry> = Omit<Tunnel, "expiresAt"> & { expiresAt: Expiry };
interface Running<Expiry> { view: TunnelView<Expiry>; gate?: Gate; child?: ChildProcess; directory?: string; expiry?: ReturnType<typeof setTimeout>; health?: ReturnType<typeof setInterval>; stopping?: Promise<void>; }
export function tunnelOrigin(output: string): string | undefined {
  return output.match(/https:\/\/[a-z0-9]+(?:-[a-z0-9]+)*\.trycloudflare\.com\b/)?.[0];
}
export const cloudflaredArgs = (port: number, config: string) => [
  "tunnel", "--config", config, "--no-autoupdate", "--protocol", "http2", "--url", `http://127.0.0.1:${port}`,
];

class QuickTunnels<Expiry extends number | undefined> {
  constructor(private lease: typeof createServiceLease) {}
  protected records = new Map<string, Running<Expiry>>();
  private closed = false;
  private pending = new Set<Promise<unknown>>();

  list(): TunnelView<Expiry>[] { return [...this.records.values()].map((record) => ({ ...record.view })); }

  protected startLink(port: number, deadline: (createdAt: number) => Expiry): TunnelView<Expiry> {
    if (this.closed) throw new Error("Hosts is stopping.");
    const existing = [...this.records.values()].find((r) => r.view.port === port && ["starting", "connected"].includes(r.view.state));
    if (existing) return { ...existing.view };
    if (this.records.size >= 4) throw new Error("Disconnect an existing link before opening another (limit: four).");
    const id = randomUUID();
    const now = Date.now();
    const record: Running<Expiry> = { view: { id, port, createdAt: now, expiresAt: deadline(now), state: "starting", message: "Starting a temporary link…", url: null } };
    this.records.set(id, record);
    const pending = this.launch(record).catch(async (error) => {
      if (!record.stopping) await this.fail(record, error instanceof Error ? error.message : "Tunnel could not start.");
    });
    this.pending.add(pending);
    void pending.finally(() => this.pending.delete(pending));
    return { ...record.view };
  }

  private async launch(record: Running<Expiry>) {
    const verify = await this.lease(record.view.port);
    if (record.stopping || this.closed) return;
    const gate = record.gate = await createGate({ port: record.view.port, id: record.view.id, expiresAt: record.view.expiresAt, verify });
    if (record.stopping || this.closed) { await gate.close(); return; }
    record.directory = await mkdtemp(join(tmpdir(), "daemon-link-"));
    const config = join(record.directory, "config.yaml");
    await writeFile(config, "{}\n", { mode: 0o600 });
    const executable = await cloudflaredPath();
    if (record.stopping || this.closed) { await this.dispose(record); return; }
    const child = record.child = spawn(executable, cloudflaredArgs(gate.port, config), { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let buffer = "";
    let registered = false;
    const read = (chunk: Buffer) => {
      buffer = (buffer + chunk.toString()).slice(-8192);
      const origin = tunnelOrigin(buffer);
      if (origin && !record.view.url) { gate.setOrigin(origin); record.view.url = origin; }
      registered ||= /Registered tunnel connection/.test(buffer);
      if (registered && record.view.url && !record.stopping) {
        record.view.state = "connected";
        record.view.message = record.view.expiresAt === undefined ? "Ready to open. Access lasts until the guest view closes." : "Ready to open. Access expires automatically.";
      }
    };
    child.stdout?.on("data", read); child.stderr?.on("data", read);
    child.once("error", () => { if (!record.stopping) void this.fail(record, "Tunnel helper is unavailable. Run tunnel setup, then retry."); });
    child.once("close", () => { if (!record.stopping) void this.fail(record, "Tunnel disconnected. Check outbound TCP port 7844 and retry, or use an SSH connection."); });
    this.armExpiry(record);
    const started = Date.now();
    let checking = false;
    record.health = setInterval(() => {
      if (checking || record.stopping) return;
      checking = true;
      void (async () => {
        if (!await verify()) await this.fail(record, "The original service stopped. Start a new link for the restarted service.");
        else if (record.view.state === "starting" && Date.now() - started > 45_000) await this.fail(record, "Tunnel could not connect. Check outbound TCP port 7844, or use an SSH connection.");
      })().finally(() => { checking = false; });
    }, 2000);
  }

  /** (Re)arm the expiry timer from the record's current `expiresAt`. */
  protected armExpiry(record: Running<Expiry>) {
    clearTimeout(record.expiry);
    if (record.view.expiresAt === undefined) return;
    record.expiry = setTimeout(() => { void this.fail(record, "Link expired. Open the service again for a fresh link."); }, Math.max(0, record.view.expiresAt - Date.now()));
  }

  private async dispose(record: Running<Expiry>) {
    clearTimeout(record.expiry); clearInterval(record.health);
    await record.gate?.close();
    await stopChild(record.child);
    if (record.directory) await rm(record.directory, { recursive: true, force: true });
  }

  private fail(record: Running<Expiry>, message: string): Promise<void> {
    record.view.state = "error"; record.view.message = message; record.view.url = null;
    return record.stopping ??= this.dispose(record);
  }

  open(id: string) {
    const record = this.records.get(id);
    if (!record || record.view.state !== "connected" || !record.gate) throw new Error("This link is not ready. Check its status and retry.");
    return { url: record.gate.openUrl() };
  }

  async stop(id: string) {
    const record = this.records.get(id);
    if (record) {
      record.stopping ??= this.dispose(record);
      await record.stopping;
      this.records.delete(id);
    }
    return { ok: true as const };
  }

  async close() {
    this.closed = true;
    await Promise.all([...this.records.keys()].map((id) => this.stop(id)));
    await Promise.allSettled(this.pending);
  }
}

export class TunnelManager extends QuickTunnels<number> {
  constructor(lease = createServiceLease) { super(lease); }

  async start({ port, minutes }: { port: number; minutes: number }): Promise<Tunnel> {
    Port.parse(port);
    if (!isTunnelMinutes(minutes)) throw new Error(TUNNEL_MINUTES_MESSAGE);
    return this.startLink(port, createdAt => createdAt + minutes * 60_000);
  }

  /** Renew an existing service link in place, up to the 24-hour lifetime cap. */
  extend(id: string, minutes: number): Tunnel {
    if (!isTunnelMinutes(minutes)) throw new Error(TUNNEL_MINUTES_MESSAGE);
    const record = this.records.get(id);
    if (!record || record.stopping || !["starting", "connected"].includes(record.view.state)) throw new Error("This link is no longer live. Open the service again for a fresh link.");
    const expiresAt = nextExpiry(Date.now(), record.view.createdAt, minutes);
    if (expiresAt === null) throw new Error("This link has reached its 24-hour lifetime. Close it and open the service again for a fresh link.");
    if (expiresAt > record.view.expiresAt) {
      record.view.expiresAt = expiresAt;
      record.gate?.extend(expiresAt);
      if (record.child) this.armExpiry(record);
    }
    return { ...record.view };
  }
}

/** Only the PIN-protected guest listener can start a link without expiry. */
export class GuestTunnel extends QuickTunnels<number | undefined> {
  constructor(private listener: Awaited<ReturnType<typeof guestPage>>) {
    super(async port => {
      if (port !== listener.port || !listener.active()) throw Error("Guest listener unavailable.");
      return async () => listener.active();
    });
  }

  async start(expiresAt: number | undefined) {
    const now = Date.now();
    if (expiresAt !== undefined && (!Number.isFinite(expiresAt) || expiresAt <= now || expiresAt - now > TUNNEL_MAX_LIFETIME_MS))
      throw Error("Guest view expiry is invalid or has already passed.");
    return this.startLink(this.listener.port, () => expiresAt);
  }
}
