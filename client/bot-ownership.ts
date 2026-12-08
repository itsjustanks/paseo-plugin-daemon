import type { ComponentType } from "react";
import type { PluginClientContext, PluginSurfaceProps } from "@getpaseo/plugin/client";
import { botOwnership } from "../shared/bot-ownership";

export type BotsShelf = ComponentType<Pick<PluginSurfaceProps, "theme" | "layout"> & { openAgent: import("./sidebar-sdk").ViewProps["navigation"]["openAgent"] }>;
export function registerBots(client: PluginClientContext) {
  let publish!: (component: BotsShelf | null) => void;
  const shelf = new Promise<BotsShelf | null>(resolve => { publish = resolve; });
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
      close = require("@superpowers/bots/client").default(client, publish);
    } else {
      publish(null);
    }
  }
  if ("subscribe" in client && typeof client.subscribe === "function" && typeof client.addTimelineRenderer === "function") {
    void connect().catch(error => { publish(null); console.warn("Superpowers Bots registration failed", error); });
  } else { publish(null); }
  return Object.assign(() => { disposed = true; publish(null); clearTimeout(timer); close?.(); }, { shelf });
}
