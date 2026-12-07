import type { PluginServerContext } from "@getpaseo/plugin/server";
import { agentInstructions } from "../shared/agent-instructions";

export function registerDefaultInstructions(server: PluginServerContext) {
  const settings = server.registerSettings(agentInstructions);
  return server.before("agent.create", async ({ request }, context) => {
    if (request.config.internal || request.config.systemPrompt !== undefined || context.signal.aborted) return request;
    // Older hosts register the document without returning a read handle.
    const saved = await settings?.read?.().catch(() => undefined);
    if (saved?.status !== "ready" || !saved.values.defaultPrompt.trim() || context.signal.aborted) return request;
    return { ...request, config: { ...request.config, systemPrompt: saved.values.defaultPrompt } };
  });
}
