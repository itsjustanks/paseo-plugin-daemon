import { join } from "node:path";
import { homedir } from "node:os";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { providerChildren, type ProviderChild } from "../shared/provider-subagents";

export function registerProviderChildren(server: PluginServerContext) {
  let read: ((agent: string) => Promise<ProviderChild[]>) | undefined;
  server.handle(providerChildren, async ({ agentId, workspaceId, hostId }, { paseo }) => {
    const ref = paseo.agents.ref(agentId);
    const current = (await ref.refresh())?.agent;
    if ((ref as { address?: { serverId: string } }).address?.serverId !== hostId || current?.workspaceId !== workspaceId || current.archivedAt)
      throw new Error("This chat is unavailable on the selected host.");
    read ??= require("@superpowers/bots/provider-children").providerReader(process.env.PASEO_HOME || join(homedir(), ".paseo"));
    return { children: await read!(agentId) };
  });
}
