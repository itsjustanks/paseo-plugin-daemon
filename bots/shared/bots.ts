import { mcpChange, mcpEntry, mcpReview, mcpStatus } from "./private-mcp.ts";
import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";
import { eventConnection, eventTask as eventTriggerTask, eventTaskMutations, eventTaskReview } from "./event-tasks.ts";

export const BOT_METADATA_KEY = "personal-assistants.bot-id";
export const BOT_HOST_METADATA_KEY = "personal-assistants.bot-host-id";
export const defaultBotColor = "#83CBAC";

export const portraitChoices = ["bean", "square", "cushion", "bun", "diamond", "arch", "riverStone", "pudding"] as const;
const portrait = z.enum(portraitChoices);
const botId = z.string().regex(/^(?:primary|[0-9a-f-]{36})$/);
const id = z.string().min(1).max(160);
const storedName = z.string().min(1).max(80).refine((value) => value.trim().length > 0);
const name = z.string().trim().pipe(storedName);
const content = z.string().trim().min(1).max(32_000);
const storedRole = z.string().max(16_000);
const role = z.string().trim().pipe(storedRole);
const color = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
const taskAgent = z.object({ provider: id, model: id.optional(), modeId: id.optional(), thinkingOptionId: id.optional() });
export type TaskAgent = z.infer<typeof taskAgent>;
const providerOption = z.union([z.string().max(512), z.boolean()]);
export const botAgentConfig = taskAgent.extend({ options: z.record(z.string(), providerOption).optional() });
export type BotAgentConfig = z.infer<typeof botAgentConfig>;
export function scheduleAgentDefaults(config?: BotAgentConfig | null, override?: TaskAgent): TaskAgent | undefined {
  if (!config || (override && override.provider !== config.provider)) return override;
  const model = override?.model ?? config.model;
  const thinking = override?.thinkingOptionId ?? (model === config.model ? config.thinkingOptionId : undefined);
  return {
    provider: config.provider,
    ...(model && { model }),
    ...(thinking && { thinkingOptionId: thinking }),
    ...(override?.modeId && { modeId: override.modeId }),
  };
}

const delegationNote = z.string().trim().max(120).refine((value) => !/[\r\n]/.test(value));
export const profile = z.object({
  name, role: role.optional(), portrait: portrait.optional(), color: color.optional(), memoryEnabled: z.boolean().optional(),
  delegationNote: delegationNote.optional(), agentConfig: botAgentConfig.nullable().optional(),
});
const profileResult = profile.extend({ role, portrait, color });
export type Profile = z.infer<typeof profileResult>;
const agentRef = z.object({ kind: z.literal("agent"), id, key: z.string(), hostId: id });
export const MEMORY_CATEGORIES = ["preferences", "facts", "events", "experience", "rules"] as const;
export const memoryCategory = z.enum(MEMORY_CATEGORIES);
export type MemoryCategory = z.infer<typeof memoryCategory>;

const memoryHistoryItem = z.object({
  revision: z.number().int().positive(),
  action: z.enum(["add", "update", "merge", "forget", "restore"]),
  by: z.enum(["bot", "user", "system"]),
  at: z.string(),
  reason: z.string().optional(),
  previousL0: z.string().optional(),
});
export type MemoryHistoryItem = z.infer<typeof memoryHistoryItem>;

