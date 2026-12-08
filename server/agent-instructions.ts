import type { PluginServerContext } from "@getpaseo/plugin/server";
import { instructionDiagnostics } from "../shared/instruction-diagnostics";
import { agentInstructions } from "../shared/agent-instructions";

export function registerDefaultInstructions(server: PluginServerContext) {
  const settings = server.registerSettings(agentInstructions);
  server.handle(instructionDiagnostics, async (_, { paseo }) => {
    const [saved, {config}] = await Promise.all([settings.read(), paseo.config.get()]);
    if (saved.status !== "ready") throw Error("Reload valid instruction settings before checking setup.");
    const doc = config as {appendSystemPrompt?: string; agentProfiles?: Array<{systemPrompt?: string}>};
    const profiles = doc.agentProfiles ?? [];
    return { defaultChars: saved.values.defaultPrompt.length, appendedChars: doc.appendSystemPrompt?.length ?? 0,
      profiles: profiles.length, profilesWithPrompts: profiles.filter(profile => !!profile.systemPrompt?.trim()).length };
  });
  return server.before("agent.create", async ({ request }, context) => {
    if (request.config.internal || request.config.systemPrompt !== undefined || context.signal.aborted) return request;
    // Older hosts register the document without returning a read handle.
    const saved = await settings?.read?.().catch(() => undefined);
    if (saved?.status !== "ready" || !saved.values.defaultPrompt.trim() || context.signal.aborted) return request;
    return { ...request, config: { ...request.config, systemPrompt: saved.values.defaultPrompt } };
  });
}
