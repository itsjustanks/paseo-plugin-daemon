import { createHash, randomBytes, randomUUID } from "node:crypto";
import { join } from "node:path";
import type { EventTask, EventTaskMutation } from "../shared/event-tasks.ts";
import { createSerialQueue } from "./serial-queue.ts";
import { readJson, writeJson } from "./json-file.ts";

type StoredTask = EventTask & { botId: string; secret: string };
type ExternalEvent = { key: string; context: string };
export const EVENT_RUN_KEY = "personal-assistants.event-run";
type EventTurnOutcome = { turnId: string; result: "completed" | "failed"; failure?: string };
export type EventRun = {
  id: string; botId: string; taskId: string; revision: number; chatId?: string;
  agent: EventTask["agent"]; prompt: string; messageId: string; createdAt: string;
  phase: "queued" | "starting" | "running" | "finished";
  startedAt?: string;
  permission?: true;
  configUnavailable?: true;
  result?: "completed" | "failed" | "permission";
  turnId?: string;
  failure?: string;
  turnOutcomes?: EventTurnOutcome[];
};
type State = { tasks: StoredTask[]; runs: Record<string, EventRun | null> };

function publicTask({ botId: _bot, secret: _secret, ...task }: StoredTask): EventTask {
  return task;
}

export function createEventTasks(root: string) {
  const file = join(root, "event-tasks.json");
  const queue = createSerialQueue();
  const read = () => readJson<State>(file, { tasks: [], runs: {} });
  function mutate<T>(update: (state: State) => T | undefined) {
    return queue(async () => {
      const state = await read();
      const result = update(state);
      if (result === undefined) return;
      await writeJson(file, state, { flush: true });
      return result;
    });
  }
  function owned(state: State, botId: string, id: string, revision?: number) {
    const task = state.tasks.find((task) => task.botId === botId && task.id === id);
    if (!task) throw new Error("TASK_NOT_FOUND");
    if (revision !== undefined && revision !== task.revision) throw new Error("EVENT_TASK_CHANGED");
    return task;
  }
  function discard(state: State, taskId: string, except?: string) {
    for (const [key, run] of Object.entries(state.runs)) {
      if (run?.taskId === taskId && run.phase === "queued" && run.id !== except) state.runs[key] = null;
    }
  }
  function enqueue(state: State, task: StoredTask, delivery: string, chatId?: string, event?: ExternalEvent) {
    if (!task.enabled) return false;
    const hash = (value: string) => createHash("sha256").update(JSON.stringify([task.id, value])).digest("hex");
    const key = hash(delivery);
    const signedKey = event && "signed:" + hash(event.key);
    // The delivery header is outside the GitHub signature. The signed object's
    // creation identifies the same event even when that header changes.
    if (Object.hasOwn(state.runs, key) || (signedKey && Object.hasOwn(state.runs, signedKey))) return false;
    if (signedKey) state.runs[signedKey] = null;
    state.runs[key] = {
      id: randomUUID(), messageId: randomUUID(), phase: "queued", createdAt: new Date().toISOString(),
      botId: task.botId, taskId: task.id, revision: task.revision, chatId, agent: task.agent,
      prompt: event ? task.prompt + "\n\n" + event.context : task.prompt,
    };
    if (task.trigger.source !== "paseo") task.receivedAt ??= state.runs[key].createdAt;
    return true;
  }
  function updateRun(id: string, update: (run: EventRun, state: State) => boolean) {
    return mutate((state) => {
      const run = Object.values(state.runs).find((run) => run?.id === id);
      return run && update(run, state) ? run : undefined;
    });
  }
  return {
    hasExternal: async () => (await read()).tasks.some(({ trigger }) => trigger.source !== "paseo"),
    list: async (botId: string) => (await read()).tasks.filter((task) => task.botId === botId).map(publicTask),
    get: async (botId: string, id: string, revision?: number) => publicTask(owned(await read(), botId, id, revision)),
    change: async (botId: string, change: EventTaskMutation, newId: string = randomUUID()): Promise<EventTask> => {
      const result = await mutate((state) => {
        if (change.action === "create_event_task") {
          const task: StoredTask = { ...change.task, botId, id: newId, revision: 1,
            enabled: true, secret: randomBytes(32).toString("hex") };
          state.tasks.push(task);
          return publicTask(task);
        }
        const task = owned(state, botId, change.id, change.revision);
        switch (change.action) {
          case "remove_event_task":
            discard(state, task.id);
            state.tasks.splice(state.tasks.indexOf(task), 1);
            break;
          case "pause_event_task":
            discard(state, task.id);
            task.enabled = false;
            break;
          case "resume_event_task":
            task.enabled = true;
            delete task.blocked;
            break;
          case "update_event_task":
            if (JSON.stringify(task.trigger) !== JSON.stringify(change.task.trigger)) {
              delete task.receivedAt;
              discard(state, task.id);
              if (task.trigger.source !== change.task.trigger.source) task.secret = randomBytes(32).toString("hex");
            }
            Object.assign(task, change.task);
            if (task.blocked) task.enabled = true;
            delete task.blocked;
            break;
        }
        task.revision++;
        return publicTask(task);
      });
      return result!;
    },
    removeBot: (botId: string) => mutate((state) => {
      const tasks = state.tasks.filter((task) => task.botId === botId);
      if (!tasks.length) return;
      for (const task of tasks) discard(state, task.id);
      state.tasks = state.tasks.filter((task) => task.botId !== botId);
      return true;
    }),
    externalTask: async (id: string) => (await read()).tasks.find((task) => task.id === id && task.trigger.source !== "paseo"),
    connection: async (botId: string, id: string) => {
      const task = owned(await read(), botId, id);
      if (task.trigger.source === "paseo") throw new Error("TASK_NOT_FOUND");
      return { secret: task.secret, source: task.trigger.source };
    },
    external: async (verified: StoredTask, delivery: string, event?: ExternalEvent) => Boolean(await mutate((state) => {
      const task = state.tasks.find((task) => task.id === verified.id && task.secret === verified.secret &&
        JSON.stringify(task.trigger) === JSON.stringify(verified.trigger));
      return task && enqueue(state, task, delivery, undefined, event) ? true : undefined;
    })),
    local: async (botId: string, chatId: string, turnId: string) => await mutate((state) => {
      const matching = state.tasks.filter((task) => task.botId === botId && task.trigger.source === "paseo");
      const count = matching.filter((task) => enqueue(state, task, JSON.stringify([chatId, turnId]), chatId)).length;
      return count || undefined;
    }) ?? 0,
    pending: async () => Object.values((await read()).runs).filter((run): run is EventRun => !!run),
    run: async (id: string) => Object.values((await read()).runs).find((run): run is EventRun => run?.id === id && run.phase !== "queued"),
    claim: (id: string, chatId: string) => updateRun(id, (run) => {
      if (run.phase !== "queued") return false;
      run.chatId ??= chatId;
      run.phase = "starting";
      run.startedAt = new Date().toISOString();
      return true;
    }),
    started: (id: string) => updateRun(id, (run) => {
      if (run.phase !== "starting") return false;
      run.phase = "running";
      return true;
    }),
    permission: (id: string) => updateRun(id, (run) => {
      if (run.result || run.permission || !["starting", "running"].includes(run.phase)) return false;
      run.permission = true;
      return true;
    }),
    observeTurn: (id: string, outcome: EventTurnOutcome) => updateRun(id, (run) => {
      if (run.result || run.turnOutcomes?.some(({ turnId }) => turnId === outcome.turnId)) return false;
      (run.turnOutcomes ??= []).push(outcome);
      return true;
    }),
    finish: (id: string, result: EventRun["result"], { blocked, turnId, failure }: {
      blocked?: EventTask["blocked"]; turnId?: string; failure?: string;
    } = {}) => updateRun(id, (run, state) => {
      if (run.result) return false;
      if (blocked && run.phase === "queued") {
        run.configUnavailable = true;
        const task = state.tasks.find((task) => task.id === run.taskId && task.revision === run.revision);
        if (task) {
          task.enabled = false;
          task.blocked = blocked;
          task.revision++;
          discard(state, task.id, run.id);
        }
      }
      const observed = run.turnOutcomes?.find((outcome) => outcome.turnId === turnId);
      run.phase = "finished";
      run.result = run.permission ? "permission" : observed?.result ?? result;
      delete run.turnOutcomes;
      if (turnId) run.turnId = turnId;
      const reason = observed?.failure || failure;
      if (run.result === "failed" && !run.configUnavailable && reason) run.failure = reason;
      return true;
    }),
    reported: (id: string) => mutate((state) => {
      const entry = Object.entries(state.runs).find(([, run]) => run?.id === id && run.phase === "finished");
      if (!entry) return;
      state.runs[entry[0]] = null;
      return true;
    }),
  };
}
export type EventTasks = ReturnType<typeof createEventTasks>;