const memory = z.object({
  id,
  uri: z.string().min(1).max(200),
  category: memoryCategory,
  l0: z.string().max(200),
  l1: z.string().max(1200),
  l2: z.string().max(32_000),
  tags: z.array(z.string().max(64)).max(10),
  entities: z.array(z.string().max(80)).max(12),
  importance: z.number().int().min(1).max(5),
  pinned: z.boolean(),
  source: z.enum(["bot", "user"]),
  expiresAt: z.string().optional(),
  archived: z.boolean(),
  revision: z.number().int().positive(),
  createdAt: z.string(),
  updatedAt: z.string(),
  lastAccessedAt: z.string().optional(),
  accessCount: z.number().int().min(0),
  history: z.array(memoryHistoryItem),
});
const bot = profileResult.extend({
  name: storedName, role: storedRole, memoryEnabled: z.boolean().default(true), id: botId, primary: z.boolean(), agentId: id.nullable(),
  unread: z.object({ id, failed: z.boolean(), permission: z.literal(true).optional(), agentId: id.optional() }).optional(),
  running: z.boolean().optional(),
  waiting: z.boolean().optional(),
  hostId: id.optional(),
  hostLabel: z.string().optional(),
  offline: z.boolean().optional(),
});
export const skillId = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(64);
const skillDraft = z.object({ id: skillId, description: z.string().trim().min(1).max(1024), body: content, replace: id.optional() });
export const botEdit = z.object({ targetId: botId.optional(), profile: profile.omit({ memoryEnabled: true }).partial(), replace: id.optional() });
const skill = z.object({
  id: skillId, description: z.string(), body: z.string(), enabled: z.boolean(),
  source: z.enum(["bot", "user", "local", "github", "skills.sh"]),
  url: z.string().optional(), revision: z.string().optional(), canRestore: z.boolean().optional(),
});
export const scheduledResult = z.object({
  hubUrl: z.url().optional(),
  name: z.string().nullable(), text: z.string(), state: z.enum(["completed", "failed", "permission"]),
  startedAt: z.iso.datetime({ offset: true }).optional(),
  permissionStopped: z.literal(true).optional(),
  runAgentId: id.optional(), botId: botId.optional(), scheduleId: id.optional(), eventTaskId: z.uuid().optional(), eventConfigUnavailable: z.literal(true).optional(),
});
export const SCHEDULE_RESULT_KIND = "bot-schedule-result";
const task = z.object({
  id, name: z.string().nullable(), prompt: z.string(), cron: z.string(),
  timezone: z.string(), everyMs: z.number().optional(), status: z.string(), nextRunAt: z.string().nullable(), agent: taskAgent.optional(),
  running: z.literal(true).optional(),
});
export const skillAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("list") }),
  skillDraft.extend({ action: z.literal("create") }),
  skillDraft.extend({ action: z.literal("edit") }),
  z.object({ action: z.literal("toggle"), id: skillId, enabled: z.boolean() }),
  z.object({ action: z.literal("delete"), id: skillId }),
  z.object({ action: z.literal("restore"), id: skillId }),
  z.object({ action: z.literal("import"), source: z.string().trim().min(1).max(2048), selected: z.array(skillId).min(1).optional(), revision: z.string().regex(/^[a-f0-9]{40}$/).optional() }),
  z.object({ action: z.literal("preview"), source: z.string().trim().min(1).max(2048) }),
]);
const expiresAtField = z.string().trim().max(64).refine(
  (value) => !value || Number.isFinite(Date.parse(value)),
  "INVALID_EXPIRES_AT",
);

export const memUpsertInput = z.object({
  id: id.optional(),
  revision: z.number().int().positive().optional(),
  uri: z.string().trim().min(1).max(200).optional(),
  category: memoryCategory,
  l0: z.string().trim().max(200).optional(),
  l1: z.string().trim().max(1200).optional(),
  l2: content,
  tags: z.array(z.string().trim().min(1).max(64)).max(10).optional(),
  entities: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
  importance: z.number().int().min(1).max(5).optional(),
  pinned: z.boolean().optional(),
  expiresAt: expiresAtField.optional(),
  mode: z.enum(["auto", "add", "update", "merge"]).optional(),
  reason: z.string().trim().max(240).optional(),
});
export const memForgetInput = z.object({
  target: z.string().trim().min(1).max(200),
  revision: z.number().int().positive(),
  reason: z.string().trim().max(240).optional(),
  permanent: z.boolean().optional(),
});
export const memoryAction = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("list"),
    category: memoryCategory.optional(),
    query: z.string().trim().max(200).optional(),
    pinnedOnly: z.boolean().optional(),
    includeArchived: z.boolean().optional(),
  }),
  memUpsertInput.omit({ uri: true, mode: true }).extend({
    action: z.literal("save"), category: memoryCategory.default("facts"),
  }),
  memForgetInput.omit({ target: true }).extend({ action: z.literal("forget"), id }),
  memForgetInput.omit({ target: true, permanent: true }).extend({ action: z.literal("restore"), id }),
  z.object({ action: z.literal("reset-cache") }),
]);

