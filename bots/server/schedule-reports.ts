import { join } from "node:path";
import type { PaseoAgentTimelineHandle } from "@getpaseo/client";
import type { z } from "zod";
import { SCHEDULE_RESULT_KIND, type scheduledResult } from "../shared/bots.ts";
import { readJson, writeJson } from "./json-file.ts";

type ReportTimeline = Pick<PaseoAgentTimelineHandle, "append" | "refetch">;

export type ScheduleReport = {
  id: string;
  agentId: string;
  at: string;
  data: z.infer<typeof scheduledResult>;
};

export function createScheduleReportStore(root: string) {
  const file = (botId: string) => join(root, "bots", botId, "schedule-reports.json");
  return {
    read: (botId: string) => readJson<ScheduleReport[]>(file(botId), []),
    write: (botId: string, reports: ScheduleReport[]) => writeJson(file(botId), reports),
  };
}

export function appendScheduleReport(timeline: ReportTimeline, report: ScheduleReport) {
  return timeline.append({ type: "plugin", kind: SCHEDULE_RESULT_KIND, version: 1, id: report.id, data: report.data });
}

export async function restoreScheduleTimeline(timeline: ReportTimeline, reports: ScheduleReport[]) {
  const missing = new Map(reports.map((report) => [report.id, report]));
  if (!missing.size) return;
  let page = await timeline.refetch({ direction: "tail", projection: "canonical" });
  for (;;) {
    if (page.error) throw new Error(page.error);
    for (const { item } of page.entries) {
      if (item.type === "plugin" && item.kind === SCHEDULE_RESULT_KIND) missing.delete(item.id);
    }
    if (!missing.size || !page.hasOlder || !page.startCursor) break;
    page = await timeline.refetch({ direction: "before", cursor: page.startCursor, projection: "canonical" });
  }
  for (const report of [...missing.values()].sort((a, b) => a.at.localeCompare(b.at))) {
    await appendScheduleReport(timeline, report);
  }
}

export async function readScheduleReportText(
  timeline: Pick<ReportTimeline, "refetch">,
  turnId?: string | null,
  { startedAt, endedAt, requireTurn }: { startedAt?: string; endedAt?: string; requireTurn?: boolean } = {},
) {
  if (!turnId && !startedAt) return "";
  const options = { limit: 1, wholeTurns: true, projection: "projected" } as const;
  let page = await timeline.refetch({ ...options, direction: "tail" });
  for (;;) {
    if (page.error) throw new Error(page.error);
    const entries = page.entries.filter((entry) =>
      (!turnId || entry.turnId === turnId) &&
      (!startedAt || entry.timestamp >= startedAt) &&
      (!endedAt || entry.timestamp <= endedAt));
    if (entries.length) {
      // The projected timeline merges message chunks, but has no assistant phase.
      // Tool updates are folded into the start row, so compare where each item ends.
      for (const { item } of entries.sort((a, b) => b.seqEnd - a.seqEnd)) {
        if (item.type === "assistant_message" && item.text.trim()) return item.text;
        if (item.type === "tool_call" || item.type === "reasoning" ||
            item.type === "todo" || item.type === "user_message") break;
      }
      return "";
    }
    if ((!turnId && !endedAt) || !page.hasOlder || !page.startCursor ||
        (startedAt && page.entries.every(({ timestamp }) => timestamp < startedAt))) {
      if (requireTurn) throw new Error("The event run turn is not visible in its projected timeline");
      return "";
    }
    page = await timeline.refetch({ ...options, direction: "before", cursor: page.startCursor });
    if (page.reset && !page.error) throw new Error("The run timeline changed while reading its result");
  }
}
