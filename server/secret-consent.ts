import { createHash, randomBytes } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, chmodSync } from "node:fs";
import { join, resolve } from "node:path";
import { createServer, type Server, type Socket } from "node:net";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { Vault, vaultPaths } from "./vault";
import { paseoHome } from "./memories/env";
import { redactSecrets } from "../shared/redaction";
import { accessFields, type Kind } from "../shared/vault-record";
import {
  secretWire,
  secretRequests,
  decideSecretRequest,
  type SecretWire,
} from "../shared/secret-requests";

const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const ORIGIN =
  "Local MCP capability holder; process and model identity are not authenticated";
type Status = "pending" | "approved" | "denied";
type Request = {
  id: string;
  session: string;
  name: string;
  kind: Kind;
  field: string;
  purpose: string;
  revision: string;
  expiresAt: number;
  status: Status;
};
type Label = { name: string; kind: Kind };
export type ConsentVault = Pick<
  Vault,
  "labels" | "ciphertextRevision" | "issue" | "close"
>;
export type ConsentOptions = {
  enabled(): Promise<boolean>;
  home?: string;
  openVault?: () => ConsentVault;
  now?: () => number;
  ttlMs?: number;
  maxPending?: number;
};
/** In-memory consent state. An approved row contains no credential material. */
export class SecretConsentBroker {
  private requests = new Map<string, Request>();
  private closed = false;
  private now: () => number;
  readonly hostScope: string;
  private open: () => ConsentVault;
  constructor(private options: ConsentOptions) {
    this.now = options.now ?? Date.now;
    this.hostScope = hash(resolve(options.home ?? paseoHome()));
    this.open =
      options.openVault ??
      (() => {
        if (!existsSync(vaultPaths().database))
          throw Error("Vault unavailable.");
        return Vault.open();
      });
  }
  private vault<T>(fn: (vault: ConsentVault) => T): T {
    const vault = this.open();
    try {
      return fn(vault);
    } finally {
      vault.close();
    }
  }
  async available() {
    let enabled = false;
    try {
      enabled = await this.options.enabled();
    } catch {
      /* fail closed */
    }
    enabled = enabled && !this.closed;
    if (!enabled) this.requests.clear();
    return enabled;
  }
  private prune() {
    for (const [id, row] of this.requests)
      if (row.expiresAt <= this.now()) this.requests.delete(id);
  }
  clear() {
    this.requests.clear();
  }
  close() {
    this.closed = true;
    this.clear();
  }
  async pending() {
    if (!(await this.available())) return { requests: [] };
    this.prune();
    return {
      requests: [...this.requests.values()]
        .filter((row) => row.status === "pending")
        .map(({ id, name, kind, field, purpose, expiresAt }) => ({
          id,
          name,
          kind,
          field,
          purpose,
          expiresAt,
          origin: ORIGIN,
          hostScope: this.hostScope,
        })),
    };
  }
  async decide(id: string, decision: "approve" | "deny") {
    if (!(await this.available())) throw Error("Secret access is disabled.");
    this.prune();
    const row = this.requests.get(id);
    if (!row || row.status !== "pending")
      throw Error("Request is unavailable. Refresh requests.");
    let current: string | null;
    try {
      current = this.vault((vault) => vault.ciphertextRevision(row.name));
    } catch {
      throw Error("Request is unavailable. Refresh requests.");
    }
    if (current !== row.revision) {
      this.requests.delete(id);
      throw Error("Credential changed. A new request is required.");
    }
    row.status = decision === "approve" ? "approved" : "denied";
    return { ok: true as const };
  }
  async handle(
    input: SecretWire,
    signal?: AbortSignal
  ): Promise<Record<string, unknown>> {
    if (!(await this.available()) || signal?.aborted)
      return { ok: false, error: "Secret access is disabled." };
    if (input.op === "search") {
      this.prune();
      const query = input.query?.toLocaleLowerCase() ?? "";
      const entries = this.vault((vault) => vault.labels())
        .filter(
          (row) =>
            (!input.kind || row.kind === input.kind) &&
            row.name.toLocaleLowerCase().includes(query)
        )
        .slice(0, input.limit);
      return { ok: true, entries };
    }
    if (input.op === "request") {
      this.prune();
      if (this.requests.size >= (this.options.maxPending ?? 64))
        return { ok: false, error: "Too many pending requests. Try later." };
      const session = hash(input.session);
      if (
        [...this.requests.values()].filter((row) => row.session === session)
          .length >= 8
      )
        return { ok: false, error: "Session request limit reached." };
      // labels() projects names/kinds inside the vault. No issue(), revision decode or plaintext index.
      const metadata = this.vault((vault) => {
        const before = vault.ciphertextRevision(input.name);
        const row = vault.labels().find((row) => row.name === input.name);
        if (!row || !accessFields[row.kind].includes(input.field)) return null;
        const revision = vault.ciphertextRevision(row.name);
        return revision && revision === before ? { ...row, revision } : null;
      });
      if (!metadata) return { ok: false, error: "Name or field unavailable." };
      const id = randomBytes(32).toString("hex"),
        expiresAt = this.now() + Math.min(this.options.ttlMs ?? 120000, 300000);
      const row: Request = {
        id,
        session,
        name: metadata.name,
        kind: metadata.kind,
        field: input.field,
        purpose: redactSecrets(input.purpose).slice(0, 160),
        revision: metadata.revision,
        expiresAt,
        status: "pending",
      };
      this.requests.set(id, row);
      return { ok: true, requestId: id, status: "pending", expiresAt };
    }
    const row = this.requests.get(input.requestId);
    if (!row || row.session !== hash(input.session))
      return { ok: true, status: "unavailable" };
    if (row.expiresAt <= this.now()) {
      this.requests.delete(row.id);
      return { ok: true, status: "expired" };
    }
    if (row.status === "pending") return { ok: true, status: "pending" };
    this.requests.delete(row.id); // consume BEFORE any issuance; errors never re-arm a claim
    if (row.status === "denied") return { ok: true, status: "denied" };
    try {
      const value = this.vault((vault) => {
        if (vault.ciphertextRevision(row.name) !== row.revision)
          return undefined;
        const purpose = JSON.stringify({
          request: row.id,
          field: row.field,
          session: row.session.slice(0, 12),
          host: this.hostScope.slice(0, 12),
          purpose: row.purpose.slice(0, 40),
        });
        const record = vault.issue(row.name, purpose, row.revision, row.field);
        if (
          record.kind !== row.kind ||
          !accessFields[record.kind].includes(row.field)
        )
          return undefined;
        const value =
          row.field === "value" ? record.value : record.access?.[row.field];
        return typeof value === "string" || typeof value === "number"
          ? value
          : undefined;
      });
      return value === undefined
        ? { ok: true, status: "unavailable" }
        : { ok: true, status: "delivered", value };
    } catch {
      return { ok: true, status: "unavailable" };
    }
  }
}