export const memLsInput = z.object({
  category: memoryCategory.optional(),
  includeArchived: z.boolean().optional(),
});
export const memSearchInput = z.object({
  query: z.string().trim().min(1).max(400),
  category: memoryCategory.optional(),
  tags: z.array(z.string().trim().min(1).max(64)).max(10).optional(),
  minImportance: z.number().int().min(1).max(5).optional(),
  detailLevel: z.enum(["l0", "l1"]).optional(),
  limit: z.number().int().min(1).max(20).optional(),
});
export const memOverviewInput = z.object({
  category: memoryCategory.optional(),
  targets: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
});
export const memReadInput = z.object({
  target: z.string().trim().min(1).max(200),
  includeHistory: z.boolean().optional(),
});
const hubTrigger = z.object({
  triggerRef: z.uuid(), name: z.string(), event: z.string(), target: z.string(),
  status: z.enum(["available", "TARGET_MISMATCH", "TRIGGER_NOT_AVAILABLE", "BOT_EXECUTION_UNAVAILABLE", "HUB_NOT_CONNECTED"]),
  organizationId: z.uuid().optional(), organizationSlug: z.string().optional(), configurationDigest: z.string().optional(),
  provider: z.string().optional(), model: z.string().optional(), mode: z.string().optional(), prompt: z.string().optional(),
});
export type HubTrigger = z.infer<typeof hubTrigger>;
export const hubBindingPreview = z.object({
  kind: z.literal("hub.binding"), action: z.enum(["bind", "unbind"]),
  trigger: hubTrigger, botName: z.string(), originAgentId: z.string(),
});
export type HubBindingPreview = z.infer<typeof hubBindingPreview>;
const eventTask = z.object({
  id: z.uuid(), trigger: hubTrigger,
  state: z.enum(["ready", "unknown", "changed", "unavailable"]),
  latest: z.enum(["completed", "failed", "permission"]).optional(),
});
const hubTriggerList = z.object({ action: z.literal("list_hub_triggers"), cursor: z.uuid().optional() });
export const eventTaskActions = [
  hubTriggerList,
  z.object({ action: z.literal("bind_hub_trigger"), triggerRef: z.uuid(), replace: id.optional() }),
  z.object({ action: z.literal("unbind_hub_trigger"), bindingId: z.uuid(), replace: id.optional() }),
] as const;
export const taskAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("list"), kind: z.enum(["schedule", "event", "event_trigger"]).optional() }),
  z.object({ action: z.literal("save"), id: id.optional(), name: name.optional(), prompt: content,
    cron: z.string().trim().regex(/^\S+(?: +\S+){4}$/).max(100), timezone: z.string().trim().min(1).max(100), agent: taskAgent.optional() }),
  z.object({ action: z.literal("pause"), id }),
  z.object({ action: z.literal("resume"), id }),
  z.object({ action: z.literal("run"), id }),
  z.object({ action: z.literal("delete"), id }),
]);
const newBotSkill = skillDraft.omit({ replace: true }).partial({ description: true });
const newBotTask = z.object({
  sourceIndex: z.number().int().nonnegative().optional(),
  name: name.optional(), prompt: content.optional(),
  cron: z.string().trim().min(1).max(100).optional(), timezone: z.string().trim().min(1).max(100).optional(),
  agent: taskAgent.optional(),
});
export const botCreate = profile.extend({
  memoryEnabled: z.boolean().optional().describe("Whether this Bot can use saved memories across conversations. Set false if the user explicitly asks to use only the current conversation. Omit to keep the default enabled."),
  replace: id.optional(), importRef: z.uuid().optional(),
  skills: z.array(newBotSkill).max(200).optional(), tasks: z.array(newBotTask).max(100).optional(),
});
export type NewBotSkill = z.infer<typeof newBotSkill>;
export type NewBotTask = z.infer<typeof newBotTask>;
export type NewBotTaskReview = z.infer<typeof newBotTaskReview>;
const newBotTaskReview = newBotTask.extend({
  sourceActive: z.boolean().optional(), sourceSchedule: z.string().optional(),
  state: z.enum(["unselected", "failed", "created"]),
  error: z.string().optional(),
});
const hubSettingsActions = [
  z.object({ action: z.literal("review_hub_bind"), triggerRef: z.uuid() }),
  z.object({ action: z.literal("review_hub_unbind"), bindingId: z.uuid() }),
  z.object({ action: z.literal("resolve_hub_review"), id, decision: z.enum(["confirm", "discard"]) }),
] as const;
const taskPermissions = z.object({ action: z.literal("permissions"), id, provider: id, modeId: id });
export type TaskPermissions = z.infer<typeof taskPermissions>;
const labeledOption = z.object({ id: z.string(), label: z.string(), description: z.string().optional() });
const controlBase = z.object({ key: z.string(), label: z.string(), description: z.string().optional() });
const agentOptions = z.object({
  providers: z.array(z.string()).optional(),
  models: z.array(labeledOption.extend({
    isDefault: z.boolean().optional(), thinkingOptions: z.array(labeledOption).optional(),
  })).optional(),
  modes: z.array(labeledOption).optional(),
  controls: z.array(z.discriminatedUnion("type", [
    controlBase.extend({ type: z.literal("toggle"), defaultValue: z.boolean().optional() }),
    controlBase.extend({ type: z.literal("select"), defaultValue: z.string().optional(),
      choices: z.array(z.object({ value: z.string(), label: z.string() })) }),
  ])).optional(),
  options: z.record(z.string(), z.unknown()).optional(),
});
export const assistantRpc = defineRpc({
  name: "assistants",
  input: z.discriminatedUnion("op", [
    z.object({ op: z.literal("agent-options"), id: botId.optional(), hostId: id.optional(), config: botAgentConfig.optional() }),
    z.object({ op: z.literal("list"), local: z.boolean().optional(), knownHostIds: z.array(id).optional() }),
    z.object({ op: z.literal("create"), profile, hostId: id.optional() }),
    z.object({ op: z.literal("update"), id: botId, profile: profile.partial({ name: true }), hostId: id.optional() }),
    z.object({ op: z.literal("get"), id: botId, hostId: id.optional() }),
    z.object({ op: z.literal("delete"), id: botId, hostId: id.optional() }),
    z.object({ op: z.literal("mcp"), id: botId, hostId: id.optional(),
      change: z.union([z.strictObject({ action: z.enum(["list", "reopen"]) }), mcpChange]) }),
    z.object({ op: z.literal("open"), id: botId, hostId: id.optional() }),
    z.object({ op: z.literal("viewed"), id: botId, agentId: id, resultId: id, hostId: id.optional() }),
    z.object({ op: z.literal("memory"), id: botId, change: memoryAction, hostId: id.optional() }),
    z.object({ op: z.literal("skills"), id: botId, change: skillAction, hostId: id.optional() }),
    z.object({ op: z.literal("tasks"), id: botId, change: z.discriminatedUnion("action", [...taskAction.options, taskPermissions, hubTriggerList, ...hubSettingsActions, ...eventTaskMutations,
      z.object({ action: z.literal("event_connection"), id: z.uuid() })]), hostId: id.optional() }),
  ]),
  output: z.object({
    agentOptions: agentOptions.optional(), bots: z.array(bot).optional(), bot: bot.optional(), agent: agentRef.optional(), memories: z.array(memory).optional(),
    skills: z.array(skill).optional(), tasks: z.array(task).optional(), error: z.string().optional(),
    mcpServers: z.array(mcpEntry).optional(), mcpStatus: mcpStatus.optional(),
    eventTriggers: z.array(eventTriggerTask).optional(), savedEventTask: eventTriggerTask.optional(), eventConnection: eventConnection.optional(),
    hubEventsSupported: z.literal(true).optional(), eventTasks: z.array(eventTask).optional(), hubReview: hubBindingPreview.extend({ id }).optional(),
    hubTriggers: z.array(hubTrigger).optional(), hubUrl: z.url().optional(),
    hubAccessUnknown: z.literal(true).optional(), nextCursor: z.uuid().optional(),
    reachableHostIds: z.array(id).optional(), registeredHostIds: z.array(id).optional(),
    initialized: z.boolean().optional(),
    failedHosts: z.array(z.object({ id, label: z.string() })).optional(),
  }),
});
const changeTarget = z.union([z.literal("list"),
  z.object({ id: botId, area: z.enum(["profile", "details", "skills", "tasks", "mcp"]), hostId: id.optional() }),
]);
export type ChangeTarget = z.infer<typeof changeTarget>;
export const assistantChanges = defineSubscription({
  name: "assistant-changes", input: z.object({}),
  event: z.object({ changed: z.literal(true), target: changeTarget }),
});
const reviewedTask = task.omit({ id: true, nextRunAt: true, running: true });
const skillManagementReview = z.object({
  kind: z.literal("skill.manage"),
  action: z.enum(["enable", "disable", "restore", "delete", "import"]),
  owner: name,
  skills: z.array(skill),
  currentContent: z.string().optional(),
  restoredContent: z.string().optional(),
});
const taskChangeReview = z.object({
  kind: z.literal("task.change"),
  action: z.enum(["create", "edit", "pause", "resume", "run", "delete"]),
  targetId: id.optional(),
  before: reviewedTask.optional(),
  after: reviewedTask.optional(),
});
export type SkillManagementReview = z.infer<typeof skillManagementReview>;
export type TaskChangeReview = z.infer<typeof taskChangeReview>;
export type TaskChange = Exclude<z.infer<typeof taskAction>, { action: "list" }>;
export type SkillManagementChange = Extract<z.infer<typeof skillAction>, { action: "toggle" | "delete" | "restore" | "import" }>;

