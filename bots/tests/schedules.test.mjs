import { strict as assert } from "node:assert";
import { test } from "node:test";

test("edits the same native heartbeat and rejects tasks from another assistant", async () => {
  const { editTask } = await import("../server/schedules.ts");
  const records = [
    { id: "own", target: { type: "agent", agentId: "a" }, name: "Week", prompt: "Old",
      cadence: { type: "cron", expression: "0 9 * * 1" }, status: "active", nextRunAt: null },
    { id: "other", target: { type: "agent", agentId: "b" }, name: "Private", prompt: "Other",
      cadence: { type: "cron", expression: "0 9 * * 1" }, status: "active", nextRunAt: null },
  ];
  const daemon = {
    scheduleList: async () => ({ schedules: records }),
    scheduleInspect: async ({ id }) => ({ schedule: records.find((record) => record.id === id) }),
    scheduleUpdate: async ({ id, ...changes }) => {
      const record = records.find((item) => item.id === id);
      return { schedule: Object.assign(record, changes) };
    },
  };
  const input = { action: "save", id: "own", name: "周报", prompt: "Summarize", cron: "30 9 * * 1", timezone: "Asia/Shanghai" };
  assert.equal((await editTask(daemon, { agentIds: ["a"] }, input))[0].id, "own");
  assert.equal(records[0].prompt, "Summarize");
  await assert.rejects(editTask(daemon, { agentIds: ["a"] }, { ...input, id: "other" }), /TASK_NOT_FOUND/);
  assert.equal(records[1].prompt, "Other");
});

test("reports failure when the daemon accepted a run request but the heartbeat failed", async () => {
  const { editTask } = await import("../server/schedules.ts");
  const schedule = { id: "id", target: { type: "agent", agentId: "a" }, runs: [] };
  const daemon = {
    scheduleInspect: async () => ({ schedule }),
    scheduleRunOnce: async () => ({ schedule: { ...schedule, runs: [{ status: "failed", error: "Agent busy" }] }, error: null }),
  };
  await assert.rejects(editTask(daemon, { agentIds: ["a"] }, { action: "run", id: "id" }), /TASK_OPERATION_FAILED/);
});

test("confirms a new native run without waiting for its completion RPC", async () => {
  const { editTask } = await import("../server/schedules.ts");
  const existing = { id: "older", status: "succeeded" };
  const current = { id: "new", status: "running", scheduledFor: "2026-12-04T01:00:00Z", startedAt: "2026-12-04T01:00:00Z" };
  const schedule = { id: "weekly", target: { type: "agent", agentId: "a" }, name: "Weekly",
    cadence: { type: "cron", expression: "0 9 * * 1" }, status: "active", nextRunAt: null };
  const { promise: reply, reject } = Promise.withResolvers();
  let started = false;
  const daemon = {
    scheduleInspect: async () => ({ schedule: { ...schedule, runs: started ? [existing, current] : [existing] } }),
    scheduleRunOnce: () => { started = true; return reply; },
    scheduleList: async () => ({ schedules: [schedule] }),
    scheduleLogs: async () => ({ runs: [existing, current], error: null }),
  };
  const run = editTask(daemon, { agentIds: ["a"] }, { action: "run", id: "weekly" });
  const tasks = await Promise.race([run, new Promise((resolve) => setImmediate(resolve, null))]);
  assert.equal(tasks?.[0]?.id, "weekly");
  assert.equal(tasks[0].running, true);

  reject(new Error("No response to schedule/run-once after 60000ms"));
  await new Promise((resolve) => setImmediate(resolve));
});

