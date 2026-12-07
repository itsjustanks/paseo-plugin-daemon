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

/** Only add amounts Paseo displays in USD. Keep upper bounds and missing costs distinct. */
export function reportedDollars(value?: string) {
  if (!value || !/^\$\d+(?:\.\d+)?$/.test(value)) return null;
  const amount = Number(value.slice(1));
  return Number.isFinite(amount) ? amount : null;
}

export function sessionUsage(raw: unknown) {
  const rows = metrics(raw);
  const value = rows.find(row => row.label === "Cost")?.value;
  return { value, dollars: reportedDollars(value), tokens: rows.find(row => row.label === "Tokens")?.value };
}

export type BurnRange = "All loaded" | "Today" | "7 days" | "30 days";
export function turnsInRange(turns: ReturnType<typeof burnReport>["turns"], range: BurnRange, now: Date) {
  if (range === "All loaded") return turns;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() - ({ Today: 0, "7 days": 6, "30 days": 29 }[range]));
  return turns.filter(turn => {
    const time = Date.parse(turn.timestamp);
    return time >= start.getTime() && time <= now.getTime();
  });
}

export function meteredTotal(readings: readonly { dollars: number | null }[]) {
  const amounts = readings.flatMap(row => row.dollars === null ? [] : [row.dollars]);
  return { priced: amounts.length, dollars: amounts.reduce((total, amount) => total + amount, 0) };
}

export const formatUsd = (value: number) => "$" + value.toFixed(value < 1 ? 3 : 2);