const reviewDraft = z.object({ id }).and(z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("bot.create"), after: profileResult,
    skills: z.array(newBotSkill.extend({ description: z.string() })).optional(), tasks: z.array(newBotTaskReview).optional(), created: z.literal(true).optional(),
  }),
  z.object({ kind: z.literal("bot.edit"), before: profileResult, after: profileResult }),
  z.object({ kind: z.literal("skill.create"), skill: skillId, owner: name, after: z.string() }),
  z.object({ kind: z.literal("skill.edit"), skill: skillId, owner: name, before: z.string(), after: z.string() }),
  skillManagementReview, taskChangeReview, hubBindingPreview, eventTaskReview, mcpReview,
]));
const reviewReceipt = z.object({
  id, name: z.string(), state: z.enum(["confirmed", "queued", "discarded", "replaced", "expired"]),
  created: z.literal(true).optional(),
  mcp: z.object({ action: mcpReview.shape.action, botName: z.string(), pendingReopen: z.boolean().optional() }).optional(),
  hubAction: z.enum(["bind", "unbind"]).optional(),
  eventTask: z.object({ botId, taskId: z.uuid(), source: z.enum(["webhook", "github", "paseo"]), waiting: z.boolean() }).optional(),
});
export const reviewRow = reviewReceipt.extend({
  state: z.enum(["pending", "confirmed", "queued", "discarded", "replaced", "expired", "anchor"]),
  conflict: z.boolean().optional(), anchorId: id.optional(), receipts: z.array(reviewReceipt).optional(),
});
export const REVIEW_KIND = "bot-change-review";
export const reviewRpc = defineRpc({
  name: "assistant-reviews",
  input: z.object({ botId, agentId: id }).and(z.discriminatedUnion("op", [
    z.object({ op: z.literal("list") }),
    z.object({ op: z.literal("reveal"), anchorId: id }),
    z.object({ op: z.literal("confirm"), id, selectedTasks: z.array(z.number().int().nonnegative()).max(100).optional(),
      profile: profileResult.optional() }),
    z.object({ op: z.literal("retry"), id, taskIndex: z.number().int().nonnegative() }),
    z.object({ op: z.literal("discard"), id }),
  ])),
  output: z.object({
    drafts: z.array(reviewDraft),
    replacementId: id.optional(),
    anchor: reviewRow.optional(),
    error: z.string().optional(),
    taskIndex: z.number().int().nonnegative().optional(),
  }),
});
const reviewScope = z.object({ botId, agentId: id, workspaceId: id, anchorId: id, conflictId: id.optional(), revision: z.number().int().positive(), draftIds: z.array(id) });
export const reviewChanges = defineSubscription({
  name: "assistant-review-changes", input: z.object({}),
  event: z.object({
    scopes: z.array(reviewScope),
    proposed: z.object({ agentId: id, id, replace: id.optional(), conflict: z.boolean().optional() }).optional(),
  }),
});
export type ReviewScope = z.infer<typeof reviewScope>;
export type ReviewDraft = z.infer<typeof reviewDraft>;
export type ReviewRow = z.infer<typeof reviewRow>;
export type ReviewReceipt = z.infer<typeof reviewReceipt>;
export type Bot = z.infer<typeof bot>;
export type Memory = z.infer<typeof memory>;
export type Skill = z.infer<typeof skill>;
export type Task = z.infer<typeof task>;
