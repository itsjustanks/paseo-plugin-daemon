import type { PaseoAgentTimelineHandle } from "@getpaseo/client";
import type { EventRun } from "./event-tasks.ts";
import { readScheduleReportText } from "./schedule-reports.ts";

type Timeline = Pick<PaseoAgentTimelineHandle, "refetch">;

export function eventRunWasRecentlyUpdated(run: EventRun, updatedAt?: string | null) {
  return Date.now() - Date.parse(updatedAt ?? run.startedAt ?? run.createdAt) < 120_000;
}

export async function findEventRunTurn(timeline: Timeline, messageId: string) {
  const options = { limit: 1, wholeTurns: true, projection: "canonical" } as const;
  let page = await timeline.refetch({ ...options, direction: "tail" });
  const agent = page.agent;
  let newerTurn = false;
  for (;;) {
    if (page.error) throw new Error(page.error);
    if (page.reset && page.direction === "before") throw new Error("The event run timeline changed while reading its turn");
    const prompt = page.entries.find(({ item, turnId }) => turnId && item.type === "user_message" &&
      (item.clientMessageId === messageId || item.messageId === messageId));
    if (prompt?.turnId) {
      const entries = page.entries.filter(({ turnId, seqStart }) => turnId === prompt.turnId && seqStart >= prompt.seqStart);
      const isLatest = !newerTurn && !page.entries.some(({ turnId, seqStart, item }) =>
        seqStart > prompt.seqStart && (turnId !== undefined && turnId !== prompt.turnId || item.type === "user_message"));
      return { id: prompt.turnId, entries, isLatest, agent };
    }
    newerTurn ||= page.entries.some(({ turnId, item }) => turnId !== undefined || item.type === "user_message");
    if (!page.hasOlder || !page.startCursor) return;
    page = await timeline.refetch({ ...options, direction: "before", cursor: page.startCursor });
  }
}

export function shortEventError(message?: string | null) {
  const line = message?.trim().split(/\r?\n/, 1)[0]?.trim() ?? "";
  return line.length > 300 ? line.slice(0, 299) + "…" : line;
}

export function eventTurnError(turn: Awaited<ReturnType<typeof findEventRunTurn>>) {
  if (!turn) return "";
  const errors = turn.entries.filter(({ item }) => item.type === "error").sort((a, b) => b.seqEnd - a.seqEnd);
  for (const { item } of errors) {
    if (item.type !== "error") continue;
    const message = shortEventError(item.message);
    if (message) return message;
  }
  return turn.isLatest ? shortEventError(turn.agent?.lastError) : "";
}

export async function readEventResultText(run: EventRun, timeline?: Timeline) {
  if (run.configUnavailable || run.result === "permission") return "";
  if (run.result === "failed" && run.failure) return run.failure;
  if (!timeline || !run.result) return "";
  if (run.result === "completed" && run.turnId) {
    return readScheduleReportText(timeline, run.turnId, { requireTurn: true });
  }
  const turn = await findEventRunTurn(timeline, run.messageId);
  if (!turn || (run.turnId && turn.id !== run.turnId)) {
    if (eventRunWasRecentlyUpdated(run)) throw new Error("The event run's submitted message is not visible");
    return "";
  }
  return run.result === "failed" ? eventTurnError(turn) : readScheduleReportText(timeline, turn.id, { requireTurn: true });
}
