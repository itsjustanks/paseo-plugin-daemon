import { describe, expect, it } from "vitest";
import { diskCard } from "../shared/disk-card";

describe("Gen-UI disk snapshots", () => {
  it("preserves allocation and coverage without filename or fence interpolation", () => {
    const card = diskCard([
      { name: "a", allocated: 0, partial: false, measured: false },
      { name: 'a"```\nx', allocated: 27, partial: true, measured: true },
    ], false);
    expect(card).not.toContain("```");
    const table = JSON.parse(card.slice(card.indexOf('], ') + 3, -3));
    expect(table).toEqual([['a"```\nx', "27", "Lower bound"], ["a", "0", "Metadata only"]]);
  });
});