test("blocks repeat clicks before a start is confirmed and while the last run is active", async () => {
  const { editTask } = await import("../server/schedules.ts");
  const schedule = { id: "weekly", target: { type: "agent", agentId: "a" }, name: "Weekly",
    cadence: { type: "cron", expression: "0 9 * * 1" }, status: "active", nextRunAt: null };
  const { promise: submitted, resolve: markSubmitted } = Promise.withResolvers();
  const { promise: completion } = Promise.withResolvers();
  let runs = [];
  const daemon = {
    scheduleInspect: async () => ({ schedule: { ...schedule, runs } }),
    scheduleRunOnce: () => { markSubmitted(); return completion; },
    scheduleList: async () => ({ schedules: [schedule] }),
  };
  const start = () => editTask(daemon, { agentIds: ["a"] }, { action: "run", id: "weekly" });
  const initial = start();
  await submitted;
  const duplicate = Promise.race([
    start().then(() => "accepted", (error) => error.message),
    new Promise((resolve) => setImmediate(resolve, "still waiting")),
  ]);
  assert.equal(await duplicate, "ASSISTANT_BUSY");

  runs = [{ id: "new", status: "running", scheduledFor: "2026-12-04T01:00:00Z", startedAt: "2026-12-04T01:00:00Z" }];
  await initial;
  await assert.rejects(start(), { message: "ASSISTANT_BUSY" });

  runs = [{ id: "new", status: "succeeded" }];
  await assert.doesNotReject(editTask({
    ...daemon, scheduleRunOnce: async () => ({ schedule: { ...schedule, runs: [...runs, { id: "next", status: "succeeded" }] } }),
  }, { agentIds: ["a"] }, { action: "run", id: "weekly" }));
});

test("reports an already running schedule as busy for both daemon error formats", async () => {
  const { editTask } = await import("../server/schedules.ts");
  const schedule = { id: "weekly", target: { type: "agent", agentId: "a" }, runs: [] };
  const detail = "Schedule weekly is already running";
  for (const scheduleRunOnce of [
    async () => ({ schedule: null, error: detail }),
    async () => { throw new Error(detail + " requestType=schedule/run-once code=schedule_request_failed"); },
  ]) {
    const daemon = { scheduleInspect: async () => ({ schedule }), scheduleRunOnce };
    await assert.rejects(editTask(daemon, { agentIds: ["a"] }, { action: "run", id: "weekly" }),
      { message: "ASSISTANT_BUSY" });
  }
});

test("lists owned schedules from one summary request", async () => {
  const { editTask } = await import("../server/schedules.ts");
  const schedule = { id: "own", target: { type: "agent", agentId: "a" }, name: "Weekly", prompt: "Summarize",
    cadence: { type: "cron", expression: "0 9 * * 1", timezone: "UTC" }, status: "active", nextRunAt: null };
  const daemon = {
    scheduleList: async () => ({ schedules: [schedule, { ...schedule, id: "other", target: { type: "agent", agentId: "b" } }] }),
    scheduleInspect: async () => assert.fail("list must not fetch individual schedule details"),
  };
  assert.deepEqual(await editTask(daemon, { agentIds: ["a"] }, { action: "list" }), [{
    id: "own", name: "Weekly", prompt: "Summarize", cron: "0 9 * * 1", timezone: "UTC", status: "active", nextRunAt: null,
  }]);
});

test("changing a schedule's permissions updates only its mode and checks the owner and provider", async () => {
  const { updateTaskPermissions } = await import("../server/schedules.ts");
  const owner = { agentIds: [], directory: "/bots", scheduleIds: ["weekly"] };
  const schedule = { id: "weekly", status: "paused", target: { type: "new-agent", config: {
    cwd: "/bots", provider: "codex", modeId: "auto",
  } } };
  const patches = [];
  const daemon = {
    scheduleInspect: async ({ id }) => ({ schedule: { ...schedule, id } }),
    listProviderModes: async () => ({ modes: [{ id: "auto" }, { id: "full-access" }] }),
    scheduleUpdate: async (patch) => { patches.push(patch); return { schedule }; },
  };
  const change = { action: "permissions", id: "weekly", provider: "codex", modeId: "full-access" };
  await assert.rejects(updateTaskPermissions(daemon, owner, { ...change, id: "another" }), /TASK_NOT_FOUND/);
  await assert.rejects(updateTaskPermissions(daemon, owner, { ...change, provider: "claude" }), /TASK_AGENT_UNAVAILABLE/);
  await assert.rejects(updateTaskPermissions(daemon, owner, { ...change, modeId: "missing" }), /TASK_MODE_REQUIRED/);
  await updateTaskPermissions(daemon, owner, change);
  assert.deepEqual(patches, [{ id: "weekly", newAgentConfig: { modeId: "full-access" } }]);
});

