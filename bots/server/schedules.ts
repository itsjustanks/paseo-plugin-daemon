import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import { createHostClient } from "@getpaseo/client/node";
import { execCommand } from "@getpaseo/plugin/server";
import { validateCronExpression } from "@getpaseo/protocol/schedule/cron-expression";
import type { Task, TaskAgent, TaskChange, TaskChangeReview, TaskPermissions } from "../shared/bots";

type Client = ReturnType<typeof createHostClient>;
type Schedule = NonNullable<Awaited<ReturnType<Client["scheduleInspect"]>>["schedule"]>;
type ScheduleSummary = Awaited<ReturnType<Client["scheduleList"]>>["schedules"][number];
type Daemon = Pick<Client, "scheduleList" | "scheduleInspect" | "scheduleCreate" | "scheduleUpdate" |
  "schedulePause" | "scheduleResume" | "scheduleRunOnce" | "scheduleDelete" | "listProviderModes">;

export class TaskRunFailedError extends Error {
  readonly run: Schedule["runs"][number];

  constructor(run: Schedule["runs"][number]) {
    super("TASK_OPERATION_FAILED");
    this.run = run;
  }
}

async function localEndpoint(home: string) {
  const args = ["daemon", "status", "--home", home, "--json"];
  const options = { timeout: 8_000 };
  const { stdout } = await execCommand("paseo", args, options).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT" || process.platform !== "darwin") throw error;
    return execCommand("/Applications/Paseo.app/Contents/Resources/bin/paseo", args, options);
  });
  const status = JSON.parse(stdout) as { listen?: unknown };
  if (typeof status.listen !== "string") throw new Error("SCHEDULE_HOST_UNAVAILABLE");
  let connection = status.listen;
  if (/^(0\.0\.0\.0|localhost):\d+$/.test(connection)) connection = connection.replace(/^[^:]+/, "127.0.0.1");
  if (!/^(?:127\.0\.0\.1|\[::1\]):\d+$/.test(connection) &&
      !(connection.startsWith("unix://") && connection.slice(7).startsWith(home + "/"))) {
    throw new Error("SCHEDULE_HOST_UNAVAILABLE");
  }
  return connection;
}

export function localDaemon(home: string) {
  let endpoint: Promise<string> | undefined;
  async function connect() {
    endpoint ??= localEndpoint(home);
    const address = endpoint;
    let client: Client | undefined;
    try {
      client = createHostClient(await address, {
        clientId: randomUUID(), clientType: "cli", appVersion: "0.17.5", connectTimeoutMs: 8_000,
        reconnect: { enabled: false },
        localCredential: async () => (await readFile(join(home, "local-credential"), "utf8").catch(() => "")).trim() || undefined,
      });
      await client.connect();
      return client;
    } catch (error) {
      if (endpoint === address) endpoint = undefined;
      await client?.close();
      throw error;
    }
  }
  return async function withLocalDaemon<T>(work: (client: Client) => Promise<T>) {
    const cached = endpoint !== undefined;
    const client = await connect().catch((error) => {
      if (!cached) throw error;
      return connect();
    });
    try {
      return await work(client);
    } finally {
      await client.close();
    }
  };
}

function checked<T extends { error?: string | null }>(result: T) {
  if (result.error) throw new Error("TASK_OPERATION_FAILED", { cause: result.error });
  return result;
}

export type TaskOwner = {
  agentIds: readonly string[];
  directory?: string;
  scheduleIds?: string[];
  setSchedule?(id: string, owned: boolean): Promise<unknown>;
};

function belongsTo({ id, target }: Pick<Schedule, "id" | "target">, owner: TaskOwner) {
  if (target.type === "agent") return owner.agentIds.includes(target.agentId);
  return target.config.cwd === owner.directory && owner.scheduleIds?.includes(id) === true;
}

async function ownedTask(client: Daemon, owner: TaskOwner, id: string) {
  const record = (await client.scheduleInspect({ id })).schedule;
  if (!record || !belongsTo(record, owner)) throw new Error("TASK_NOT_FOUND");
  return record;
}

async function listOwned(client: Daemon, owner: TaskOwner) {
  const { schedules } = checked(await client.scheduleList());
  return schedules.filter((schedule) => belongsTo(schedule, owner));
}

