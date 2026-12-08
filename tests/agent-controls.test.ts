import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import type { PaseoApi } from "@getpaseo/client";
import { registerAgentControls, readAgentDiagnostics, parseCategoryAnswer } from "../server/agent-controls";
import { AGENT_CONTROLS_DEFAULTS, AgentControlsSettingsSchema, agentControlsSettings, agentControlsDiagnostics, suggestSkillCategory, contextPercent, familyCategory } from "../shared/agent-controls";

let directory: string;
beforeEach(async () => { directory = await mkdtemp(join(tmpdir(), "agent-controls-test-")); });
afterEach(async () => { await rm(directory, { recursive: true, force: true }); });
const category = { section: "Engineering", subsection: "Testing" };
function setup(values: unknown = {}, statePath = join(directory, "classifier.json")) {
  const handlers = new Map<string, (input: any, context: any) => Promise<any>>();
  const state = { status: "ready", values: AgentControlsSettingsSchema.parse(values) };
  const registerSettings = vi.fn(() => ({ read: async () => state }));
  const server = { registerSettings, handle: (contract: { name: string }, handler: any) => handlers.set(contract.name, handler) } as unknown as PluginServerContext;
  const run = vi.fn(async () => ({ status: "idle", lastMessage: JSON.stringify({ ...category, confidence: 0.95 }) }));
  const refresh = vi.fn(async () => ({ agent: { status: "idle", lastUsage: { contextWindowUsedTokens: 80, contextWindowMaxTokens: 100 } } }));
  const create = vi.fn(async (_options: unknown) => ({ id: "classifier", run }));
  const patch = vi.fn();
  const api = {
    config: { get: async () => ({ config: { git: { maxProcessesPerSecond: 5, maxProcessConcurrency: 2 } } }), patch },
    agents: { list: async () => ({ entries: [{ agent: { status: "running" } }, { agent: { status: "idle" } }], pageInfo: { hasMore: false } }), ref: () => ({ refresh }), create },
    workspaces: { list: async () => ({ entries: [{ id: "workspace", workspaceDirectory: directory }] }) },
    providers: { listModels: vi.fn(async () => ({ models: [{ id: "chosen", label: "Chosen", isDefault: true }], error: null })) },
  } as unknown as PaseoApi;
  const dispose = registerAgentControls(server, { statePath });
  return { api, state, run, refresh, create, patch, handlers, dispose, registerSettings,
    suggest: (input: unknown) => handlers.get(suggestSkillCategory.name)!(input, { paseo: api }) };
}

