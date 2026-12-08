import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

const name = z.string().trim().min(1).max(200);
export const CategorySchema = z.object({ section: name, subsection: name }).strict();
export const AgentControlsSettingsSchema = z.object({
  contextWarningPercent: z.number().int().min(50).max(99).default(80),
  classifierProvider: z.string().trim().max(200).default(""),
  classifierModel: z.string().trim().max(200).default(""),
  categories: z.record(name, CategorySchema).default({}),
});
export type AgentControlsSettings = z.infer<typeof AgentControlsSettingsSchema>;
export const agentControlsSettings = defineSettings({
  id: "agent-controls", scope: "host", version: 1, schema: AgentControlsSettingsSchema,
});
export const AGENT_CONTROLS_DEFAULTS = AgentControlsSettingsSchema.parse({});
export const AGENT_CONTROL_LIMITS = [
  "Auto-compaction is unavailable: the public SDK has no compact operation. Context warnings do not send prompts or interrupt agents.",
  "Global and per-host agent concurrency limits are unavailable through the public SDK. Native Git throttling is separate and remains unchanged.",
  "Skill categories are local to this host's Tools settings; they do not move, publish, sync, or overwrite skill files or BB categories.",
] as const;

export function contextPercent(used?: number, maximum?: number): number | null {
  if (used === undefined || maximum === undefined || !Number.isFinite(used) || !Number.isFinite(maximum) || used < 0 || maximum <= 0) return null;
  return used / maximum * 100;
}

/** Only an exact, unambiguous family match is a free suggestion. Never relocates a placed skill. */
export function familyCategory(skill: string, categories: AgentControlsSettings["categories"]) {
  if (Object.hasOwn(categories, skill)) return { ...categories[skill], source: "existing" as const };
  const family = skill.split(/[-:]/)[0];
  if (!family || !/[-:]/.test(skill)) return null;
  const matches = Object.entries(categories).filter(([other]) => other !== family && other.split(/[-:]/)[0] === family);
  const unique = new Map(matches.map(([, category]) => [JSON.stringify(category), category]));
  return unique.size === 1 ? { ...unique.values().next().value!, source: "family" as const } : null;
}

export const agentControlsDiagnostics = defineRpc({
  name: "daemon-link.agent-controls.diagnostics",
  input: z.object({ agentId: name.optional() }),
  output: z.object({
    settingsReady: z.boolean(), limits: z.array(z.string()),
    running: z.number().int().nonnegative().nullable(), runningCountComplete: z.boolean(),
    gitThrottle: z.object({ maxProcessesPerSecond: z.number(), maxProcessConcurrency: z.number() }).nullable(),
    context: z.object({ percent: z.number().nullable(), threshold: z.number(), warning: z.boolean(), status: z.string() }).nullable(),
    errors: z.array(z.string()),
  }),
});
export const agentClassifierModels = defineRpc({
  name: "daemon-link.agent-controls.models", input: z.object({ provider: name }),
  output: z.object({ models: z.array(z.object({ id: z.string(), label: z.string() })), error: z.string().nullable() }),
});
export const suggestSkillCategory = defineRpc({
  name: "daemon-link.agent-controls.suggest-category",
  input: z.object({ skill: name, description: z.string().max(4000).default(""), workspaceId: name.optional(), useModel: z.boolean().default(false) }),
  output: z.object({ category: CategorySchema.nullable(), source: z.enum(["existing", "family", "model", "review"]), agentId: z.string().nullable(), message: z.string() }),
});
