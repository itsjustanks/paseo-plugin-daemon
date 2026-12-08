import { localDaemon } from "./schedules";

export function providerReader(home: string) {
  const connect = localDaemon(home);
  return (agentId: string) => connect(async client => {
    const result = await client.listProviderSubagents(agentId, { timeout: 10000 });
    if (result.error || result.parentAgentId !== agentId) throw new Error("Could not read this chat’s provider subagents.");
    return result.subagents.filter(child => child.parentAgentId === agentId).map(child => ({
      provider: child.provider, description: child.description ?? null, subtitle: child.subtitle ?? null, cwd: child.cwd ?? null,
      id: child.id, parent: child.parentSubagentId ?? null, title: child.title ?? "", status: child.status,
    }));
  });
}

export function chatTitleWriter(home: string) {
  const connect = localDaemon(home);
  return (agentId: string, name: string) => connect(client => client.updateAgent(agentId, { name }));
}