export async function updateTaskPermissions(client: Daemon, owner: TaskOwner, { id, provider, modeId }: TaskPermissions) {
  const schedule = await ownedTask(client, owner, id);
  if (schedule.status === "completed" || schedule.target.type !== "new-agent" || schedule.target.config.provider !== provider) {
    throw new Error("TASK_AGENT_UNAVAILABLE");
  }
  await plannedAgent(client, owner, { provider, modeId }, schedule);
  checked(await client.scheduleUpdate({ id, newAgentConfig: { modeId } }));
}

export async function finishedScheduleRuns(client: Daemon & Pick<Client, "scheduleLogs">, owner: TaskOwner) {
  const schedules = (await listOwned(client, owner)).filter(({ target }) => target.type === "new-agent");
  const groups = await Promise.all(schedules.map(async ({ id, name }) => {
    const { runs } = checked(await client.scheduleLogs({ id }));
    return runs.filter(({ status }) => status === "failed" || status === "succeeded")
      .map((run) => ({ ...run, scheduleId: id, name: name ?? null }));
  }));
  return groups.flat();
}

function selectAgent({ provider, model, modeId, thinkingOptionId }: TaskAgent): TaskAgent {
  return { provider, ...(model ? { model } : {}), ...(modeId ? { modeId } : {}),
    ...(thinkingOptionId ? { thinkingOptionId } : {}) };
}

function task(record: ScheduleSummary): Task {
  const cadence = record.cadence;
  return {
    id: record.id, name: record.name ?? null, prompt: record.prompt, status: record.status,
    cron: cadence.type === "cron" ? cadence.expression : "",
    timezone: cadence.type === "cron" ? cadence.timezone ?? "UTC" : "UTC",
    nextRunAt: record.nextRunAt ?? null,
    ...(cadence.type === "every" && { everyMs: cadence.everyMs }),
    ...(record.target.type === "new-agent" ? { agent: selectAgent(record.target.config) } : {}),
  };
}

type SaveTask = Extract<TaskChange, { action: "save" }>;

function validateCadence({ cron, timezone }: SaveTask) {
  if (validateCronExpression(cron)) throw new Error("TASK_CADENCE_UNSUPPORTED");
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone });
  } catch (error) {
    throw new Error("TASK_CADENCE_UNSUPPORTED", { cause: error });
  }
}

export function validateTaskMode({ modes, error }: { modes?: readonly { id: string }[]; error?: string | null }, modeId?: string) {
  if (error || !modes) throw new Error("TASK_AGENT_UNAVAILABLE");
  if (modes.length === 0 ? modeId !== undefined : !modes.some(({ id }) => id === modeId)) {
    throw new Error("TASK_MODE_REQUIRED");
  }
}

async function plannedAgent(client: Daemon, owner: TaskOwner, selected?: TaskAgent, previous?: Schedule) {
  const saved = previous?.target.type === "new-agent" ? previous.target.config : undefined;
  if (!selected) return saved && selectAgent(saved);
  if (saved && selected.provider === saved.provider && (selected.modeId === undefined || selected.modeId === saved.modeId)) {
    return selectAgent({ ...selected, modeId: saved.modeId });
  }

  const cwd = saved?.cwd ?? owner.directory;
  if (!cwd || (!saved && (!owner.scheduleIds || !owner.setSchedule))) throw new Error("TASK_AGENT_UNAVAILABLE");
  validateTaskMode(await client.listProviderModes(selected.provider, { cwd }), selected.modeId);
  return selectAgent(selected);
}

export async function previewTaskChange(client: Daemon, owner: TaskOwner, input: TaskChange) {
  const previous = input.id ? await ownedTask(client, owner, input.id) : undefined;
  const before = previous && reviewedTask(previous);
  const preview: TaskChangeReview = {
    kind: "task.change", action: input.action === "save" ? input.id ? "edit" : "create" : input.action,
    targetId: input.id, before,
  };
  if (input.action === "save") {
    validateCadence(input);
    const agent = await plannedAgent(client, owner, input.agent, previous);
    if (!previous && !agent) throw new Error("TASK_AGENT_UNAVAILABLE");
    preview.after = {
      name: input.name ?? null, prompt: input.prompt, cron: input.cron, timezone: input.timezone,
      status: before?.status ?? "active",
      ...(agent && { agent }),
    };
    if (before && isDeepStrictEqual(before, preview.after)) throw new Error("REVIEW_NO_CHANGES");
  } else if (before && input.action !== "delete") {
    preview.after = {
      ...before, status: input.action === "pause" ? "paused" : input.action === "resume" ? "active" : before.status,
    };
    if ((input.action === "pause" || input.action === "resume") && before.status === preview.after.status) {
      throw new Error("REVIEW_NO_CHANGES");
    }
  }
  const revision = previous && JSON.stringify({
    target: previous.target, cadence: previous.cadence, expiresAt: previous.expiresAt, maxRuns: previous.maxRuns,
    ...(input.action === "save" && input.agent && previous.target.type !== "new-agent" && previous.maxRuns ?
      { runs: previous.runs.length } : {}),
  });
  return { preview, revision };
}

