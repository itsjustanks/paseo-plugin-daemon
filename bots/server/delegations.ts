import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { PaseoAgentConfig, PaseoAgentTimelineHandle, PaseoApi } from "@getpaseo/client";
import type { PluginHookEvents } from "@getpaseo/plugin/server";
import { createSerialQueue } from "./serial-queue.ts";
import { readJson, writeJson } from "./json-file.ts";

import { DELEGATION_BOT_KEY, DELEGATION_TASK_KEY } from "../shared/delegation.ts";
export { DELEGATION_BOT_KEY, DELEGATION_TASK_KEY };
const taskIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

type Address = ReturnType<PaseoApi["agents"]["ref"]>["address"];
type Source = { source: Address; sourceBotId?: string; parentTaskId?: string; ancestorBotIds?: string[] };
type Launch = Source & {
  botId: string;
  targetName: string;
  cwd: string;
  workspaceId: string;
  config: PaseoAgentConfig;
  prompt: string;
};
type Outcome = PluginHookEvents["agent.turn.after"]["outcome"];
type Phase = "creating" | "running" | "completed" | "failed" | "canceled";
type Delivery = "pending" | "sending" | "accepted" | "unknown" | "unreachable";
type Record = Launch & {
  taskId: string;
  agentId: string;
  messageId: string;
  phase: Phase;
  turnId?: string;
  outcomes?: { turnId: string | null; outcome: Outcome }[];
  creationAttempts?: number;
  startError?: string;
  creationConfirmed?: true;
  result?: string;
  delivery?: Delivery;
  deliveryError?: string;
};
type AgentIdentity = {
  id: string;
  cwd: string;
  workspaceId?: string | null;
  parentAgentId?: string | null;
  background?: boolean;
  labels?: Readonly<{ [key: string]: string }>;
  metadata?: Readonly<RecordMap>;
};
type RecordMap = { [key: string]: unknown };
type Page = Awaited<ReturnType<PaseoAgentTimelineHandle["refetch"]>>;
type TimelineEntry = Page["entries"][number];

