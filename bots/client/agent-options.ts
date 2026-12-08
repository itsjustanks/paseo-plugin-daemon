import { useQuery } from "@tanstack/react-query";
import type { BotAgentConfig } from "../shared/bots";
import type { AssistantData } from "./data";

export function useAgentProviders(data: AssistantData, enabled: boolean, hostId?: string, id?: string) {
  return useQuery({
    queryKey: ["bot-agent-providers", hostId, id], enabled,
    queryFn: async () => (await data.call({ op: "agent-options", hostId, id })).agentOptions?.providers ?? [],
  });
}

export function useAgentOptions(data: AssistantData, enabled: boolean, config?: BotAgentConfig, hostId?: string, id?: string) {
  return useQuery({
    queryKey: ["bot-agent-options", hostId, id, config], enabled: enabled && Boolean(config),
    queryFn: async () => (await data.call({ op: "agent-options", hostId, id, config })).agentOptions,
  });
}

export function providerLabel(provider: string) {
  return provider.charAt(0).toUpperCase() + provider.slice(1);
}

export function agentChoices(options: readonly { id: string; label: string }[]) {
  return options.map(({ id, label }) => ({ value: id, label }));
}

export function modelThinking(models: readonly { id: string; isDefault?: boolean; thinkingOptions?: { id: string; label: string }[] }[],
  model?: string) {
  const selected = model ? models.find((item) => item.id === model) : models.find((item) => item.isDefault) ?? models[0];
  return selected?.thinkingOptions ?? [];
}
