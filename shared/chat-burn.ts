import { z } from "zod";

// Only project metering fields. Chat text, tool arguments and results stay out of the report.
const metric = z.object({ label: z.enum(["Cost", "Tokens", "Model", "Cache", "Cache (last turn)", "Cache (last reply)"]), value: z.string().min(1).max(200) });

function metrics(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap(value => {
    const parsed = metric.safeParse(value);
    return parsed.success ? [parsed.data] : [];
  });
}

export function burnReport(page: { agent?: unknown; entries: readonly unknown[] }) {
  const session = z.object({ sessionMetrics: z.unknown().optional() }).safeParse(page.agent).data;
  const turns = page.entries.flatMap(raw => {
    const entry = z.object({ seqStart: z.number(), timestamp: z.string(), turnMetrics: z.unknown().optional() }).safeParse(raw).data;
    if (!entry) return [];
    const rows = metrics(entry.turnMetrics);
    return rows.length ? [{ seq: entry.seqStart, timestamp: entry.timestamp, rows }] : [];
  }).reverse();
  return { session: metrics(session?.sessionMetrics), turns };
}
