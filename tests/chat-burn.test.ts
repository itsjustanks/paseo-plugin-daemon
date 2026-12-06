import { describe, expect, it } from "vitest";
import { burnReport } from "../shared/chat-burn";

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
