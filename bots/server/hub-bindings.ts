import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { z } from "zod";
import type { HubTrigger } from "../shared/bots";
import { createSerialQueue } from "./serial-queue.ts";
import { readJson, writeJson } from "./json-file.ts";

export const hubExecution = z.object({
  hubOrigin: z.url(), daemonId: z.uuid(), organizationId: z.uuid(), triggerId: z.uuid(),
  executionId: z.uuid(), runId: z.uuid(), configurationDigest: z.string().regex(/^[a-f0-9]{64}$/),
});
export type HubExecution = z.infer<typeof hubExecution>;
export type HubBinding = {
  id: string; botId: string; originAgentId: string; hubOrigin: string; daemonId: string; trigger: HubTrigger;
};
export type HubRun = {
  agentId: string; binding: HubBinding; execution: HubExecution; startedAt: string;
  result?: "completed" | "failed" | "permission";
  detail?: { text: string; permission?: boolean; completedTurn?: boolean };
  delivered?: true;
};
type State = { bindings: HubBinding[]; runs: HubRun[] };

export function createHubBindings(root: Promise<string>) {
  const serialize = createSerialQueue();
  const path = root.then((directory) => join(directory, "hub-bindings.json"));
  const initial = path.then((file) => readJson<State>(file, { bindings: [], runs: [] }));
  let current: State | undefined;
  async function state() { return current ?? await initial; }

  function write<T>(update: (state: State) => T) {
    return serialize(async () => {
      const next = structuredClone(await state());
      const result = update(next);
      await writeJson(await path, next);
      current = next;
      return result;
    });
  }

  function matches(binding: HubBinding, origin: string, organizationId: string | undefined, triggerRef: string) {
    return binding.hubOrigin === origin && binding.trigger.organizationId === organizationId && binding.trigger.triggerRef === triggerRef;
  }

  return {
    unsettled: async () => (await state()).runs.filter((run) => !run.delivered),
    list: async (botId: string) => (await state()).bindings.filter((entry) => entry.botId === botId),
    latest: async (bindingId: string) => (await state()).runs.findLast((run) => run.binding.id === bindingId && run.result)?.result,
    find: async (execution: HubExecution) => (await state()).bindings.find((binding) =>
      binding.daemonId === execution.daemonId && matches(binding, execution.hubOrigin, execution.organizationId, execution.triggerId)),
    current: async (binding: HubBinding) => (await state()).bindings.some((entry) => JSON.stringify(entry) === JSON.stringify(binding)),
    occupied: async (origin: string, trigger: HubTrigger, botId: string) => (await state()).bindings.some((binding) =>
      binding.botId !== botId && matches(binding, origin, trigger.organizationId, trigger.triggerRef)),
    bind: (candidate: Omit<HubBinding, "id">) => write(({ bindings }) => {
      const existing = bindings.find((binding) => matches(binding, candidate.hubOrigin, candidate.trigger.organizationId, candidate.trigger.triggerRef));
      if (existing && existing.botId !== candidate.botId) throw new Error("ALREADY_BOUND");
      const binding = { ...candidate, id: existing?.id ?? randomUUID() };
      if (existing) bindings.splice(bindings.indexOf(existing), 1, binding);
      else bindings.push(binding);
      return binding;
    }),
    unbind: (botId: string, id: string) => write(({ bindings }) => {
      const index = bindings.findIndex((entry) => entry.id === id && entry.botId === botId);
      if (index < 0) throw new Error("TRIGGER_NOT_AVAILABLE");
      bindings.splice(index, 1);
    }),
    removeBot: (botId: string) => write((next) => {
      next.bindings = next.bindings.filter((entry) => entry.botId !== botId);
      next.runs = next.runs.filter((entry) => entry.binding.botId !== botId);
    }),
    run: async (agentId: string, execution: HubExecution) => (await state()).runs.find((run) =>
      run.agentId === agentId && run.execution.executionId === execution.executionId &&
      run.execution.hubOrigin === execution.hubOrigin && run.execution.organizationId === execution.organizationId),
    start: (agentId: string, binding: HubBinding, execution: HubExecution) => write(({ bindings, runs }) => {
      if (!bindings.some((entry) => entry.id === binding.id && JSON.stringify(entry) === JSON.stringify(binding))) {
        throw new Error("TRIGGER_CHANGED");
      }
      const existing = runs.find((run) => run.execution.executionId === execution.executionId &&
        run.execution.hubOrigin === execution.hubOrigin && run.execution.organizationId === execution.organizationId);
      if (existing) throw new Error("TRIGGER_NOT_AVAILABLE");
      const run = { agentId, binding, execution, startedAt: new Date().toISOString() };
      runs.push(run);
      return run;
    }),
    observe: (run: HubRun, detail: NonNullable<HubRun["detail"]>) => write(({ runs }) => {
      const saved = runs.find((entry) => entry.agentId === run.agentId);
      if (saved && !saved.result && !saved.detail?.permission) saved.detail = detail;
    }),
    markDelivered: (run: HubRun) => write(({ runs }) => {
      const saved = runs.find((entry) => entry.agentId === run.agentId);
      if (saved?.result) saved.delivered = true;
    }),
    finish: (run: HubRun, result: NonNullable<HubRun["result"]>, text = "") => write(({ runs }) => {
      const saved = runs.find((entry) => entry.agentId === run.agentId &&
        entry.execution.executionId === run.execution.executionId && entry.execution.hubOrigin === run.execution.hubOrigin);
      if (saved && !saved.result) {
        saved.result = result;
        saved.detail = { text };
      }
    }),
  };
}