function reviewedTask(record: Schedule) {
  const { id: _id, nextRunAt: _next, ...preview } = task(record);
  return preview;
}

async function saveTask(client: Daemon, owner: TaskOwner, input: SaveTask, previous?: Schedule) {
  const fields = { name: input.name ?? null, prompt: input.prompt,
    cadence: { type: "cron" as const, expression: input.cron, timezone: input.timezone } };
  const previousConfig = previous?.target.type === "new-agent" ? previous.target.config : undefined;
  const cwd = previousConfig?.cwd ?? owner.directory;
  const agent = await plannedAgent(client, owner, input.agent, previous);
  if (previous && (previous.target.type === "new-agent" || !input.agent)) {
    const config = input.agent && agent;
    checked(await client.scheduleUpdate({
      id: previous.id, ...fields,
      newAgentConfig: config ? { provider: config.provider, model: config.model ?? null,
        ...(config.modeId !== previousConfig?.modeId && { modeId: config.modeId ?? null }),
        thinkingOptionId: config.thinkingOptionId ?? null } : undefined,
    }));
    return;
  }
  if (previous?.status === "completed") throw new Error("TASK_OPERATION_FAILED");
  if (!agent || !cwd || !owner.scheduleIds || !owner.setSchedule) throw new Error("TASK_AGENT_UNAVAILABLE");
  await mkdir(cwd, { recursive: true, mode: 0o700 });
  const wasActive = previous?.status === "active";
  if (previous && wasActive) checked(await client.schedulePause({ id: previous.id }));
  let replacement: ScheduleSummary | null | undefined;
  try {
    replacement = checked(await client.scheduleCreate({
      ...fields,
      target: { type: "new-agent", config: { ...agent, cwd, title: input.name, archiveOnFinish: true } },
      ...(previous?.expiresAt ? { expiresAt: previous.expiresAt } : {}),
      ...(previous?.maxRuns ? { maxRuns: Math.max(1, previous.maxRuns - previous.runs.length) } : {}),
    })).schedule;
    if (!replacement) throw new Error("TASK_OPERATION_FAILED");
    await owner.setSchedule(replacement.id, true);
    owner.scheduleIds.push(replacement.id);
    if (previous) {
      if (!wasActive) checked(await client.schedulePause({ id: replacement.id }));
      checked(await client.scheduleDelete({ id: previous.id }));
    }
  } catch (error) {
    if (replacement) {
      await client.scheduleDelete({ id: replacement.id }).catch(() => {});
      await owner.setSchedule(replacement.id, false).catch(() => {});
    }
    if (previous && wasActive) await client.scheduleResume({ id: previous.id }).catch(() => {});
    throw error;
  }
}

const registrationPrompt = /^Paseo Bot schedule registration [0-9a-f-]{36}$/;

export function expiredBotScheduleRegistration(schedule: ScheduleSummary, directory: string) {
  return schedule.target.type === "new-agent" && schedule.target.config.cwd === directory &&
    schedule.expiresAt !== null && Date.parse(schedule.expiresAt) <= Date.now() && registrationPrompt.test(schedule.prompt);
}

