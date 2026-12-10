import { z } from "zod";
import { comparePairSchema } from "./visual-compare";

export const visualCompareMessage = z.array(z.union([
  z.object({ text: z.string() }), z.object({ pair: comparePairSchema }),
]));
export type CompareMessage = z.infer<typeof visualCompareMessage>;

// Keep other fenced examples and unrecognised message metadata under their native renderers.
export function transformVisualComparison({ item, phase }: {
  item: { type: string; text?: string }; phase: "streaming" | "complete";
}) {
  const text = item.text;
  if (phase !== "complete" || item.type !== "assistant_message" || !text?.includes("```paseo-compare")
    || text.length > 64000 || Object.keys(item).some(key => !["type", "text", "messageId"].includes(key))) return;
  const parts: CompareMessage = [];
  const fences = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)\r?$/gm;
  let last = 0, start = 0, marker = "", language = "", body = 0, count = 0;
  for (const match of text.matchAll(fences)) {
    const delimiter = match[1]!;
    const suffix = match[2]!.trim();
    if (!marker) {
      marker = delimiter;
      language = suffix;
      if (["ui", "app"].includes(language)) return;
      start = match.index!;
      body = start + match[0].length;
    } else if (!suffix && delimiter[0] === marker[0] && delimiter.length >= marker.length) {
      if (language === "paseo-compare" && marker.startsWith("`")) {
        let raw: unknown;
        try { raw = JSON.parse(text.slice(body, match.index)); } catch { return; }
        const parsed = comparePairSchema.safeParse(raw);
        if (!parsed.success || ++count > 4) return;
        if (text.slice(last, start).trim()) parts.push({ text: text.slice(last, start) });
        parts.push({ pair: parsed.data });
        last = match.index! + match[0].length;
      }
      marker = "";
    }
  }
  if (!count || marker && language === "paseo-compare") return;
  if (text.slice(last).trim()) parts.push({ text: text.slice(last) });
  return { items: [{ type: "plugin" as const, kind: "visual-comparison", version: 1, data: parts }] };
}
