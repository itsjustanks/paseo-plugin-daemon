import type { McpReview } from "../shared/private-mcp.ts";
import { randomUUID } from "node:crypto";
import type { HubBindingPreview, Profile, ReviewDraft, SkillManagementReview, TaskChangeReview } from "../shared/bots";
import type { EventTaskReview } from "../shared/event-tasks";
import { prepareBotCreation, type BotCreation } from "./bot-creation.ts";
import type { createBotImports } from "./bot-import.ts";
import { createSerialQueue } from "./serial-queue.ts";
import { createSkills } from "./skills.ts";
import { newProfile, type createStore } from "./store.ts";

type SkillInput = { id: string; description: string; body: string };
type ManagedReview = {
  preview: SkillManagementReview | TaskChangeReview | HubBindingPreview | EventTaskReview | McpReview;
  revision?: string;
  apply(): Promise<void>;
};
export type ReviewInput = { replace?: string } & (
  | ({ kind: "bot.create"; profile: Pick<Profile, "name"> & Partial<Profile> } & BotCreation)
  | { kind: "bot.edit"; targetId: string; profile: Partial<Profile> }
  | { kind: "skill.create" | "skill.edit"; skill: SkillInput }
  | { kind: "skill.manage" | "task.change" | "hub.binding" | "event-task.change" | "mcp.change"; target: string; prepare(): Promise<ManagedReview> }
);

type ReviewResolution = { draft: ReviewDraft; replacement?: ReviewDraft; targetId?: string; pending?: ReviewDraft; expired?: true };
type ReviewOperation = "confirm" | "discard" | "retry";

function profileOf({ name, role, portrait, color, delegationNote, agentConfig }: Profile): Profile {
  return { name, role, portrait, color,
    ...(delegationNote !== undefined && { delegationNote }), ...(agentConfig !== undefined && { agentConfig }) };
}

export function reviewName(draft: ReviewDraft) {
  if (draft.kind === "mcp.change") return (draft.after ?? draft.before)?.name ?? "";
  if ("skill" in draft) return draft.skill;
  if (draft.kind === "event-task.change") return "";
  if (draft.kind === "skill.manage") return draft.skills.map(({ id }) => id).join(", ");
  if (draft.kind === "task.change") {
    const schedule = draft.after ?? draft.before;
    return schedule?.name ?? schedule?.cron ?? draft.targetId ?? "";
  }
  return draft.kind === "hub.binding" ? draft.trigger.name : draft.after.name;
}

