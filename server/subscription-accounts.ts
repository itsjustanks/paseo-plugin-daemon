import type { PluginServerContext } from "@getpaseo/plugin/server";
import startEngine from "./subscription-engine.js";
import { preferences } from "@kapybara/zerosub/shared/preferences";
import { randomUUID } from "node:crypto";
import { existsSync, linkSync, unlinkSync, mkdirSync, readFileSync, renameSync, statSync, watchFile, unwatchFile, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { z } from "zod";
import { setSubscriptionOwner, subscriptionOwner } from "../shared/subscription-accounts";
import { paseoHome } from "./memories/env";

const config = z.object({ plugins: z.record(z.string(), z.object({
  enabled: z.boolean().optional(), path: z.string().optional(), source: z.string().optional(),
})).optional() });
const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
type Inventory = "clear" | "standalone" | "unknown";

/** Check manifest identity too: Paseo allows installations under a custom ID. */
export function accountInventory(home: string): Inventory {
  try {
    const { plugins } = config.parse(json(join(home, "config.json")));
    for (const [id, entry] of Object.entries(plugins ?? {})) {
      if (entry.enabled === false) continue;
      if (id === "zerosub" || entry.source?.includes("@kapybara/zerosub")) return "standalone";
      if (!entry.path) return "unknown";
      const manifest = json(join(resolve(home, entry.path), "paseo-plugin.json"));
      if (typeof manifest.id !== "string") return "unknown";
      if (manifest.id === "zerosub") return "standalone";
    }
    return "clear";
  } catch { return "unknown"; }
}

/** Seed validated switching preferences once. Never overwrite owner edits or enable
 * metered fallback, credits, or automatic reset spending during a cutover. */
export function adoptSubscriptionPreferences(home: string) {
  const source = join(home, "plugin-settings", "zerosub", "preferences.json");
  const folder = join(home, "plugin-settings", "daemon-link");
  const destination = join(folder, "preferences.json");
  if (existsSync(destination) || !existsSync(source)) return;
  const data = z.object({ version: z.literal(preferences.version), values: preferences.schema }).parse(json(source));
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const tmp = destination + "." + randomUUID();
  writeFileSync(tmp, JSON.stringify({ version: data.version, values: { ...data.values, paidApiFallback: false, useCredits: false, autoRedeem: false } }), { flag: "wx", mode: 0o600 });
  try { linkSync(tmp, destination); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
  finally { unlinkSync(tmp); }
}

export function registerSubscriptionAccounts(server: PluginServerContext, home = paseoHome(), start = startEngine) {
  const configPath = join(home, "config.json");
  const folder = join(home, "plugin-data", "daemon-link");
  const file = join(folder, "subscription-owner.json");
  let requested = false;
  try { requested = json(file).enabled === true; } catch { /* Fresh host, off by default. */ }
  let stop: (() => Promise<void>) | undefined;
  let stopping: Promise<void> | undefined;
  let stamp: bigint | undefined;
  let last: Inventory = "unknown";

  function inventory(): Inventory {
    try {
      const next = statSync(configPath, { bigint: true }).ctimeNs;
      if (stamp !== next) { last = accountInventory(home); stamp = next; }
      return last;
    } catch { stamp = undefined; return "unknown"; }
  }

  function release() {
    if (stop) {
      const dispose = stop;
      stop = undefined;
      stopping = dispose();
      void stopping.catch(() => {});
    }
  }

  function active() {
    if (stop && inventory() !== "clear") {
      release();
      // Standalone ownership cannot automatically fall back after a later restart.
      try { unlinkSync(file); requested = false; } catch { /* Still deny hooks in this process. */ }
    }
    if (!requested) release();
    return Boolean(stop);
  }

  function status(): z.output<typeof subscriptionOwner.output> {
    const running = active();
    const other = inventory();
    const mode = other === "standalone" ? "standalone" : other === "unknown" ? "unavailable"
      : running ? "embedded" : requested ? "pending" : "off";
    return { mode, requested };
  }

  server.handle(subscriptionOwner, status);
  server.handle(setSubscriptionOwner, ({ enabled }) => {
    if (enabled && accountInventory(home) !== "clear") throw new Error("Disable standalone ZeroSub and verify the host plugin inventory before enabling built-in accounts.");
    if (enabled) adoptSubscriptionPreferences(home);
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const tmp = file + "." + randomUUID();
    writeFileSync(tmp, JSON.stringify({ enabled }), { flag: "wx", mode: 0o600 });
    renameSync(tmp, file);
    requested = enabled;
    return status();
  });

  // Register in Paseo's startup phase. Stop background work and gate every hook
  // and account RPC if another account manager subsequently claims the host.
  if (requested && inventory() === "clear") {
    const owned: PluginServerContext = {
      ...server,
      registerSettings: definition => server.registerSettings(definition),
      before: (name, run) => server.before(name, (e, ctx) => active() ? run(e, ctx) : undefined),
      on: (name, run) => server.on(name, (e, ctx) => { if (active()) return run(e, ctx); }),
      handle: (rpc, run) => server.handle(rpc, (input, ctx) => {
        if (!active()) throw new Error("Built-in accounts are inactive on this host.");
        return run(input, ctx);
      }),
    };
    stop = start(owned);
    watchFile(configPath, { interval: 500, persistent: false }, active);
  }
  return () => {
    unwatchFile(configPath, active);
    release();
    return stopping;
  };
}
