import { useRpc, useSubscription, useTranslation, type PluginClientContext, type PluginHostSummary } from "@getpaseo/plugin/client";
import { QueryClient, useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import type { z } from "zod";
import { assistantChanges, assistantRpc, type ChangeTarget } from "../shared/bots";
import { messages } from "./strings";

const listKey = ["assistants", "list"];
const changeKey = ["assistants", "change"];
const listStorageKey = "superpowers:bots:list:v1";
const listSnapshot = assistantRpc.output.pick({ bots: true, registeredHostIds: true }).required();
const storage = globalThis as typeof globalThis & {
  localStorage?: { getItem(key: string): string | null; setItem(key: string, value: string): void };
};
type ChangeInput = z.input<typeof assistantRpc.input>;
type Invoke = (input: ChangeInput) => Promise<z.output<typeof assistantRpc.output>>;
const runtimeKey = Symbol.for("superpowers.bots.client.v1");
const app = globalThis as typeof globalThis & { [runtimeKey]?: {
  sources: Map<string, Invoke>;
  cache: QueryClient;
} };
// Paseo evaluates a separate bundle for each host in the same app. Share the list
// and the host-bound RPC callbacks when Paseo switches sidebar contributions.
const { sources, cache: sharedCache } = app[runtimeKey] ??= { sources: new Map<string, Invoke>(), cache: createAssistantCache() };

function createAssistantCache() {
  const cache = new QueryClient();
  cache.getQueryCache().subscribe((event) => {
    if (event.type !== "updated" || event.action.type !== "success" ||
      event.query.queryKey.length !== listKey.length || !listKey.every((key, index) => event.query.queryKey[index] === key)) return;
    const list = cache.getQueryData<AssistantResult>(listKey);
    if (!list?.bots || !list.registeredHostIds?.length) return;
    const bots = list.bots.map(({ id, name, portrait, color, primary, agentId, hostId, hostLabel, offline }) =>
      ({ id, name, portrait, color, primary, agentId, hostId, hostLabel, offline, role: "" }));
    try {
      storage.localStorage?.setItem(listStorageKey, JSON.stringify({ bots, registeredHostIds: list.registeredHostIds }));
    } catch { /* The in-memory list still works when local storage is unavailable. */ }
  });
  return cache;
}

function readAssistantSnapshot(hostId: string) {
  try {
    const raw = storage.localStorage?.getItem(listStorageKey);
    if (!raw) return;
    const snapshot = listSnapshot.safeParse(JSON.parse(raw));
    if (snapshot.success && snapshot.data.registeredHostIds.includes(hostId)) return snapshot.data;
  } catch { /* A missing or invalid snapshot is a cold start. */ }
}

export function connectAssistantHost(client: PluginClientContext) {
  let hostId: string | undefined;
  let disposed = false;
  const invoke: Invoke = (input) => client.rpc(assistantRpc, input);
  let retry: ReturnType<typeof setTimeout> | undefined;
  let cancel: (() => void) | undefined;
  const ready = client.paseo && new Promise<{ id: string; label: string } | undefined>(resolve => {
    cancel = () => resolve(undefined);
    let delay = 1000;
    async function connect() {
      try {
        const { self } = await client.paseo.hosts.list();
        if (disposed) return;
        hostId = self.serverId;
        sources.set(hostId, invoke);
        void refresh(sharedCache, "list");
        resolve({ id: hostId, label: self.label || hostId });
      } catch {
        if (disposed) return;
        retry = setTimeout(connect, delay);
        delay = Math.min(delay * 2, 30_000);
      }
    }
    void connect();
  });
  return {
    ready, cache: sharedCache,
    disconnect() {
      disposed = true;
      clearTimeout(retry); cancel?.();
      if (hostId && sources.get(hostId) === invoke) sources.delete(hostId);
    },
  };
}

function refresh(cache: QueryClient, target: ChangeTarget) {
  const list = { queryKey: listKey };
  if (target === "list") return cache.invalidateQueries(list);
  const area = target.area === "profile" ? "details" : target.area;
  const scope = ["assistants", target.id, area];
  const detail = cache.invalidateQueries({ queryKey: target.hostId ? [...scope, target.hostId] : scope });
  if (target.area === "tasks") {
    const eventScope = ["assistants", target.id, "event-tasks"];
    return Promise.all([detail, cache.invalidateQueries({ queryKey: target.hostId ? [...eventScope, target.hostId] : eventScope })]);
  }
  return target.area === "profile" ? Promise.all([detail, cache.invalidateQueries(list)]) : detail;
}

export function useAssistantChanges() {
  const cache = useQueryClient();
  return useSubscription(assistantChanges, {}, ({ target }) => {
    void refresh(cache, target);
  }).status === "live";
}

export function assistantErrorKey(code: string) {
  switch (code) {
    case "MCP_INVALID": return "mcpInvalid";
    case "MCP_INVALID_URL": return "mcpUrlHint";
    case "MCP_INVALID_COMMAND": return "mcpCommandHint";
    case "MCP_INVALID_ARGS": return "mcpArgsHint";
    case "MCP_CONFLICT": return "mcpConflict";
    case "MCP_CWD_UNVERIFIED": return "mcpUnverifiedChat";
    case "MCP_OPEN_FAILED": return "mcpOpenFailed";
    case "MCP_REOPEN_FAILED": return "mcpReopenFailed";
    case "MCP_PROVIDER_UNSUPPORTED": return "mcpUnsupported";
    case "EVENT_TASK_CHANGED": return "eventChanged";
    case "EVENT_RECEIVER_UNAVAILABLE": return "eventReceiverUnavailable";
    case "TRIGGER_CHANGED": return "hubNeedsReview";
    case "ALREADY_BOUND": return "hubAlreadyBound";
    case "HUB_NOT_CONNECTED": return "hubNotConnected";
    case "BOT_EXECUTION_UNAVAILABLE": return "hubExecutionUnavailable";
    case "TRIGGER_NOT_AVAILABLE": return "hubTriggerUnavailable";
    case "TARGET_MISMATCH": return "hubTargetMismatch";
    case "PRIMARY_ASSISTANT": return "updateAssistantHost";
    case "ASSISTANT_BUSY": return "assistantBusy";
    case "BOT_AGENT_UNAVAILABLE": return "botAgentUnavailable";
    case "BOT_PROVIDER_UNAVAILABLE": return "botProviderUnavailable";
    case "BOT_MODEL_UNAVAILABLE": return "botModelUnavailable";
    case "BOT_THINKING_UNAVAILABLE": return "botThinkingUnavailable";
    case "BOT_MODE_UNAVAILABLE": return "botModeUnavailable";
    case "BOT_OPTIONS_UNAVAILABLE": return "botOptionsUnavailable";
    case "SKILL_USER_OWNED": return "userSkill";
    case "MEMORY_CONFLICT": return "stale";
    case "MEMORY_ID_REQUIRED": return "stale";
    case "INVALID_EXPIRES_AT": return "invalidExpiresAt";
    case "BOT_IMPORT_EXPIRED": return "reviewImportExpired";
    case "REVIEW_NO_CHANGES": return "reviewNoChanges";
    case "TASK_PROMPT_REQUIRED": return "reviewTaskPromptRequired";
    case "TASK_CADENCE_UNSUPPORTED": return "reviewInvalidTiming";
    case "SKILL_EXISTS": return "duplicate";
    case "INVALID_SKILL_SOURCE":
    case "NO_SKILLS_FOUND":
    case "AMBIGUOUS_SKILL_SOURCE":
    case "INVALID_SKILL_RESOURCE": return "sourceError";
    case "TASK_AGENT_UNAVAILABLE": return "scheduleAgentUnavailable";
    case "TASK_MODE_REQUIRED": return "selectSchedulePermissions";
  }
  if (code.startsWith("SCHEDULE_HOST_")) return "taskUnavailable";
  return code.endsWith("_NOT_FOUND") ? "stale" : "failed";
}

export function useAssistantData(live = false) {
  const invoke = useRpc(assistantRpc);
  const { t } = useTranslation(messages);
  const cache = useQueryClient();
  const [error, setError] = useState("");
  const call = useCallback(async (input: Parameters<typeof invoke>[0]) => {
    const owner = "hostId" in input && input.hostId ? sources.get(input.hostId) : undefined;
    const result = await (owner ?? invoke)(input);
    if (result.error) throw new Error(result.error);
    return result;
  }, [invoke]);
  function label(error: unknown) {
    return t(assistantErrorKey(error instanceof Error ? error.message : ""));
  }
  const mutation = useMutation({ mutationKey: changeKey, mutationFn: call, async onSuccess({ bot }, input) {
    if (input.op !== "update" || !input.hostId || !bot) return;
    const { name, portrait, color } = bot;
    await cache.cancelQueries({ queryKey: listKey });
    cache.setQueryData<AssistantResult>(listKey, (previous) => previous?.bots && ({ ...previous,
      bots: previous.bots.map((item) => item.id === input.id && item.hostId === input.hostId
        ? { ...item, name, portrait, color } : item),
    }));
  } });
  async function change(input: Parameters<typeof invoke>[0]) {
    setError("");
    try {
      const result = await mutation.mutateAsync(input);
      if (input.op === "delete") {
        await cache.cancelQueries({ queryKey: listKey });
        cache.setQueryData<AssistantResult>(listKey, (previous) => previous && ({ ...previous,
          bots: previous.bots?.filter((bot) => bot.id !== input.id || bot.hostId !== input.hostId),
        }));
        void refresh(cache, "list");
      } else if (input.op === "update") {
        void refresh(cache, { id: input.id, hostId: input.hostId, area: "profile" });
      } else if (!live || ("hostId" in input && input.hostId && sources.has(input.hostId))) {
        // A write can target a different host from the component's event subscription.
        switch (input.op) {
          case "create": void refresh(cache, "list"); break;
          case "memory": await refresh(cache, { id: input.id, hostId: input.hostId, area: "details" }); break;
          case "skills":
            if (input.change.action !== "preview") await refresh(cache, { id: input.id, hostId: input.hostId, area: "skills" });
            break;
          case "tasks": await refresh(cache, { id: input.id, hostId: input.hostId, area: "tasks" }); break;
        }
      }
      return result;
    } catch (failure) {
      if (!live && failure instanceof Error && failure.message === "MEMORY_CONFLICT" && input.op === "memory") {
        await refresh(cache, { id: input.id, area: "details" });
      }
      setError(label(failure));
      return null;
    }
  }
  return { call, change, label, error, setError, pending: mutation.isPending, pendingInput: mutation.isPending ? mutation.variables : undefined, t };
}

export type AssistantData = ReturnType<typeof useAssistantData>;
export type AssistantResult = Awaited<ReturnType<AssistantData["call"]>>;

export async function fetchAssistantList(calls: ReadonlyMap<string, Invoke>, hosts: readonly PluginHostSummary[], previous?: AssistantResult): Promise<AssistantResult> {
  const knownHostIds = hosts.map(({ serverId }) => serverId).filter(Boolean);
  const responses = await Promise.all([...calls].sort(([a], [b]) => a.localeCompare(b)).map(async ([hostId, invoke]) => {
    try {
      const result = await invoke({ op: "list", knownHostIds });
      if (!result.bots) throw new Error(result.error ?? "OPERATION_FAILED");
      return { hostId, result };
    } catch (error) {
      return { hostId, error };
    }
  }));
  const success = responses.flatMap(({ hostId, result }) => result ? [{ hostId, result }] : []);
  if (!success.length) throw responses[0]?.error ?? new Error("OPERATION_FAILED");
  const registered = new Set(success.flatMap(({ hostId, result }) => result.registeredHostIds ?? [hostId]));
  const hostIds = new Set([...knownHostIds, ...registered]);
  const reachableHostIds: string[] = [];
  const failedHosts: NonNullable<AssistantResult["failedHosts"]> = [];
  const bots = [...hostIds].flatMap((id) => {
    const isReachable = (response: (typeof success)[number]) =>
      response.hostId === id || response.result.reachableHostIds?.includes(id);
    const fresh = success.find(({ hostId }) => hostId === id) ?? success.find(isReachable);
    const host = hosts.find(({ serverId }) => serverId === id);
    if (fresh) {
      reachableHostIds.push(id);
      return (fresh.result.bots ?? []).filter((bot) => (bot.hostId ?? fresh.hostId) === id);
    }
    const failure = success.flatMap(({ result }) => result.failedHosts ?? []).find((item) => item.id === id);
    if (failure || host?.status === "online") failedHosts.push({ id, label: host?.label ?? failure?.label ?? id });
    const snapshot = previous?.bots?.filter((bot) => bot.hostId === id) ?? [];
    const cached = snapshot.length || previous?.registeredHostIds?.includes(id) ? snapshot
      : success.flatMap(({ result }) => result.bots?.filter((bot) => bot.hostId === id) ?? []);
    return [...new Map(cached.map((bot) => [bot.id, { ...bot, offline: true, running: false, waiting: false }])).values()];
  });
  return { bots, reachableHostIds, registeredHostIds: [...registered], failedHosts };
}

export function useAssistantList(data: AssistantData, hostId: string, hosts: readonly PluginHostSummary[]) {
  const cache = useQueryClient();
  const pending = useMutationState({ filters: { mutationKey: changeKey, status: "pending" },
    select: (mutation) => mutation.state.variables as ChangeInput | undefined });
  const query = useQuery({
    queryKey: listKey,
    initialData: () => readAssistantSnapshot(hostId),
    queryFn: () => {
      const calls = new Map([...sources].filter(([id]) => hosts.some((host) => host.serverId === id && host.status === "online")));
      if (!calls.has(hostId)) calls.set(hostId, data.call);
      return fetchAssistantList(calls, hosts, cache.getQueryData(listKey));
    },
    retry: 3,
    refetchInterval: 15_000,
  });
  const list = useMemo(() => {
    if (!query.data?.bots || !pending.some((input) => input?.op === "update")) return query.data;
    const bots = query.data.bots.map((bot) => {
      const edit = pending.findLast((input) => input?.op === "update" && input.id === bot.id && input.hostId === bot.hostId);
      if (edit?.op !== "update") return bot;
      return { ...bot, name: edit.profile.name?.trim() || bot.name,
        portrait: edit.profile.portrait ?? bot.portrait, color: edit.profile.color ?? bot.color };
    });
    return { ...query.data, bots };
  }, [pending, query.data]);
  return { ...query, data: list };
}