export function createReviews(store: ReturnType<typeof createStore>, root: string, imports?: ReturnType<typeof createBotImports>) {
  type Entry = { botId: string; agentId: string; input: ReviewInput; draft: ReviewDraft; managed?: ManagedReview;
    creation?: Awaited<ReturnType<typeof prepareBotCreation>> };
  let pending = new Map<string, Entry>();
  const discarded = new Map<string, { botId: string; agentId: string; draft: ReviewDraft }>();
  const serialize = createSerialQueue();

  function get(botId: string, agentId: string, id: string) {
    const entry = pending.get(id);
    if (!entry || entry.botId !== botId || entry.agentId !== agentId) throw new Error("REVIEW_NOT_FOUND");
    return entry;
  }

  async function prepare(botId: string, agentId: string, input: ReviewInput, managed?: ManagedReview, replace = input.replace): Promise<ReviewDraft> {
    const id = randomUUID();
    let draft: ReviewDraft;
    let creation: Entry["creation"];
    switch (input.kind) {
      case "bot.create": {
        const after = newProfile(input.profile);
        const ref = input.importRef;
        if (ref && (!imports || input.profile.role === undefined)) throw new Error("BOT_IMPORT_INVALID_PACKAGE");
        creation = await prepareBotCreation(store, input,
          ref ? () => imports!.get({ botId, agentId }, ref) : undefined,
          async () => { if (ref) await imports?.release(ref); });
        draft = { id, kind: input.kind, after, ...creation.draft };
        break;
      }
      case "bot.edit": {
        const before = profileOf(await store.get(input.targetId));
        const after = { ...before, ...input.profile };
        if (JSON.stringify(before) === JSON.stringify(after)) throw new Error("REVIEW_NO_CHANGES");
        draft = { id, kind: input.kind, before, after };
        break;
      }
      case "skill.create":
      case "skill.edit": {
        const skills = createSkills(store.workspace(botId), root);
        const { before, after } = await skills.previewWrite(input.skill, input.kind === "skill.create");
        if (before === after) throw new Error("REVIEW_NO_CHANGES");
        const owner = (await store.get(botId)).name;
        draft = input.kind === "skill.create" ? { id, kind: input.kind, skill: input.skill.id, owner, after }
          : { id, kind: input.kind, skill: input.skill.id, owner, before, after };
        break;
      }
      case "skill.manage":
      case "task.change":
      case "hub.binding":
      case "event-task.change":
      case "mcp.change":
        managed ??= await input.prepare();
        draft = { id, ...managed.preview };
        break;
    }
    const entry = { botId, agentId, input, draft, managed, creation };
    if (replace) {
      pending = new Map([...pending].map(([key, value]) => key === replace ? [id, entry] : [key, value]));
    } else {
      pending.set(id, entry);
    }
    return draft;
  }

  return {
    target: (botId: string, agentId: string, id: string) => {
      const { input } = get(botId, agentId, id);
      return input.kind === "bot.edit" ? input.targetId : undefined;
    },
    list: (botId: string, agentId: string) => Array.from(pending.values())
      .filter((entry) => entry.botId === botId && entry.agentId === agentId)
      .map(({ draft }) => draft),
    listDiscarded: (botId: string, agentId: string) => Array.from(discarded.values())
      .filter((entry) => entry.botId === botId && entry.agentId === agentId)
      .map(({ draft }) => draft),
    clearAgent: (agentId: string) => serialize(async () => {
      await imports?.clearAgent(agentId);
      for (const entries of [pending, discarded]) {
        for (const [id, entry] of entries) {
          if (entry.agentId === agentId) entries.delete(id);
        }
      }
    }),
    propose: (botId: string, agentId: string, input: ReviewInput) => serialize(async () => {
      const previous = input.replace ? get(botId, agentId, input.replace) : undefined;
      const replaced = previous?.input;
      if (previous?.draft.kind === "bot.create" && previous.draft.created) throw new Error("REVIEW_NOT_FOUND");
      if (input.kind === "bot.create" && input.importRef && [...pending].some(([id, { input: other }]) =>
        id !== input.replace && other.kind === "bot.create" && input.importRef === other.importRef)) throw new Error("REVIEW_NOT_FOUND");
      if (replaced && (replaced.kind !== input.kind ||
        ("target" in replaced && "target" in input && replaced.target !== input.target) ||
        ("targetId" in replaced && "targetId" in input && replaced.targetId !== input.targetId) ||
        ("skill" in replaced && "skill" in input && input.kind === "skill.edit" && replaced.skill.id !== input.skill.id))) {
        throw new Error("REVIEW_NOT_FOUND");
      }
      const draft = await prepare(botId, agentId, input);
      if (replaced?.kind === "bot.create" && replaced.importRef && input.kind === "bot.create" &&
        replaced.importRef !== input.importRef) await imports?.release(replaced.importRef);
      return draft;
    }),
    resolve: (botId: string, agentId: string, id: string, op: ReviewOperation, selected: number[] = [], profile?: Profile) => serialize(async (): Promise<ReviewResolution> => {
      const entry = get(botId, agentId, id);
      const first = [...pending.values()].find((review) => review.botId === botId && review.agentId === agentId);
      if (entry !== first) throw new Error("REVIEW_NOT_FOUND");
      const { input, draft, managed, creation } = entry;
      if (profile && (op !== "confirm" || draft.kind !== "bot.create" || draft.created)) throw new Error("REVIEW_NOT_FOUND");
      if (op === "retry" && !creation) throw new Error("REVIEW_NOT_FOUND");
      if (creation && draft.kind === "bot.create" && input.kind === "bot.create") {
        if (op === "discard") {
          if (input.importRef) await imports?.release(input.importRef);
        } else {
          const after = profile ? { ...draft.after, ...profile, ...(profile.memoryEnabled === undefined &&
            draft.after.memoryEnabled !== undefined && { memoryEnabled: draft.after.memoryEnabled }) } : draft.after;
          const result = await creation.apply(op, selected, after);
          entry.draft = { ...draft, after, created: true, tasks: result.tasks };
          if (result.pending) {
            return { draft: entry.draft, pending: entry.draft };
          }
        }
        pending.delete(id);
        return { draft: entry.draft };
      }
      if (selected.length) throw new Error("REVIEW_NOT_FOUND");
      if (op === "confirm") {
        if (managed && "prepare" in input) {
          let current: ManagedReview;
          try {
            current = await input.prepare();
          } catch (error) {
            if (draft.kind !== "mcp.change" || !(error instanceof Error) ||
                !["MCP_NOT_FOUND", "REVIEW_NO_CHANGES"].includes(error.message)) throw error;
            pending.delete(id);
            return { draft, expired: true };
          }
          if (current.revision !== managed.revision || JSON.stringify(current.preview) !== JSON.stringify(managed.preview)) {
            const replacement = await prepare(botId, agentId, input, current, id);
            return { draft, replacement };
          }
          await current.apply();
        }
        try {
          if (draft.kind === "bot.edit" && input.kind === "bot.edit") {
            const current = profileOf(await store.get(input.targetId));
            if (JSON.stringify(current) !== JSON.stringify(draft.before)) throw new Error("REVIEW_CONFLICT");
            await store.update(input.targetId, input.profile);
          } else if ("skill" in input && "skill" in draft) {
            await createSkills(store.workspace(botId), root)
              .commitWrite(input.skill, "bot", draft.kind === "skill.create", draft.kind === "skill.edit" ? draft.before : undefined);
          }
        } catch (error) {
          if (!(error instanceof Error) || error.message !== "REVIEW_CONFLICT") throw error;
          let replacement: ReviewDraft;
          try {
            replacement = await prepare(botId, agentId, input, undefined, id);
          } catch (refreshError) {
            if (!(refreshError instanceof Error) || refreshError.message !== "REVIEW_NO_CHANGES") throw refreshError;
            pending.delete(id);
            return { draft };
          }
          return { draft, replacement };
        }
      }
      if (op === "discard" && draft.kind !== "bot.create" && draft.kind !== "bot.edit") {
        discarded.set(id, { botId, agentId, draft });
      }
      pending.delete(id);
      return { draft, targetId: input.kind === "bot.edit" ? input.targetId : undefined };
    }),
  };
}