// The host creates active schedules. Keep the approved prompt and cadence out
// of the schedule until its ID is registered to the new Bot.
export function prepareNewBotSchedule(input: SaveTask) {
  const registration = "Paseo Bot schedule registration " + randomUUID();
  const cadence = { type: "cron" as const, expression: input.cron, timezone: input.timezone };
  let scheduleId: string | undefined;

  function isActivated(schedule: ScheduleSummary) {
    return schedule.target.type === "new-agent" && input.agent !== undefined &&
      isDeepStrictEqual(selectAgent(schedule.target.config), selectAgent(input.agent)) &&
      schedule.expiresAt === null && schedule.prompt === input.prompt && isDeepStrictEqual(schedule.cadence, cadence);
  }

  return async (withDaemon: <T>(work: (client: Daemon) => Promise<T>) => Promise<T>, owner: TaskOwner) => {
    const { directory, setSchedule, scheduleIds } = owner;
    if (!directory || !setSchedule || !scheduleIds) throw new Error("TASK_AGENT_UNAVAILABLE");
    validateCadence(input);

    // Recover a lost create response by the unique temporary prompt.
    async function findRegistration(client: Daemon) {
      const { schedules } = checked(await client.scheduleList());
      return schedules.find(({ id, prompt, target }) => target.type === "new-agent" &&
        target.config.cwd === directory && (id === scheduleId || prompt === registration));
    }

    let submitted = false;
    let bound = false;
    try {
      await withDaemon(async (client) => {
        let existing = await findRegistration(client);
        if (existing && existing.prompt !== registration) {
          if (scheduleIds.includes(existing.id) && isActivated(existing)) return;
          throw new Error("TASK_OPERATION_FAILED");
        }
        const agent = await plannedAgent(client, owner, input.agent);
        if (!agent) throw new Error("TASK_AGENT_UNAVAILABLE");
        await mkdir(directory, { recursive: true, mode: 0o700 });
        if (existing && expiredBotScheduleRegistration(existing, directory)) {
          await setSchedule(existing.id, false);
          checked(await client.scheduleDelete({ id: existing.id }));
          existing = undefined;
        }
        if (scheduleId && !existing && scheduleIds.includes(scheduleId)) await setSchedule(scheduleId, false);
        scheduleId = existing?.id;
        submitted = true;
        if (!scheduleId) {
          const registrationMonth = (new Date().getUTCMonth() + 6) % 12 + 1;
          const { schedule } = checked(await client.scheduleCreate({
            name: input.name, prompt: registration,
            cadence: { type: "cron", expression: "0 0 1 " + registrationMonth + " *", timezone: "UTC" },
            target: { type: "new-agent", config: { ...agent, cwd: directory, title: input.name, archiveOnFinish: true } },
            expiresAt: new Date(Date.now() + 120_000).toISOString(),
            runOnCreate: false,
          }));
          if (!schedule) throw new Error("TASK_OPERATION_FAILED");
          scheduleId = schedule.id;
        }
        await setSchedule(scheduleId, true);
        bound = true;
        checked(await client.scheduleUpdate({
          id: scheduleId, prompt: input.prompt, cadence, expiresAt: null,
          newAgentConfig: { ...agent, model: agent.model ?? null, thinkingOptionId: agent.thinkingOptionId ?? null,
            cwd: directory, archiveOnFinish: true },
        }));
      });
    } catch (error) {
      if (!submitted) throw error;
      // The request may have reached the host even if its connection closed.
      const active = await withDaemon(async (client) => {
        const current = await findRegistration(client);
        if (bound && current && isActivated(current)) return true;
        if (current?.prompt === registration) {
          scheduleId = current.id;
          await setSchedule(scheduleId, false);
          checked(await client.scheduleDelete({ id: scheduleId }));
        } else if (!current && scheduleId) {
          await setSchedule(scheduleId, false);
        } else {
          return false;
        }
        scheduleId = undefined;
        return false;
      }).catch((cleanupError) => {
        console.warn("Could not clean up Bot schedule registration", scheduleId, cleanupError);
        return false;
      });
      if (!active) throw error;
    }
  };
}

async function runTask(client: Daemon, id: string) {
  try {
    const { schedule } = checked(await client.scheduleRunOnce({ id }));
    const latest = schedule?.runs.at(-1);
    if (latest?.status === "failed") throw new TaskRunFailedError(latest);
  } catch (error) {
    const alreadyRunning = /\bSchedule .+ is already running\b/i;
    if (error instanceof Error && (alreadyRunning.test(error.message) ||
        (typeof error.cause === "string" && alreadyRunning.test(error.cause)))) {
      throw new Error("ASSISTANT_BUSY", { cause: error });
    }
    throw error;
  }
}

const submittingRuns = new Set<string>();

