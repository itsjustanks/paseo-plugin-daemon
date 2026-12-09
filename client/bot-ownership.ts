import type { PluginClientContext } from "@getpaseo/plugin/client";
import { botOwnership } from "../shared/bot-ownership";

export function registerBots(client: PluginClientContext) {
  let disposed = false, close: (() => void) | undefined, timer: ReturnType<typeof setTimeout> | undefined;
  let delay = 1000;
  async function connect() {
    let owner;
    try { owner = (await client.rpc(botOwnership, {})).owner; }
    catch {
      if (!disposed) {
        timer = setTimeout(() => { void connect(); }, delay);
        delay = Math.min(delay * 2, 60_000);
      }
      return;
    }
    if (!disposed && owner === "superpowers") {
      close = require("@superpowers/bots/client").default(client);
    }
  }
  if ("subscribe" in client && typeof client.subscribe === "function" && typeof client.addTimelineRenderer === "function") {
    void connect().catch(error => { console.warn("Superpowers Bots registration failed", error); });
  }
  return () => { disposed = true; clearTimeout(timer); close?.(); };
}
