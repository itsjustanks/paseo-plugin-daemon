import { validateCronExpression } from "@getpaseo/protocol/schedule/cron-expression";
import type { NewBotSkill, NewBotTask, NewBotTaskReview, Profile, TaskChange } from "../shared/bots";
import type { createBotImports } from "./bot-import.ts";
import { createSkills } from "./skills.ts";
import type { Assistant, createStore } from "./store.ts";

type SaveTask = Extract<TaskChange, { action: "save" }>;
type Package = ReturnType<ReturnType<typeof createBotImports>["get"]>;
type CreationDraft = { skills?: (NewBotSkill & { description: string })[]; tasks?: NewBotTaskReview[] };
export type BotCreation = {
  importRef?: string;
  skills?: NewBotSkill[];
  tasks?: NewBotTask[];
  validateTask?(task: SaveTask): Promise<void>;
  createTask?(bot: Assistant, task: SaveTask, index: number): Promise<void>;
};

function sourceCron(schedule: Package["routines"][number]["schedule"]) {
  const { kind, time, weekday, day } = schedule ?? {};
  const clock = /^(\d\d):(\d\d)$/.exec(time ?? "");
  if (!clock || Number(clock[1]) > 23 || Number(clock[2]) > 59) return;
  const prefix = Number(clock[2]) + " " + Number(clock[1]);
  switch (kind) {
    case "daily": return prefix + " * * *";
    case "weekdays": return prefix + " * * 1-5";
    case "weekly":
      if (weekday !== undefined && weekday >= 0 && weekday <= 6) return prefix + " * * " + weekday;
      break;
    case "monthly":
      if (day !== undefined && day >= 1 && day <= 31) return prefix + " " + day + " * *";
      break;
  }
}

function taskChange({ name, prompt, cron, timezone, agent }: NewBotTask): SaveTask {
  if (!prompt) throw new Error("TASK_PROMPT_REQUIRED");
  if (!cron || !timezone || validateCronExpression(cron)) throw new Error("TASK_CADENCE_UNSUPPORTED");
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone });
  } catch {
    throw new Error("TASK_CADENCE_UNSUPPORTED");
  }
  if (!agent) throw new Error("TASK_AGENT_UNAVAILABLE");
  return { action: "save", name, prompt, cron, timezone, agent };
}

function taskError(error: unknown) {
  return error instanceof Error && [
    "TASK_CADENCE_UNSUPPORTED", "TASK_MODE_REQUIRED", "TASK_PROMPT_REQUIRED", "TASK_AGENT_UNAVAILABLE", "SCHEDULE_HOST_UNAVAILABLE",
  ].includes(error.message) ? error.message : "TASK_OPERATION_FAILED";
}

export class BotCreationTaskError extends Error {
  readonly taskIndex: number;

  constructor(taskIndex: number, cause: unknown) {
    super(taskError(cause), { cause });
    this.taskIndex = taskIndex;
  }
}

export async function prepareBotCreation(store: ReturnType<typeof createStore>, input: BotCreation,
  readPackage: (() => Package) | undefined, release: () => Promise<void>,
) {
  const pkg = readPackage?.();
  const skills = input.skills ?? [];
  if (new Set(skills.map(({ id }) => id)).size !== skills.length) throw new Error("SKILL_EXISTS");
  const imported = pkg && skills.map(({ id, body }) => {
    const original = pkg.skills.find(({ skill }) => skill.id === id);
    if (!original) throw new Error("SKILL_NOT_FOUND");
    return { ...original, body };
  });
  const drafts = skills.map(({ id, body, description }, index) => {
    const source = imported?.[index].skill;
    if (!source && !description) throw new Error("INVALID_SKILL_SOURCE");
    return { id, body, description: source ? source.description : description! };
  });

  const requested = input.tasks ?? [];
  const overrides = new Map(requested.map((task) => [task.sourceIndex, task]));
  if (pkg ? overrides.size !== requested.length ||
    requested.some(({ sourceIndex }) => sourceIndex === undefined || !pkg.routines[sourceIndex]) :
    requested.some(({ sourceIndex }) => sourceIndex !== undefined)) throw new Error("TASK_NOT_FOUND");
  const candidates = pkg ? pkg.routines.map(({ name, instruction, active, schedule }, index) => ({
    name, prompt: instruction, cron: sourceCron(schedule), timezone: schedule?.timezone,
    ...overrides.get(index), sourceActive: active,
    sourceSchedule: [schedule?.kind, schedule?.time].filter(Boolean).join(" ") || undefined,
  })) : requested;
  const tasks: NewBotTaskReview[] = [];
  for (const [index, candidate] of candidates.entries()) {
    const task: NewBotTaskReview = { ...candidate, state: "unselected" };
    try {
      const change = taskChange(task);
      if (pkg && !overrides.get(index)?.prompt) throw new Error("TASK_PROMPT_REQUIRED");
      await input.validateTask?.(change);
    } catch (error) {
      task.error = taskError(error);
    }
    tasks.push(task);
  }
  const draft: CreationDraft = { ...(drafts.length && { skills: drafts }), ...(tasks.length && { tasks }) };
  let created: Assistant | undefined;

  return {
    draft,
    async apply(op: "confirm" | "retry", indexes: number[], profile: Profile) {
      const retry = op === "retry";
      if (retry !== Boolean(created) || (retry && indexes.length !== 1) || new Set(indexes).size !== indexes.length ||
        indexes.some((index) => tasks[index]?.state !== (retry ? "failed" : "unselected"))) throw new Error("REVIEW_NOT_FOUND");
      const selected = indexes.map((index) => {
        const task = tasks[index];
        if (retry) return { index, change: taskChange(task) };
        try {
          if (task.error) throw new Error(task.error);
          return { index, change: taskChange(task) };
        } catch (error) {
          throw new BotCreationTaskError(index, error);
        }
      });
      if (selected.length && !input.createTask) throw new Error("TASK_OPERATION_FAILED");
      if (!created) {
        const source = readPackage?.();
        for (const { index, change } of selected) {
          try {
            await input.validateTask?.(change);
          } catch (error) {
            throw new BotCreationTaskError(index, error);
          }
        }
        created = await store.create(profile, {
          signal: source?.signal,
          prepare: drafts.length ? async (workspace) => {
            const writer = createSkills(workspace);
            if (imported) await writer.copyImported(imported);
            else for (const skill of drafts) await writer.commitWrite(skill, "bot", true);
          } : undefined,
        }).catch((error) => {
          if (source?.signal.aborted) throw new Error("BOT_IMPORT_EXPIRED", { cause: error });
          if (source) throw new Error("BOT_IMPORT_SAVE_FAILED", { cause: error });
          throw error;
        });
        await release();
      }
      for (const { index, change } of selected) {
        try {
          if (retry) await input.validateTask?.(change);
          await input.createTask!(created, change, index);
          tasks[index] = { ...tasks[index], state: "created", error: undefined };
        } catch (error) {
          tasks[index] = { ...tasks[index], state: "failed", error: taskError(error) };
        }
      }
      return { tasks, pending: tasks.some(({ state }) => state === "failed") };
    },
  };
}