async function startTaskRun(client: Daemon, owner: TaskOwner, id: string) {
  const before = await ownedTask(client, owner, id);
  if (submittingRuns.has(id) || before.runs.some(({ status }) => status === "running")) {
    throw new Error("ASSISTANT_BUSY");
  }

  const previousRunIds = new Set(before.runs.map((run) => run.id));
  const confirmation = new AbortController();
  const { signal } = confirmation;
  async function confirmStart() {
    while (!signal.aborted) {
      const { schedule } = checked(await client.scheduleInspect({ id }));
      // Ignore the current cadence slot when looking for the manual run.
      const run = schedule?.runs.find((item) => !previousRunIds.has(item.id) && item.scheduledFor !== before.nextRunAt);
      if (run?.status === "failed") throw new TaskRunFailedError(run);
      if (run) return;
      await delay(100, undefined, { signal });
    }
  }

  submittingRuns.add(id);
  try {
    // Run-once replies at completion, but the daemon records a run as soon as it accepts it.
    await Promise.race([runTask(client, id), confirmStart(), delay(2_000, undefined, { signal }).then(() => {
      throw new Error("TASK_OPERATION_FAILED");
    })]);
  } finally {
    confirmation.abort();
    submittingRuns.delete(id);
  }
}

export async function applyTaskChange(client: Daemon, owner: TaskOwner, input: TaskChange) {
  if (input.action === "save") {
    await saveTask(client, owner, input, input.id ? await ownedTask(client, owner, input.id) : undefined);
    return;
  }
  const { action, id } = input;
  const previous = await ownedTask(client, owner, id);
  switch (action) {
    case "pause": checked(await client.schedulePause({ id })); break;
    case "resume": checked(await client.scheduleResume({ id })); break;
    case "run": await runTask(client, id); break;
    case "delete":
      checked(await client.scheduleDelete({ id }));
      if (previous.target.type === "new-agent") await owner.setSchedule?.(id, false);
      break;
  }
}

export async function editTask(client: Daemon & Partial<Pick<Client, "scheduleLogs">>, owner: TaskOwner, input: TaskChange | { action: "list" }) {
  if (input.action === "run") await startTaskRun(client, owner, input.id);
  else if (input.action !== "list") await applyTaskChange(client, owner, input);
  const schedules = await listOwned(client, owner);
  const logs = client.scheduleLogs?.bind(client);
  if (!logs) return schedules.map(task);
  return Promise.all(schedules.map(async (schedule) => {
    const history = await logs({ id: schedule.id }).catch(() => undefined);
    const running = history && !history.error && history.runs.some(({ status }) => status === "running");
    return { ...task(schedule), ...(running && { running: true as const }) };
  }));
}

export async function removeTasks(client: Daemon, owner: TaskOwner) {
  for (const schedule of await listOwned(client, owner)) checked(await client.scheduleDelete({ id: schedule.id }));
}

export async function moveTasks(client: Daemon, from: string, to: string, bind: () => Promise<void>) {
  const owner = { agentIds: [from] };
  const candidates = (await listOwned(client, owner)).filter((item) => item.status === "active" || item.status === "paused");
  const previous = (await Promise.all(candidates.map(async ({ id }) => checked(await client.scheduleInspect({ id })).schedule)))
    .filter((item): item is Schedule => Boolean(item && belongsTo(item, owner) && (item.status === "active" || item.status === "paused")));
  const replacements: { id: string; active: boolean }[] = [];
  const paused: string[] = [];
  try {
    for (const item of previous) {
      if (item.cadence.type !== "cron") throw new Error("TASK_CADENCE_UNSUPPORTED");
      if (item.status === "active") {
        checked(await client.schedulePause({ id: item.id }));
        paused.push(item.id);
      }
      const result = checked(await client.scheduleCreate({
        name: item.name, prompt: item.prompt, cadence: item.cadence, target: { type: "agent", agentId: to },
        maxRuns: item.maxRuns == null ? undefined : Math.max(1, item.maxRuns - item.runs.length),
        expiresAt: item.expiresAt ?? undefined,
      }));
      if (!result.schedule) throw new Error("TASK_OPERATION_FAILED");
      replacements.push({ id: result.schedule.id, active: item.status === "active" });
      checked(await client.schedulePause({ id: result.schedule.id }));
    }
    for (const item of replacements) if (item.active) checked(await client.scheduleResume({ id: item.id }));
    await bind();
  } catch (error) {
    await Promise.allSettled(replacements.map(({ id }) => client.scheduleDelete({ id })));
    await Promise.allSettled(paused.map((id) => client.scheduleResume({ id })));
    throw error;
  }
  for (const item of previous) await client.scheduleDelete({ id: item.id });
}
