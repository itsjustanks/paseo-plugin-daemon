import { describe, expect, it } from "vitest";
import { burnReport, formatUsd, meteredTotal, sessionUsage, turnsInRange } from "../shared/chat-burn";

describe("provider chat readings", () => {
  it("keeps session totals separate and shows turns newest first without chat content", () => {
    function turn(seq: number, label: string, value: string) {
      return { seqStart: seq, timestamp: "2026-12-06", turnMetrics: [{ label, value }, { label: "Other", value: "raw" }], item: { text: "private" } };
    }
    const report = burnReport({ agent: { sessionMetrics: [{ label: "Cost", value: "$3" }] }, entries: [turn(4, "Cost", "$1"), turn(8, "Tokens", "200 / 100")] });
    expect(report.session).toEqual([{ label: "Cost", value: "$3" }]);
    expect(report.turns.map(turn => turn.seq)).toEqual([8, 4]);
    expect(JSON.stringify(report)).not.toMatch(/raw|private/);
  });
  it("preserves missing costs and accepts old or partial history", () => {
    expect(burnReport({ entries: [null, { seq: 1, timestamp: "old" }] })).toEqual({ session: [], turns: [] });
  });
});

describe("loaded usage", () => {
  it("totals numeric USD only, preserving zero, absent costs and provider upper bounds", () => {
    const read = (value: string) => sessionUsage([{ label: "Cost", value }]);
    const rows = [read("$0"), read("$2.34"), read("<$0.001"), read("£10"), sessionUsage(null)];
    expect(rows.map(row => row.dollars)).toEqual([0, 2.34, null, null, null]);
    expect(rows[2]?.value).toBe("<$0.001");
    expect(meteredTotal(rows)).toEqual({ priced: 2, dollars: 2.34 });
    expect(formatUsd(0.004)).toBe("$0.004");
    expect(formatUsd(2)).toBe("$2.00");
  });

  it("counts local calendar days and excludes future timestamps", () => {
    const now = new Date(2026, 4, 15, 18);
    const turns = [15, 14, 9, 8, 16].map((day, seq) => ({ seq, timestamp: new Date(2026, 4, day).toISOString(), rows: [] }));
    expect(turnsInRange(turns, "Today", now)).toEqual(turns.slice(0, 1));
    expect(turnsInRange(turns, "7 days", now)).toEqual(turns.slice(0, 3));
    expect(turnsInRange(turns, "30 days", now)).toEqual(turns.slice(0, 4));
    expect(turnsInRange(turns, "All loaded", now)).toBe(turns);
  });
});
