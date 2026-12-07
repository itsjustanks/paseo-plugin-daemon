import { expect, it, vi } from "vitest";
import { machineKey, readMachine, workerKey } from "../shared/thread-machine";
import { registerThreadMachine } from "../server/cross-daemon/thread-machine.server";

const target = { serverId: "mini", name: "Mac mini", workspace: { id: "w1", name: "Project" } };
function setup() {
  const addHook = vi.fn();
  const dispatch = vi.fn(async (_route, _job, _signal, recheck) => { await recheck(); });
  registerThreadMachine({ addHook }, dispatch);
  const open = addHook.mock.calls[0][1];
  const request = { agentId: "source", purpose: "interactive", tools: [], appendSystemPrompt: ["existing"] };
  const snapshot = { metadata: {} as Record<string, unknown>, activeTurn: { turnId: "t1" }, provider: "codex", runtimeInfo: { model: "selected" } };
  const refresh = vi.fn(async () => ({ agent: snapshot }));
  const ctx = { agent: { id: "source" }, signal: new AbortController().signal, paseo: { agents: { ref: () => ({ refresh }) } } };
  const result = open({ request });
  const [machine, delegate] = result.tools;
  return { ctx, open, request, result, snapshot, refresh, dispatch, machine, delegate };
}

it("reads the saved setting on every call, including after switching chat, reopening or resetting", async () => {
  const t = setup();
  expect(t.result.appendSystemPrompt[0]).toBe("existing");
  expect(JSON.parse((await t.machine.execute({}, t.ctx)).text)).toEqual({ local: true });
  t.snapshot.metadata[machineKey] = target;
  const reopened = t.open({ request: t.request }).tools[0];
  expect(JSON.parse((await reopened.execute({}, t.ctx)).text)).toEqual(target);
  await expect(reopened.execute({}, { ...t.ctx, agent: { id: "different" } })).rejects.toThrow("different chat");
  delete t.snapshot.metadata[machineKey];
  await expect(t.delegate.execute({ task: "run the tests" }, t.ctx)).rejects.toThrow("Choose");
  expect(t.dispatch).not.toHaveBeenCalled();
});

it("binds a worker and its return address to the source turn, never to model-supplied IDs", async () => {
  const t = setup();
  t.snapshot.metadata[machineKey] = target;
  const submit = () => t.delegate.execute({ task: "run the tests", serverId: "wrong-host", origin: "different" }, t.ctx);
  await submit(); await submit();
  expect(t.dispatch.mock.calls[0][0]).toEqual(target);
  const job = t.dispatch.mock.calls[0][1];
  expect(job).toMatchObject({ task: "run the tests", workspaceId: "w1", origin: "source", provider: "codex/selected" });
  expect(t.dispatch.mock.calls[1][1].workerId).toBe(job.workerId);
  t.snapshot.activeTurn.turnId = "t2"; await submit();
  expect(t.dispatch.mock.calls[2][1].workerId).not.toBe(job.workerId);
  t.dispatch.mockImplementationOnce(async (_r, _j, _s, recheck) => { delete t.snapshot.metadata[machineKey]; await recheck(); });
  await expect(submit()).rejects.toThrow("changed");
});

it("requires an explicit valid workspace and skips background, history and worker sessions", async () => {
  const t = setup();
  for (const change of [{ metadata: { [workerKey]: "source" } }, { background: true }, { purpose: "history" }, { untrusted: true }])
    expect(t.open({ request: { ...t.request, ...change } })).toBeUndefined();
  expect(() => readMachine({ [machineKey]: "corrupt" })).toThrow();
  t.snapshot.metadata[machineKey] = { ...target, workspace: null };
  await expect(t.delegate.execute({ task: "run the tests" }, t.ctx)).rejects.toThrow("workspace");
  expect(t.dispatch).not.toHaveBeenCalled();
});

it("uses the configured model when the provider has not reported live runtime info", async () => {
  const t = setup();
  Object.assign(t.snapshot, { metadata: { [machineKey]: target }, runtimeInfo: {}, model: "chosen" });
  await t.delegate.execute({ task: "run the tests" }, t.ctx);
  expect(t.dispatch.mock.calls[0][1].provider).toBe("codex/chosen");
  Object.assign(t.snapshot, { model: null });
  await expect(t.delegate.execute({ task: "run the tests" }, t.ctx)).rejects.toThrow("model");
  expect(t.dispatch).toHaveBeenCalledOnce();
});
