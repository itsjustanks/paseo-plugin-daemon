import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { botOwnership } from "../shared/bot-ownership";

export function botOwner(capable: boolean, home: string): "superpowers" | "standalone" | "unsupported" | "unavailable" {
  if (!capable) return "unsupported";
  try {
    const config = JSON.parse(readFileSync(join(home, "config.json"), "utf8"));
    if (!config || typeof config !== "object" || Array.isArray(config)) return "unavailable";
    const legacy = config.plugins?.["personal-assistants"];
    return legacy && legacy.enabled !== false ? "standalone" : "superpowers";
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT" ? "superpowers" : "unavailable";
  }
}

export function registerBots(server: PluginServerContext) {
  const capable = "addHook" in server && typeof server.addHook === "function" &&
    typeof (require("@getpaseo/plugin") as { defineSubscription?: unknown }).defineSubscription === "function";
  const owner = botOwner(capable, process.env.PASEO_HOME || join(homedir(), ".paseo"));
  let close: (() => void) | undefined;
  if (capable && owner === "standalone") {
    // Allow a revision-checked preference transfer before either engine changes owner.
    server.registerSettings(require("@superpowers/bots/approvals").approvalSettings);
  }
  if (owner === "superpowers") {
    // Defer modern SDK evaluation on hosts running the plugin's 0.11 minimum.
    close = require("@superpowers/bots/server").default(server);
  }
  server.handle(botOwnership, () => ({ owner }));
  return () => close?.();
}