test("creates a native independent runner with the selected permissions", async (t) => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { editTask } = await import("../server/schedules.ts");
  const directory = await mkdtemp(join(tmpdir(), "paseo-scheduled-bot-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const schedules = [];
  const daemon = {
    listProviderModes: async () => ({ modes: [{ id: "auto" }, { id: "full-access" }] }),
    scheduleCreate: async (input) => {
      assert.equal(input.target.type, "new-agent");
      assert.equal(input.target.config.cwd, directory);
      assert.equal(input.target.config.archiveOnFinish, true);
      const schedule = { ...input, id: "new", status: "active" };
      schedules.push(schedule);
      return { schedule };
    },
    scheduleList: async () => ({ schedules }),
  };
  const input = { action: "save", prompt: "Summarize", cron: "0 9 * * 1", timezone: "UTC" };
  for (const modeId of ["auto", "full-access"]) {
    schedules.length = 0;
    const agent = { provider: "codex", model: "test", modeId };
    const owner = { agentIds: ["bot-chat"], directory, scheduleIds: [], setSchedule: async () => {} };
    assert.deepEqual((await editTask(daemon, owner, { ...input, agent }))[0].agent, agent);
    assert.equal(schedules[0].target.config.modeId, modeId);
  }
  assert.deepEqual(await editTask(daemon, { agentIds: [], directory, scheduleIds: [] }, { action: "list" }), []);
});

test("creates a task for a provider that exposes no permission modes", async (t) => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { applyTaskChange, previewTaskChange } = await import("../server/schedules.ts");
  const directory = await mkdtemp(join(tmpdir(), "paseo-scheduled-bot-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const owner = { agentIds: [], directory, scheduleIds: [], setSchedule: async () => {} };
  const agent = { provider: "pi" };
  const input = { action: "save", prompt: "Summarize", cron: "0 9 * * 1", timezone: "UTC", agent };
  const targets = [];
  const daemon = {
    listProviderModes: async () => ({ modes: [] }),
    scheduleCreate: async ({ target }) => {
      targets.push(target);
      return { schedule: { id: "pi-task" } };
    },
  };
  const { preview } = await previewTaskChange(daemon, owner, input);
  assert.deepEqual(preview.after.agent, agent);
  await applyTaskChange(daemon, owner, input);
  assert.deepEqual(targets, [{ type: "new-agent", config: { provider: "pi", cwd: directory,
    title: undefined, archiveOnFinish: true } }]);
  assert.deepEqual(owner.scheduleIds, ["pi-task"]);

  await assert.rejects(previewTaskChange(daemon, owner, { ...input, agent: { ...agent, modeId: "auto" } }),
    /TASK_MODE_REQUIRED/);
  for (const response of [{}, { modes: [], error: "Catalog unavailable" }]) {
    await assert.rejects(previewTaskChange({ ...daemon, listProviderModes: async () => response }, owner, input),
      /TASK_AGENT_UNAVAILABLE/);
  }
});

test("clears the previous permission mode when switching to a provider with no modes", async () => {
  const { applyTaskChange } = await import("../server/schedules.ts");
  const directory = "/bots";
  const owner = { agentIds: [], directory, scheduleIds: ["saved"] };
  const schedule = { id: "saved", status: "active", target: { type: "new-agent", config: {
    cwd: directory, provider: "codex", modeId: "auto",
  } } };
  const configs = [];
  const daemon = {
    listProviderModes: async () => ({ modes: [] }),
    scheduleInspect: async () => ({ schedule }),
    scheduleUpdate: async ({ newAgentConfig }) => {
      configs.push(newAgentConfig);
      return { schedule };
    },
  };
  await applyTaskChange(daemon, owner, { action: "save", id: "saved", prompt: "Summarize", cron: "0 9 * * 1",
    timezone: "UTC", agent: { provider: "pi" } });
  assert.deepEqual(configs, [{ provider: "pi", model: null, modeId: null, thinkingOptionId: null }]);
});

test("requires a supported permission choice for a new task and when switching providers", async () => {
  const { applyTaskChange, previewTaskChange } = await import("../server/schedules.ts");
  const directory = "/bots";
  const owner = { agentIds: [], directory, scheduleIds: ["saved"], setSchedule: async () => {} };
  const schedule = { id: "saved", status: "active", name: null, prompt: "Old",
    cadence: { type: "cron", expression: "0 9 * * 1", timezone: "UTC" },
    target: { type: "new-agent", config: { cwd: directory, provider: "codex", modeId: "auto" } } };
  const daemon = {
    listProviderModes: async () => ({ modes: [{ id: "default" }, { id: "bypassPermissions" }] }),
    scheduleInspect: async () => ({ schedule }),
    scheduleCreate: async () => assert.fail("must not create a task with an implicit permission mode"),
    scheduleUpdate: async () => assert.fail("must not change provider with an implicit permission mode"),
  };
  const input = { action: "save", prompt: "Summarize", cron: "0 9 * * 1", timezone: "UTC" };
  for (const change of [
    { ...input, agent: { provider: "claude" } },
    { ...input, agent: { provider: "claude", modeId: "auto" } },
    { ...input, id: "saved", agent: { provider: "claude" } },
  ]) {
    await assert.rejects(previewTaskChange(daemon, owner, change), /TASK_MODE_REQUIRED/);
    await assert.rejects(applyTaskChange(daemon, owner, change), /TASK_MODE_REQUIRED/);
  }
});

test("preserves saved and unset permissions when editing, resuming, or running an existing task", async () => {
  const { applyTaskChange, previewTaskChange } = await import("../server/schedules.ts");
  const directory = "/bots";
  const owner = { agentIds: [], directory, scheduleIds: ["saved"] };
  for (const modeId of ["auto", undefined]) {
    const config = { cwd: directory, provider: "codex", modeId };
    const schedule = { id: "saved", status: "paused", name: null, prompt: "Old",
      cadence: { type: "cron", expression: "0 9 * * 1", timezone: "UTC" },
      target: { type: "new-agent", config } };
    const daemon = {
      listProviderModes: async () => ({ modes: [{ id: "auto" }, { id: "full-access" }] }),
      scheduleInspect: async () => ({ schedule }),
      scheduleUpdate: async ({ newAgentConfig }) => {
        assert.equal(newAgentConfig?.modeId, undefined, "editing other fields must not write a mode");
        return { schedule };
      },
      scheduleResume: async () => { schedule.status = "active"; return { schedule }; },
      scheduleRunOnce: async () => ({ schedule: { ...schedule, runs: [{ status: "succeeded" }] } }),
    };
    for (const change of [
      { action: "save", id: "saved", prompt: "New", cron: "0 9 * * 1", timezone: "UTC" },
      { action: "save", id: "saved", prompt: "Still new", cron: "0 9 * * 1", timezone: "UTC",
        agent: { provider: "codex", model: "test", modeId } },
      { action: "resume", id: "saved" },
      { action: "run", id: "saved" },
    ]) {
      const { preview } = await previewTaskChange(daemon, owner, change);
      assert.equal(preview.after.agent.modeId, modeId);
      await applyTaskChange(daemon, owner, change);
    }
  }
});

test("new Bot task registration binds before activation, rolls back on failure, and recovers lost responses", async (t) => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { createStore } = await import("../server/store.ts");
  const { expiredBotScheduleRegistration, prepareNewBotSchedule } = await import("../server/schedules.ts");
  const root = await mkdtemp(join(tmpdir(), "paseo-bot-task-registration-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = createStore(root);
  const bot = await store.create({ name: "New Bot" });
  const directory = join(root, "bots");
  const records = new Map();
  let creations = 0;
  let failBinding = true;
  let loseUpdate = true;
  const daemon = {
    listProviderModes: async () => ({ modes: [{ id: "auto" }] }),
    scheduleList: async () => ({ schedules: [...records.values()] }),
    async scheduleCreate(input) {
      assert.equal(input.runOnCreate, false);
      assert.notEqual(input.prompt, "Read notes");
      assert.ok(Date.parse(input.expiresAt) > Date.now());
      const schedule = { ...input, id: "schedule-" + ++creations };
      records.set(schedule.id, schedule);
      return { schedule };
    },
    async scheduleUpdate({ id, newAgentConfig, ...fields }) {
      assert.deepEqual((await store.get(bot.id)).scheduleIds, [id]);
      assert.equal(newAgentConfig.modeId, "auto");
      assert.equal(newAgentConfig.cwd, directory);
      Object.assign(records.get(id), fields);
      if (loseUpdate) {
        loseUpdate = false;
        throw new Error("Lost response");
      }
      return { schedule: records.get(id) };
    },
    async scheduleDelete({ id }) { records.delete(id); return {}; },
  };
  const register = prepareNewBotSchedule({ action: "save", name: "Weekly", prompt: "Read notes",
    cron: "0 9 * * 1", timezone: "Asia/Shanghai", agent: { provider: "codex", modeId: "auto" } });
  const owner = async () => ({
    directory, agentIds: [], scheduleIds: (await store.get(bot.id)).scheduleIds ?? [],
    async setSchedule(id, owned) {
      if (owned && failBinding) throw new Error("Cannot bind");
      await store.setSchedule(bot.id, id, owned);
    },
  });
  let connections = 0;
  const connect = async (work) => {
    connections++;
    return work(daemon);
  };
  await assert.rejects(register(connect, await owner()), /Cannot bind/);
  assert.equal(connections, 2);
  assert.equal(records.size, 0);
  assert.equal((await store.get(bot.id)).scheduleIds, undefined);
  failBinding = false;
  await register(connect, await owner());
  await register(connect, await owner());
  assert.equal(connections, 5);
  assert.equal(creations, 2);
  assert.deepEqual([...records.values()].map(({ id, prompt, cadence }) => [id, prompt, cadence]), [
    ["schedule-2", "Read notes", { type: "cron", expression: "0 9 * * 1", timezone: "Asia/Shanghai" }],
  ]);
  assert.equal(expiredBotScheduleRegistration(records.get("schedule-2"), directory), false);
  assert.deepEqual((await store.get(bot.id)).scheduleIds, ["schedule-2"]);
  assert.equal((await store.get("primary")).scheduleIds, undefined);
});

test("lists a current run separately from whether the schedule is enabled", async () => {
  const { editTask } = await import("../server/schedules.ts");
  const summary = { id: "own", target: { type: "agent", agentId: "a" }, name: "Weekly",
    cadence: { type: "cron", expression: "0 9 * * 1" }, status: "active", nextRunAt: "2026-12-07T01:00:00Z" };
  let runs = [{ status: "running" }];
  const daemon = {
    scheduleList: async () => ({ schedules: [summary] }),
    scheduleLogs: async () => ({ runs, error: null }),
  };
  const tasks = () => editTask(daemon, { agentIds: ["a"] }, { action: "list" });
  const [task] = await tasks();
  assert.equal(task.running, true);
  assert.equal(task.status, "active");
  assert.equal(task.nextRunAt, summary.nextRunAt);
  runs = [{ status: "succeeded" }];
  assert.equal((await tasks())[0].running, undefined);
  daemon.scheduleLogs = async () => { throw new Error("Could not load run history"); };
  const [withoutHistory] = await tasks();
  assert.equal(withoutHistory.running, undefined);
  assert.equal(withoutHistory.status, "active");
});
