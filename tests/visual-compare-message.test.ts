import { describe, expect, it } from "vitest";
import { transformVisualComparison as transform } from "../shared/visual-compare-message";

const pair = { title: "Header", before: "reviews/a/before.png", after: "reviews/a/after.png" };
const block = "```paseo-compare\n" + JSON.stringify(pair) + "\n```";
const run = (text: string) => transform({ item: { type: "assistant_message", text }, phase: "complete" });
describe("comparison message", () => {
  it("keeps both captions and supports two matched review pairs", () => {
    expect(run("Before\n" + block + "\nBetween\n" + block + "\nAfter")?.items[0]?.data)
      .toEqual([{ text: "Before\n" }, { pair }, { text: "\nBetween\n" }, { pair }, { text: "\nAfter" }]);
  });
  it("passes through quoted examples, incomplete output, other renderers and unknown paths", () => {
    for (const text of ["````md\n" + block + "\n````", block.slice(0,-3), block.replace("before.png", "../escape.png"),
      "```ui\nCard()\n```\n" + block, block + "\n```app\n<html></html>\n```"]) expect(run(text)).toBeUndefined();
    expect(transform({ item: { type: "user_message", text: block }, phase: "complete" })).toBeUndefined();
    expect(transform({ item: { type: "assistant_message", text: block }, phase: "streaming" })).toBeUndefined();
  });
});
