import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { adoptSubscriptionPreferences, accountInventory, registerSubscriptionAccounts } from "../server/subscription-accounts";
import { projectQuotas, readSubscriptionQuotas } from "../server/subscription-quotas";
import { subscriptionOwner, setSubscriptionOwner } from "../shared/subscription-accounts";
import { PaseoCli } from "../server/paseo-cli";

describe("Paseo subscription ownership", () => {
  let home: string;
  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "subscriptions-"));
    writeFileSync(join(home, "config.json"), JSON.stringify({ plugins: {} }));
  });
  afterEach(() => rmSync(home, { recursive: true, force: true }));
  function fixture() {
    const handlers = new Map<string, (input: unknown) => unknown>();
    const hooks = new Map<string, (input: unknown) => unknown>();
    const host = {
      handle(contract: { name: string }, run: (value: unknown) => unknown) { handlers.set(contract.name, run); },
      before(name: string, run: (e: unknown) => unknown) { hooks.set(name, run); return () => {}; },
    } as unknown as PluginServerContext;
    const stop = vi.fn(async () => {});
    const start = vi.fn((owned: PluginServerContext) => {
      owned.before("agent.create", ({ request }) => request);

      return stop;
    });
    const open = () => registerSubscriptionAccounts(host, home, start);
    return { handlers, hooks, start, stop, open };
  }
  it("requires opt-in, then registers account hooks after reload and stops on opt-out", async () => {
    const f = fixture();
    const release = f.open();
    expect(f.handlers.get(subscriptionOwner.name)!({})).toEqual({ mode: "off", requested: false });
    expect(f.start).not.toHaveBeenCalled();
    expect(f.handlers.get(setSubscriptionOwner.name)!({ enabled: true })).toMatchObject({ mode: "pending" });
    await release();
    const close = f.open();
    expect(f.start).toHaveBeenCalledTimes(1);
    expect(f.hooks.get("agent.create")!({ request: {} })).toEqual({});
    expect(f.handlers.get(setSubscriptionOwner.name)!({ enabled: false })).toMatchObject({ mode: "off" });
    expect(f.hooks.get("agent.create")!({ request: {} })).toBeUndefined();
    expect(f.stop).toHaveBeenCalledTimes(1);
    await close();
  });
  it("detects an aliased installation and stops serving account actions when it becomes enabled", async () => {
    const f = fixture(), release = f.open();
    f.handlers.get(setSubscriptionOwner.name)!({ enabled: true });
    await release();
    const close = f.open();
    const path = join(home, "other"); mkdirSync(path);
    writeFileSync(join(path, "paseo-plugin.json"), '{"id":"zerosub"}');
    writeFileSync(join(home, "config.json"), JSON.stringify({ plugins: { custom: { path, enabled: true } } }));
    expect(f.hooks.get("agent.create")!({ request: {} })).toBeUndefined();
    expect(f.stop).toHaveBeenCalledOnce();
    expect(() => f.handlers.get(setSubscriptionOwner.name)!({ enabled: true })).toThrow();
    await close();
  });
  it("seeds existing switching choices once without carrying spending permissions", () => {
    const old = join(home, "plugin-settings", "zerosub");
    mkdirSync(old, { recursive: true });
    writeFileSync(join(old, "preferences.json"), JSON.stringify({ version: 1, values: {
      autoSwitch: false, paidApiFallback: true, useCredits: true, autoRedeem: true,
    } }));
    adoptSubscriptionPreferences(home);
    const dest = join(home, "plugin-settings", "daemon-link", "preferences.json");
    expect(JSON.parse(readFileSync(dest, "utf8")).values).toMatchObject({
      autoSwitch: false, paidApiFallback: false, useCredits: false, autoRedeem: false,
    });
    writeFileSync(dest, "owner edited");
    adoptSubscriptionPreferences(home);
    expect(readFileSync(dest, "utf8")).toBe("owner edited");
  });
  it("fails closed for malformed inventories and unreadable manifests", () => {
    writeFileSync(join(home, "config.json"), '{"plugins":{"alias":{"path":"missing"}}}');
    expect(accountInventory(home)).toBe("unknown");
    writeFileSync(join(home, "config.json"), "{");
    expect(accountInventory(home)).toBe("unknown");
    const f = fixture(), close = f.open();
    expect(() => f.handlers.get(setSubscriptionOwner.name)!({ enabled: true })).toThrow();
    expect(f.start).not.toHaveBeenCalled();
    close();
  });
});

describe("native capacity reports", () => {
  it("projects window/reset data and preserves unknown readings without forwarding raw details", () => {
    const input = [{ id: "a", account: { label: "Test" }, sourceLabel: "Codex", report: {
      status: "available", details: [{ value: "private field" }], windows: [
        { label: "Week", usedPct: 0, resetsAt: "2030-01-01T00:00:00Z" },
        { label: "Session", remainingPct: 0 }, { label: "Other", resetsAt: "invalid" },
      ],
    } }];
    const output = projectQuotas(input);
    expect(output.accounts[0].windows.map(w => w.remainingPct)).toEqual([100, 0, null]);
    expect(output.accounts[0].windows[2].resetsAt).toBeNull();
    expect(JSON.stringify(output)).not.toContain("private field");
  });
  it("reads from this host's stock CLI and handles unsupported hosts", async () => {
    const run = vi.fn(async () => ({ stdout: "[]", stderr: "", code: 0, timedOut: false }));
    const cli = new PaseoCli(run, ["paseo"]);
    expect(await readSubscriptionQuotas(cli, run)()).toEqual({ accounts: [] });
    expect(run.mock.calls.at(-1)).toEqual(["paseo", ["--home", expect.any(String), "usage", "ls", "--json"], 15_000]);
  });
});
