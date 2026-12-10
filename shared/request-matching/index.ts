import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const MatchingSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  maxMatches: z.number().int().min(1).max(8).default(3),
  maxBytes: z.number().int().min(256).max(8192).default(2048),
});
export type MatchingSettings = z.infer<typeof MatchingSettingsSchema>;
export const matchingSettings = defineSettings({ id: "skill-matching", scope: "host", version: 1, schema: MatchingSettingsSchema });
export const MetadataSchema = z.object({ name: z.string().max(200), description: z.string().max(1600), path: z.string().max(2048), scope: z.enum(["user", "project"]), source: z.enum(["provider", "tools"]).optional() });
export type SkillMetadata = z.infer<typeof MetadataSchema>;
export const previewMatches = defineRpc({
  name: "daemon-link.request-matching.preview",
  input: z.object({ agentId: z.string().min(1).max(200), prompt: z.string().min(1).max(16000), refresh: z.boolean().default(false) }),
  output: z.object({ matches: z.array(MetadataSchema.extend({ score: z.number(), terms: z.array(z.string()) })), note: z.string(), truncated: z.boolean() }),
});
const stop = new Set("a an the and or to of for in on with from this that is it please can you help me use using make do how what i want need skill skills yes ok okay continue proceed thanks thank implement create update fix add code project files task work changes".split(" "));
export function terms(text: string): string[] {
  return [...new Set((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(t => t.length > 2 && !stop.has(t)))].slice(0, 256);
}
// The native composer can run without the browser TextEncoder global.
export function byteLength(text: string): number {
  let bytes = 0;
  for (const character of text) {
    const code = character.codePointAt(0)!;
    if (code <= 0x7f) bytes += 1;
    else if (code <= 0x7ff) bytes += 2;
    else if (code <= 0xffff) bytes += 3;
    else bytes += 4;
  }
  return bytes;
}
/** References are data. Descriptions and skill bodies never become prompt instructions. */
export function references(skills: readonly SkillMetadata[]): string {
  return skills.length ? "\n\nSelected skill references (review their instructions if relevant):\n" + skills.map(s => JSON.stringify({ skill: s.name, file: s.path })).join("\n") : "";
}
export function rankSkills(prompt: string, skills: readonly SkillMetadata[], settings: MatchingSettings) {
  if (!settings.enabled || !terms(prompt).length) return [];
  const query = terms(prompt);
  const unique = [...new Map(skills.map(s => [s.path, s])).values()];
  const docs = unique.map(skill => ({ skill, names: terms(skill.name), words: terms(skill.name + " " + skill.description) }));
  const frequencies = new Map<string, number>();
  for (const doc of docs) for (const word of doc.words) frequencies.set(word, (frequencies.get(word) ?? 0) + 1);
  const ranked = docs.map(({ skill, names, words }) => {
    const hits = query.filter(t => words.includes(t));
    const nameHit = hits.some(t => names.includes(t));
    // Generic prose needs corroboration; a concrete name is a stronger signal.
    const score = hits.reduce((sum, t) => sum + Math.log(1 + docs.length / (frequencies.get(t) ?? 1)) * (names.includes(t) ? 3 : 1), 0);
    const distinctive = hits.filter(t => (frequencies.get(t) ?? 0) <= Math.max(1, docs.length / 2));
    return { ...skill, score, terms: hits, accepted: nameHit || (hits.length >= 2 && distinctive.length >= 1) };
  }).filter(s => s.accepted && s.score > 0).sort((a, b) => b.score - a.score || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const result: Array<SkillMetadata & { score: number; terms: string[] }> = [];
  for (const { accepted: _, ...skill } of ranked) {
    if (result.length >= settings.maxMatches) break;
    if (byteLength(references([...result, skill])) <= settings.maxBytes) result.push(skill);
  }
  return result;
}