/** Owner-only filesystem authentication restricts to this OS user. A session capability is additional binding, not process identity. */
export function registerSecretConsent(
  server: PluginServerContext,
  options: ConsentOptions
) {
  const broker = new SecretConsentBroker(options),
    home = resolve(options.home ?? paseoHome());
  const socketDir = join(
    "/tmp",
    `sp-secrets-${process.getuid?.() ?? "user"}-${hash(home).slice(0, 16)}`
  );
  const socketPath = join(socketDir, randomBytes(8).toString("hex") + ".sock");
  let listener: Server | undefined,
    starting: Promise<string> | undefined,
    disposed = false;
  const sockets = new Set<Socket>();
  let windowStart = Date.now(),
    requests = 0;
  server.handle(secretRequests, () => broker.pending());
  server.handle(decideSecretRequest, ({ id, decision }) =>
    broker.decide(id, decision)
  );
  async function start() {
    if (!(await broker.available()) || disposed)
      throw Error("Secret access is disabled.");
    if (listener) return socketPath;
    try {
      mkdirSync(socketDir, { mode: 0o700 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    const stat = lstatSync(socketDir);
    if (
      !stat.isDirectory() ||
      stat.isSymbolicLink() ||
      stat.uid !== process.getuid?.() ||
      stat.mode & 0o077
    )
      throw Error("Private consent socket directory unavailable.");
    if (existsSync(socketPath))
      throw Error(
        "Consent socket is already owned. Restart with a fresh private socket directory."
      );
    const local = createServer((socket) => {
      sockets.add(socket);
      const cancelled = new AbortController();
      const deadline = setTimeout(() => socket.destroy(), 5000);
      (deadline as unknown as { unref?: () => void }).unref?.();
      socket.on("error", () => {});
      socket.once("close", () => {
        clearTimeout(deadline);
        cancelled.abort();
        sockets.delete(socket);
      });
      if (sockets.size > 16) {
        socket.destroy();
        return;
      }
      socket.setTimeout(5000, () => socket.destroy());
      let buffer = Buffer.alloc(0),
        done = false;
      const reply = (value: Record<string, unknown>) => {
        if (!socket.destroyed) socket.end(JSON.stringify(value) + "\n");
      };
      socket.on("data", (chunk) => {
        if (done) return;
        buffer = Buffer.concat([buffer, chunk]);
        if (buffer.length > 8192) {
          done = true;
          reply({ ok: false, error: "Request too large." });
          return;
        }
        const newline = buffer.indexOf(10);
        if (newline < 0) return;
        done = true;
        if (Date.now() - windowStart >= 60000) {
          windowStart = Date.now();
          requests = 0;
        }
        if (++requests > 240) {
          reply({ ok: false, error: "Request rate limit reached." });
          return;
        }
        if (buffer.subarray(newline + 1).length) {
          reply({ ok: false, error: "One request per connection." });
          return;
        }
        let input: SecretWire;
        try {
          input = secretWire.parse(
            JSON.parse(buffer.subarray(0, newline).toString("utf8"))
          );
        } catch {
          reply({ ok: false, error: "Invalid request." });
          return;
        }
        void broker
          .handle(input, cancelled.signal)
          .then(reply, () =>
            reply({ ok: false, error: "Secret request unavailable." })
          );
      });
    });
    try {
      await new Promise<void>((accept, reject) => {
        local.once("error", reject);
        local.listen(socketPath, () => {
          local.removeListener("error", reject);
          accept();
        });
      });
      if (disposed) {
        await new Promise<void>((done) => local.close(() => done()));
        throw Error("Consent broker is closed.");
      }
      chmodSync(socketPath, 0o600);
      listener = local;
      return socketPath;
    } catch (error) {
      local.close();
      throw error;
    }
  }
  return {
    broker,
    revoke: () => broker.clear(),
    socketPath: async () => {
      if (!(await broker.available()) || disposed)
        throw Error("Secret access is disabled.");
      starting ??= start().catch((error) => {
        starting = undefined;
        throw error;
      });
      return starting;
    },
    async dispose() {
      disposed = true;
      broker.close();
      if (starting) await starting.catch(() => {});
      for (const socket of sockets) socket.destroy();
      if (listener) {
        const local = listener;
        listener = undefined;
        await new Promise<void>((done) => local.close(() => done()));
      } /* net.Server owns unlink of its socket */
    },
  };
}