function reason(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function isMessage({ item }: TimelineEntry, id: string): boolean {
  return (item.type === "user_message" && (item.clientMessageId === id || item.messageId === id)) ||
    (item.type === "tool_call" && item.callId === "paseo-agent-message:" + id);
}

async function timelineFromMessage(timeline: PaseoAgentTimelineHandle, messageId: string) {
  const pages: TimelineEntry[][] = [];
  let cursor: NonNullable<Page["startCursor"]> | undefined;
  do {
    const page: Page = await timeline.refetch({
      ...(cursor ? { direction: "before", cursor } : { direction: "tail" }),
      projection: "canonical", limit: 100,
    });
    if (page.error) throw new Error(page.error);
    const index = page.entries.findIndex((entry) => isMessage(entry, messageId));
    if (index >= 0) return [...page.entries.slice(index), ...pages.reverse().flat()];
    pages.push(page.entries);
    cursor = page.hasOlder ? page.startCursor ?? undefined : undefined;
  } while (cursor);
  return [];
}

function firstTurn(entries: TimelineEntry[]) {
  const nextUser = entries.findIndex(({ item }, index) => index > 0 &&
    (item.type === "user_message" || (item.type === "tool_call" && item.agentMessage)));
  const first = nextUser < 0 ? entries : entries.slice(0, nextUser);
  const turnId = first.find((entry) => entry.turnId)?.turnId;
  const output = turnId ? entries.filter((entry) => entry.turnId === turnId) : [];
  const text = output.findLast(({ item }) => item.type === "assistant_message" && item.text.trim())?.item;
  const error = output.findLast(({ item }) => item.type === "error")?.item;
  return { turnId, text: text?.type === "assistant_message" ? text.text.trim() : "",
    error: error?.type === "error" ? error.message : undefined };
}

export function createDelegations(root: string, stopped: () => boolean) {
  const directory = join(root, "delegations");
  const serialized = createSerialQueue();
  const file = (id: string) => join(directory, id + ".json");
  async function read(id: unknown): Promise<Record | undefined> {
    if (typeof id !== "string" || !taskIdPattern.test(id)) return;
    return readJson<Record | undefined>(file(id), undefined);
  }
  const save = (record: Record) => writeJson(file(record.taskId), record);

  async function matchingDelegation(agent: AgentIdentity) {
    const record = await read(agent.metadata?.[DELEGATION_TASK_KEY]);
    if (record && record.agentId === agent.id && record.botId === agent.metadata?.[DELEGATION_BOT_KEY] &&
      record.cwd === agent.cwd && record.workspaceId === agent.workspaceId && !agent.background) return record;
  }

  async function identity(agent: AgentIdentity) {
    const record = await matchingDelegation(agent);
    const parentId = agent.parentAgentId ?? agent.labels?.["paseo.parent-agent-id"];
    const parentServerId = agent.labels?.["paseo.parent-server-id"];
    if (record && record.source.agentId === parentId && (!parentServerId || parentServerId === record.source.serverId)) return record;
  }

  async function* ancestorBots(source: Source) {
    yield* source.ancestorBotIds ?? [];
    let taskId = source.parentTaskId;
    let address = source.source;
    let botId = source.sourceBotId;
    const visited = new Set<string>();
    while (taskId) {
      if (visited.has(taskId)) throw new Error("BOT_DELEGATION_NOT_FOUND");
      visited.add(taskId);
      const parent = await read(taskId);
      if (!parent || parent.agentId !== address.agentId || parent.source.serverId !== address.serverId || parent.botId !== botId) {
        throw new Error("BOT_DELEGATION_NOT_FOUND");
      }
      if (parent.sourceBotId) yield parent.sourceBotId;
      yield* parent.ancestorBotIds ?? [];
      taskId = parent.parentTaskId;
      address = parent.source;
      botId = parent.sourceBotId;
    }
  }

  async function assertAcyclic(source: Source, target: string) {
    if (source.sourceBotId === target) throw new Error("BOT_DELEGATION_SELF");
    for await (const botId of ancestorBots(source)) {
      if (botId === target) throw new Error("BOT_DELEGATION_CYCLE");
    }
  }

  async function launch(paseo: PaseoApi, record: Record) {
    record.creationAttempts = (record.creationAttempts ?? 0) + 1;
    await save(record);
    const handle = await paseo.workspaces.ref(record.workspaceId).agents.create({
      agentId: record.agentId, idempotencyKey: "bot-delegation:" + record.taskId,
      clientMessageId: record.messageId, parent: record.source, background: false,
      config: record.config, title: record.targetName, prompt: record.prompt,
      metadata: { [DELEGATION_BOT_KEY]: record.botId, [DELEGATION_TASK_KEY]: record.taskId },
    });
    if (handle.id !== record.agentId) throw new Error("BOT_DELEGATION_START_FAILED");
    record.creationConfirmed = true;
    record.phase = "running";
    delete record.startError;
    await save(record);
  }

  async function deliver(paseo: PaseoApi, record: Record) {
    if (!record.result || stopped() || record.delivery === "accepted" || record.delivery === "unreachable") return;
    const source = paseo.agents.ref(record.source.agentId);
    if (record.delivery === "unknown" || record.delivery === "sending") {
      if (record.delivery === "sending") {
        record.delivery = "unknown";
        await save(record);
      }
      const entries = await timelineFromMessage(source.timeline, record.taskId);
      if (entries.length) {
        record.delivery = "accepted";
        delete record.deliveryError;
        await save(record);
      }
      return;
    }
    const snapshot = (await source.refresh())?.agent;
    if (!snapshot || snapshot.archivedAt) {
      record.delivery = "unreachable";
      record.deliveryError = snapshot?.archivedAt ? "The originating session is archived." : "The originating session is unavailable.";
      await save(record);
      return;
    }
    record.delivery = "sending";
    await save(record);
    try {
      await source.send(record.result, { sourceAgentId: record.agentId, messageId: record.taskId, activeTurnBehavior: "queue" });
      record.delivery = "accepted";
      delete record.deliveryError;
    } catch (error) {
      const message = reason(error);
      // These errors occur before the daemon enqueues the message.
      if (message === "Agent not found: " + record.source.agentId) record.delivery = "unreachable";
      else if (/^Transport not connected \(status: [^)]+\)$/.test(message) ||
        message.startsWith("Agent " + record.source.agentId + " references unavailable provider ")) record.delivery = "pending";
      else record.delivery = "unknown";
      record.deliveryError = message;
    }
    await save(record);
  }

  async function complete(paseo: PaseoApi, record: Record, outcome: Outcome, result: ReturnType<typeof firstTurn>) {
    record.turnId = result.turnId;
    delete record.outcomes;
    if (outcome.kind === "completed" && result.turnId && result.text) {
      record.phase = "completed";
      record.result = result.text;
    } else {
      record.phase = outcome.kind === "canceled" ? "canceled" : "failed";
      const detail = outcome.kind === "failed" ? outcome.error.message : outcome.kind === "canceled" ? outcome.reason
        : !result.turnId ? "Could not identify the task's first turn." : "The task produced no assistant response.";
      record.result = record.targetName + (record.phase === "canceled" ? " canceled the delegated task. " : " could not complete the delegated task. ") + detail;
    }
    record.delivery = "pending";
    await save(record);
    await deliver(paseo, record);
  }

  async function recoverRecord(paseo: PaseoApi, record: Record) {
    if (record.result) return deliver(paseo, record);
    const handle = paseo.agents.ref(record.agentId);
    let snapshot = (await handle.refresh())?.agent;
    if (!snapshot && record.phase === "creating" && (record.creationAttempts ?? 0) < 2) {
      const source = (await paseo.agents.ref(record.source.agentId).refresh())?.agent;
      if (source && !source.archivedAt) {
        try {
          await launch(paseo, record);
          return;
        } catch (error) {
          record.startError = reason(error);
          await save(record);
          snapshot = (await handle.refresh())?.agent;
        }
      }
    }
    if (!snapshot || !(await identity(snapshot))) {
      await complete(paseo, record, { kind: "failed", error: { message: record.startError ?? "The task session is unavailable." } },
        { text: "", turnId: undefined, error: undefined });
      return;
    }
    if (record.phase === "creating") {
      record.creationConfirmed = true;
      record.phase = "running";
      delete record.startError;
      await save(record);
    }
    if (snapshot.status === "initializing") return;
    const result = firstTurn(await timelineFromMessage(handle.timeline, record.messageId));
    const event = result.turnId && record.outcomes?.find((item) => item.turnId === result.turnId);
    if (event) return complete(paseo, record, event.outcome, result);
    if (!snapshot.archivedAt && (snapshot.status === "running" || snapshot.pendingPermissions?.length) &&
        (!result.turnId || !snapshot.activeTurn || snapshot.activeTurn.turnId === result.turnId)) return;
    if (snapshot.archivedAt) {
      await complete(paseo, record, { kind: "canceled", reason: "The task session was archived before its first-turn outcome was confirmed." }, result);
      return;
    }
    const failure = result.error ?? record.startError ?? "The host did not retain the task's first-turn outcome.";
    await complete(paseo, record, { kind: "failed", error: { message: failure } }, result);
  }

  function files() {
    return readdir(directory).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
      return [];
    });
  }

  async function recover(paseo: PaseoApi, except?: string) {
    if (stopped()) return;
    for (const name of await files()) {
      if (stopped()) break;
      if (!name.endsWith(".json") || name === except + ".json") continue;
      const id = name.slice(0, -5);
      await serialized(async () => {
        const record = await read(id);
        if (!record || record.delivery === "accepted" || record.delivery === "unreachable") return;
        await recoverRecord(paseo, record);
      }).catch((error) => console.warn("Could not recover Bot delegation", id, error));
    }
  }

  function startResult(record: Record) {
    if (record.phase === "failed" && record.startError && !record.creationConfirmed) {
      throw new Error("BOT_DELEGATION_START_FAILED");
    }
    return { taskId: record.taskId, agentId: record.agentId, targetName: record.targetName,
      status: record.phase === "creating" ? "confirming" as const : "started" as const };
  }

  async function confirmStart(paseo: PaseoApi, record: Record) {
    try {
      await recoverRecord(paseo, record);
    } catch (error) {
      console.warn("Could not confirm Bot delegation start", record.taskId, error);
    }
    return startResult(record);
  }

  return {
    identity,
    async detached(agent: AgentIdentity) {
      if (!agent.parentAgentId && !agent.labels?.["paseo.parent-agent-id"]) return matchingDelegation(agent);
    },
    hasRecords: async () => (await files()).some((name) => name.endsWith(".json")),
    assertAcyclic,
    ancestorBots,
    recover,
    start: (paseo: PaseoApi, input: Launch) => serialized(async () => {
      const record: Record = { ...input, taskId: randomUUID(), agentId: randomUUID(), messageId: randomUUID(), phase: "creating" };
      await save(record);
      try {
        await launch(paseo, record);
      } catch (error) {
        record.startError = reason(error);
        await save(record);
        return confirmStart(paseo, record);
      }
      return startResult(record);
    }),
    resumeStart: (paseo: PaseoApi, source: Address, id: string) => serialized(async () => {
      const record = await read(id);
      if (!record || record.source.serverId !== source.serverId || record.source.agentId !== source.agentId) {
        throw new Error("BOT_DELEGATION_NOT_FOUND");
      }
      return record.phase === "creating" ? confirmStart(paseo, record) : startResult(record);
    }),
    async status(id: string, source: Address) {
      const record = await read(id);
      if (!record || record.source.serverId !== source.serverId || record.source.agentId !== source.agentId) {
        throw new Error("BOT_DELEGATION_NOT_FOUND");
      }
      return { phase: record.phase, agentId: record.agentId, delivery: record.delivery,
        deliveryError: record.deliveryError, startError: record.startError };
    },
    async finish(paseo: PaseoApi, agent: AgentIdentity, turnId: string | null, outcome: Outcome) {
      const taskId = await serialized(async () => {
        const record = await identity(agent);
        if (!record || stopped()) return;
        if (record.result) {
          await deliver(paseo, record);
          return record.taskId;
        }
        const outcomes = record.outcomes ??= [];
        if (!outcomes.some((event) => event.turnId === turnId)) {
          outcomes.push({ turnId, outcome });
          await save(record);
        }
        const result = firstTurn(await timelineFromMessage(paseo.agents.ref(agent.id).timeline, record.messageId));
        const first = outcomes.find((event) => event.turnId === (result.turnId ?? turnId));
        if (!first) return;
        await complete(paseo, record, first.outcome, result);
        return record.taskId;
      });
      if (taskId) await recover(paseo, taskId);
    },
  };
}