describe("native agent controls", () => {
  it("defaults on empty persisted settings and preserves choices after registration/restart", async () => {
    expect(agentControlsSettings).toMatchObject({ scope: "host", version: 1 });
    expect(AGENT_CONTROLS_DEFAULTS).toEqual({ contextWarningPercent: 80, classifierProvider: "", classifierModel: "", categories: {} });
    const saved = { contextWarningPercent: 91, classifierProvider: "custom", classifierModel: "chosen", categories: { skill: category } };
    const first = setup(saved); first.dispose();
    const second = setup(JSON.parse(JSON.stringify(first.state.values)));
    expect(second.state.values).toEqual(saved);
    const diagnostics = await second.handlers.get(agentControlsDiagnostics.name)!({}, { paseo: second.api });
    expect(diagnostics).toMatchObject({ running: 1, runningCountComplete: true });
    expect(second.create).not.toHaveBeenCalled(); expect(second.patch).not.toHaveBeenCalled();
    expect(second.registerSettings).toHaveBeenCalledExactlyOnceWith(agentControlsSettings);
  });
  it("fails closed on invalid settings and refuses work after cleanup", async () => {
    const f = setup();
    f.state.status = "invalid";
    expect(await f.handlers.get(agentControlsDiagnostics.name)!({}, { paseo: f.api })).toMatchObject({ settingsReady: false });
    await expect(f.suggest({ skill: "new", useModel: true })).rejects.toThrow("Repair or reload");
    f.dispose();
    await expect(f.suggest({ skill: "new" })).rejects.toThrow("stopped");
    expect(f.create).not.toHaveBeenCalled();
  });
  it("rejects invalid settings instead of guessing a model or threshold", () => {
    for (const value of [0, 100, NaN, 80.5]) expect(AgentControlsSettingsSchema.safeParse({ contextWarningPercent: value }).success).toBe(false);
    expect(AgentControlsSettingsSchema.safeParse({ categories: { x: { section: "", subsection: "x" } } }).success).toBe(false);
  });
  it("handles unavailable, invalid and overfull context counts without inventing a limit", () => {
    expect(contextPercent(200, 100)).toBe(200);
    for (const pair of [[undefined, 100], [1, 0], [-1, 5], [Infinity, 100], [10, NaN]]) expect(contextPercent(...pair)).toBeNull();
  });
  it("preserves existing placements and only suggests unambiguous families", () => {
    expect(familyCategory("test-api", { "test-api": category, "test-ui": { section: "Other", subsection: "Other" } })).toEqual({ ...category, source: "existing" });
    expect(familyCategory("test-new", { "test-ui": category })).toEqual({ ...category, source: "family" });
    expect(familyCategory("test-new", { "test-ui": category, "test-other": { section: "Other", subsection: "Other" } })).toBeNull();
    expect(familyCategory("test", { "test-ui": category })).toBeNull();
  });
  it("returns live diagnostics and threshold warning without sending or changing config", async () => {
    const f = setup();
    expect(await readAgentDiagnostics(f.api, f.state.values, "chat")).toMatchObject({ running: 1, runningCountComplete: true, gitThrottle: { maxProcessConcurrency: 2 }, context: { percent: 80, warning: true, status: "idle" } });
    expect(f.create).not.toHaveBeenCalled(); expect(f.run).not.toHaveBeenCalled(); expect(f.patch).not.toHaveBeenCalled();
    expect((await readAgentDiagnostics(f.api, null, "chat")).context?.warning).toBe(false);
  });
  it("reports partial listings and unavailable SDK operations truthfully", async () => {
    const f = setup();
    f.api.agents.list = vi.fn(async () => ({ entries: [], pageInfo: { hasMore: true } })) as any;
    f.api.config.get = vi.fn(async () => { throw Error("offline"); });
    f.refresh.mockRejectedValueOnce(Error("unavailable"));
    expect(await readAgentDiagnostics(f.api, f.state.values, "chat")).toMatchObject({ running: 0, runningCountComplete: false, gitThrottle: null, context: null, errors: expect.any(Array) });
  });
  it("does not start paid work for free classification or an existing category", async () => {
    const f = setup({ categories: { "test-ui": category } });
    expect(await f.suggest({ skill: "test-new" })).toMatchObject({ source: "family", category });
    expect(await f.suggest({ skill: "unknown" })).toMatchObject({ source: "review" });
    expect(await f.suggest({ skill: "test-ui", useModel: true })).toMatchObject({ source: "existing" });
    expect(f.create).not.toHaveBeenCalled();
  });
  it("rejects absent configuration and a stale model before creating an agent", async () => {
    const f = setup();
    await expect(f.suggest({ skill: "new", useModel: true })).rejects.toThrow("Choose a workspace");
    f.state.values.classifierProvider = "provider"; f.state.values.classifierModel = "missing";
    await expect(f.suggest({ skill: "new", useModel: true, workspaceId: "workspace" })).rejects.toThrow("no longer available");
    expect(f.create).not.toHaveBeenCalled();
  });
  it("uses only the selected classifier model and leaves categories and existing agents untouched", async () => {
    const f = setup({ classifierProvider: "provider", classifierModel: "chosen" });
    const result = await f.suggest({ skill: "new", useModel: true, description: "Test", workspaceId: "workspace" });
    expect(result).toMatchObject({ source: "model", category, agentId: "classifier" });
    expect(f.create.mock.calls[0][0]).toMatchObject({ cwd: directory, config: { provider: "provider/chosen", toolPolicy: { preapproved: [] } } });
    expect(f.state.values.categories).toEqual({}); expect(f.patch).not.toHaveBeenCalled();
    expect(JSON.parse(await readFile(join(directory, "classifier.json"), "utf8"))).toEqual({ agentId: null });
  });
  it("resolves the catalog default when the stored model is blank", async () => {
    const f = setup({ classifierProvider: "provider" });
    await f.suggest({ skill: "new", useModel: true, workspaceId: "workspace" });
    expect(f.create.mock.calls[0][0]).toMatchObject({ config: { provider: "provider/chosen" } });
  });
  it("requires explicit model selection when the provider reports no default", async () => {
    const f = setup({ classifierProvider: "provider" });
    f.api.providers.listModels = vi.fn(async () => ({ models: [{ id: "arbitrary", label: "Arbitrary" }], error: null })) as any;
    await expect(f.suggest({ skill: "new", useModel: true, workspaceId: "workspace" })).rejects.toThrow("did not report a default");
    expect(f.create).not.toHaveBeenCalled();
  });
  it("retains timed-out classifiers across restart and refuses duplicate live work", async () => {
    const f = setup({ classifierProvider: "provider" });
    f.run.mockResolvedValueOnce({ status: "timeout", lastMessage: "" });
    expect(await f.suggest({ skill: "new", useModel: true, workspaceId: "workspace" })).toMatchObject({ source: "review", agentId: "classifier" });
    const restarted = setup(f.state.values);
    restarted.refresh.mockResolvedValueOnce({ agent: { status: "running", lastUsage: { contextWindowUsedTokens: 0, contextWindowMaxTokens: 100 } } });
    await expect(restarted.suggest({ skill: "new", useModel: true, workspaceId: "workspace" })).rejects.toThrow("has not finished");
    expect(restarted.create).not.toHaveBeenCalled();
  });

  it("refuses malformed persisted classifier state without running a model", async () => {
    await writeFile(join(directory, "classifier.json"), "broken");
    const f = setup({ classifierProvider: "provider" });
    await expect(f.suggest({ skill: "new", useModel: true, workspaceId: "workspace" })).rejects.toThrow("cannot be read");
    expect(f.create).not.toHaveBeenCalled();
  });
  it("serializes model requests and does not silently retry malformed output", async () => {
    const f = setup({ classifierProvider: "provider" });
    let resolve!: (value: { status: string; lastMessage: string }) => void;
    f.run.mockImplementationOnce(() => new Promise(done => { resolve = done; }));
    const first = f.suggest({ skill: "new", useModel: true, workspaceId: "workspace" });
    await vi.waitFor(() => expect(f.run).toHaveBeenCalledOnce());
    await expect(f.suggest({ skill: "second", useModel: true, workspaceId: "workspace" })).rejects.toThrow("already running");
    resolve({ status: "idle", lastMessage: "not json" });
    expect(await first).toMatchObject({ source: "review", category: null, agentId: "classifier" });
    expect(f.create).toHaveBeenCalledOnce();
  });
  it("never accepts malformed or low-confidence model output", () => {
    expect(parseCategoryAnswer('```json\n' + JSON.stringify({ ...category, confidence: 0.8 }) + '\n```')).toEqual(category);
    expect(parseCategoryAnswer(JSON.stringify({ ...category, confidence: 0.7 }))).toBeNull();
    expect(() => parseCategoryAnswer('prose {"section":"x"}')).toThrow();
    expect(() => parseCategoryAnswer(JSON.stringify({ ...category, confidence: 2 }))).toThrow();
  });
});
