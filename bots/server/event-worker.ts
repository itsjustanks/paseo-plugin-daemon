import { setTimeout as delay } from "node:timers/promises";
import type { PaseoAgent, PaseoAgentConfig, PaseoApi } from "@getpaseo/client";
import { EVENT_RUN_KEY, type EventRun, type EventTasks } from "./event-tasks.ts";
import type { EventTask } from "../shared/event-tasks.ts";
import { eventRunWasRecentlyUpdated, eventTurnError, findEventRunTurn, shortEventError } from "./event-results.ts";
import { readScheduleReportText } from "./schedule-reports.ts";

type WorkerOptions = {
  tasks: EventTasks;
  signal: AbortSignal;
  withDaemon<T>(work: (paseo: PaseoApi) => Promise<T>): Promise<T>;
  cancel(agentId: string): Promise<void>;
  bot(botId: string): Promise<{ chatId: string | null; cwd: string; name: string } | undefined>;
  workspace(paseo: PaseoApi, cwd: string): Promise<string>;
  config(paseo: PaseoApi, cwd: string, agent: EventRun["agent"]): Promise<PaseoAgentConfig>;
  redactError?(botId: string, message: string): Promise<string>;
  report(run: EventRun): Promise<void>;
  notify(botId: string): void;
};
type Blocked = NonNullable<EventTask["blocked"]>;

function unavailable(error: unknown): Blocked | undefined {
  switch ((error as Error)?.message) {
    case "BOT_PROVIDER_UNAVAILABLE": return "BOT_PROVIDER_UNAVAILABLE";
    case "BOT_MODEL_UNAVAILABLE": return "BOT_MODEL_UNAVAILABLE";
    case "BOT_MODE_UNAVAILABLE": return "BOT_MODE_UNAVAILABLE";
    case "BOT_THINKING_UNAVAILABLE": return "BOT_THINKING_UNAVAILABLE";
  }
}

function belongs(agent: PaseoAgent, run: EventRun) {
  return agent.id === run.id && agent.metadata?.[EVENT_RUN_KEY] === run.id && agent.background;
}

export function createEventWorker({ tasks, signal, withDaemon, cancel, bot, workspace, config, redactError = async (_botId, message) => message, report, notify }: WorkerOptions) {
  async function launch(paseo: PaseoApi, run: EventRun) {
    const owner = await bot(run.botId);
    if (!owner?.chatId) {
      await tasks.finish(run.id, "failed");
      return;
    }
    let selected;
    try {
      selected = await config(paseo, owner.cwd, run.agent);
    } catch (error) {
      const blocked = unavailable(error);
      if (!blocked) throw error;
      await tasks.finish(run.id, "failed", { blocked });
      notify(run.botId);
      return;
    }
    const workspaceId = await workspace(paseo, owner.cwd);
    if (signal.aborted || !await tasks.claim(run.id, owner.chatId)) return;
    // The persisted claim is written before calling the daemon. An ambiguous
    // create is reconciled by ID on the next pass, without sending the prompt again.
    const waiting = new AbortController();
    let rejection: string | undefined;
    try {
      const handle = await Promise.race([
        paseo.workspaces.ref(workspaceId).agents.create({
          agentId: run.id, idempotencyKey: "bot-event:" + run.id,
          clientMessageId: run.messageId, background: true, config: selected,
          title: owner.name, prompt: run.prompt, metadata: { [EVENT_RUN_KEY]: run.id },
          onEvent: ({ phase, error, outcomeUnknown }) => {
            if (phase === "failed" && !outcomeUnknown) rejection = error ?? "";
          },
        }),
        delay(30_000, undefined, { signal: AbortSignal.any([signal, waiting.signal]), ref: false }).then(() => {
          throw new Error("EVENT_RUN_START_TIMEOUT");
        }),
      ]);
      if (handle.id !== run.id) throw new Error("EVENT_RUN_START_FAILED");
    } catch (error) {
      if (rejection !== undefined) await tasks.finish(run.id, "failed", { failure: shortEventError(await redactError(run.botId, rejection)) });
      throw error;
    } finally {
      waiting.abort();
    }
    await tasks.started(run.id);
    notify(run.botId);
  }

  async function recover(paseo: PaseoApi, run: EventRun) {
    const handle = paseo.agents.ref(run.id);
    const agent = (await handle.refresh())?.agent;
    if (!agent || !belongs(agent, run)) {
      // A lost create response can precede the daemon making the Agent visible.
      if (!agent && run.phase === "starting" && eventRunWasRecentlyUpdated(run)) return;
      await tasks.finish(run.id, "failed");
      return;
    }
    if (agent.pendingPermissions.length && !agent.archivedAt) {
      await tasks.permission(run.id);
      await cancel(run.id);
      return;
    }
    if (agent.status === "initializing" || agent.status === "running" || agent.activeTurn) return;
    if (run.permission) {
      await tasks.finish(run.id, "permission");
      return;
    }
    const turn = await findEventRunTurn(handle.timeline, run.messageId);
    if (!turn && eventRunWasRecentlyUpdated(run, agent.updatedAt)) return;
    const snapshot = turn?.agent ?? agent;
    if (snapshot.status === "initializing" || snapshot.status === "running" || snapshot.activeTurn) return;
    const observed = run.turnOutcomes?.find(({ turnId }) => turnId === turn?.id);
    const failure = await redactError(run.botId, eventTurnError(turn));
    if (observed) {
      await tasks.finish(run.id, observed.result, { turnId: observed.turnId, failure });
      return;
    }
    // Give the asynchronous terminal hook a worker interval to record its outcome.
    if (!failure && Date.now() - Date.parse(snapshot.updatedAt) < 2_000) return;
    // A later turn can change status and lastError. Use only the event turn's
    // own result when the snapshot no longer describes that turn.
    const completed = turn && !failure && !turn.entries.some(({ item }) => item.type === "error") &&
      (turn.isLatest ? snapshot.status === "idle" && !snapshot.archivedAt && snapshot.attentionReason !== "error" &&
        turn.entries.some(({ item }) => item.type === "assistant_message")
        : Boolean(await readScheduleReportText(handle.timeline, turn.id, { requireTurn: true })));
    await tasks.finish(run.id, completed ? "completed" : "failed", {
      turnId: turn?.id, ...(completed ? {} : { failure }),
    });
  }

  return async function tick() {
    if (signal.aborted) return;
    const pending = await tasks.pending();
    if (!pending.length) return;
    await withDaemon(async (paseo) => {
      // Reconcile work the daemon may already have started before claiming new work.
      for (const run of pending.filter(({ phase }) => phase !== "queued").concat(pending.filter(({ phase }) => phase === "queued"))) {
        if (signal.aborted) return;
        try {
          if (run.phase === "queued") await launch(paseo, run);
          else if (run.phase === "finished") {
            await report(run);
            await tasks.reported(run.id);
            notify(run.botId);
          } else await recover(paseo, run);
        } catch (error) {
          if (!signal.aborted) console.warn("Could not reconcile Bot event run", run.id,
            await redactError(run.botId, error instanceof Error ? error.message : ""));
        }
      }
    });
  };
}
