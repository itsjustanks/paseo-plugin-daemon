import { join } from "node:path";
import { homedir } from "node:os";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import type { PaseoApi } from "@getpaseo/client";
import { providerChildren, renameChat, type ProviderChild } from "../shared/provider-subagents";

type Target = { agentId: string; workspaceId: string; hostId: string };
export async function checkChatTarget(paseo: PaseoApi, { agentId, workspaceId, hostId }: Target) {
  const ref = paseo.agents.ref(agentId);
  const current = (await ref.refresh())?.agent;
  if ((ref as { address?: { serverId: string } }).address?.serverId !== hostId ||
      current?.workspaceId !== workspaceId || current.archivedAt) {
    throw new Error("This chat is unavailable on the selected host.");
  }
}

export function registerProviderChildren(server: PluginServerContext) {
  let read: ((agent: string) => Promise<ProviderChild[]>) | undefined;
  let writeTitle: ((agent: string, title: string) => Promise<void>) | undefined;
  const home = process.env.PASEO_HOME || join(homedir(), ".paseo");
  server.handle(providerChildren, async (target, { paseo }) => {
    await checkChatTarget(paseo, target);
    read ??= require("@superpowers/bots/provider-children").providerReader(home);
    return { children: await read!(target.agentId) };
  });
  server.handle(renameChat, async (input, { paseo }) => {
    await checkChatTarget(paseo, input);
    writeTitle ??= require("@superpowers/bots/provider-children").chatTitleWriter(home);
    await writeTitle!(input.agentId, input.title);
    return { title: input.title };
  });
}
