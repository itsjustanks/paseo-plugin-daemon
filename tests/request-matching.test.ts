import { afterAll, describe, it, expect, vi } from "vitest";
import { mkdtemp, mkdir, writeFile, symlink, rm } from "node:fs/promises";
import { join } from "node:path";
import { MatchingSettingsSchema, rankSkills, references, byteLength, previewMatches, type SkillMetadata } from "../shared/request-matching";
import { readMetadata, projectRoots, INDEX_LIMIT } from "../server/request-matching/metadata";
import { registerRequestMatching } from "../server/request-matching";
import { applyMatches } from "../client/request-matching/composer";
import type { PluginServerContext } from "@getpaseo/plugin/server";

afterAll(async () => { await rm(".matching-test", { recursive: true, force: true }); });
const settings = MatchingSettingsSchema.parse({ enabled: true });
const skill = (name: string, description = "Deploy applications to Vercel"): SkillMetadata => ({ name, description, path: `/skills/${name}/SKILL.md`, scope: "user" });
// Test artifacts remain inside this task's checkout.
async function fixture() { await mkdir(".matching-test", { recursive: true }); return mkdtemp(join(process.cwd(), ".matching-test", "case-")); }

describe("deterministic metadata ranking", () => {
  it("gates off, acknowledgements, generic prompts and irrelevant requests", () => {
    for (const prompt of ["yes", "okay continue", "please help me", "fix code", "tell a joke"]) expect(rankSkills(prompt, [skill("vercel")], settings)).toEqual([]);
    expect(rankSkills("deploy vercel", [skill("vercel")], { ...settings, enabled: false })).toEqual([]);
  });
  it("ranks meaningful names and metadata with stable ties, without reading bodies", () => {
    const skills = [skill("email", "Draft email campaigns"), skill("vercel"), skill("hosting", "Deploy applications to Vercel")];
    const result = rankSkills("Deploy my Vercel applications", skills, settings);
    expect(result[0].name).toBe("vercel");
    expect(result.map(s => s.name)).not.toContain("email");
    expect(rankSkills("Deploy my Vercel applications", [...skills].reverse(), settings)).toEqual(result);
    expect(result[0].terms).toContain("vercel");
  });
  it("counts UTF-8 on mobile including surrogate pairs and lone surrogates", () => {
    for (const text of ["", "abc", "é", "漢", "😀", "\ud800", "✨ hello 🌏"]) expect(byteLength(text)).toBe(Buffer.byteLength(text, "utf8"));
  });
  it("caps count and UTF-8 bytes including the reference wrapper", () => {
    const skills = Array.from({ length: 50 }, (_, i) => skill(`vercel-${i}`, "Deploy Vercel"));
    const bounded = { ...settings, maxMatches: 8, maxBytes: 256 };
    const result = rankSkills("vercel deploy", skills, bounded);
    expect(result.length).toBeGreaterThan(0); expect(result.length).toBeLessThanOrEqual(8);
    expect(byteLength(references(result))).toBeLessThanOrEqual(256);
    expect(rankSkills("vercel", [skill("vercel", "x")].map(s => ({ ...s, path: "界".repeat(1000) })), bounded)).toEqual([]);
  });
  it("handles thousands of records deterministically and deduplicates paths", () => {
    const skills = Array.from({ length: INDEX_LIMIT }, (_, i) => skill(`item-${i}`, i === 7 ? "Investigate database deadlocks" : "General utility"));
    const result = rankSkills("Investigate database deadlocks", [...skills, skills[7]], settings);
    expect(result.map(s => s.name)).toEqual(["item-7"]);
    expect(rankSkills("general utility", skills, settings)).toEqual([]);
  });
});

describe("scoped header metadata", () => {
  it("reads headers only, excludes disabled/manual-only/invalid entries, deduplicates symlink targets downstream", async () => {
    const root = await fixture();
    for (const [name, header] of [["good", "name: vercel\ndescription: Deploy apps"], ["disabled", "name: disabled\ndescription: Deploy apps\ndisable-model-invocation: true"], ["manual", "name: manual\ndescription: Deploy apps\nuser-invocable: false"], ["invalid", "description: Deploy apps"]]) {
      await mkdir(join(root, name)); await writeFile(join(root, name, "SKILL.md"), `---\n${header}\n---\nname: BODY-SECRET\n${"body".repeat(10000)}`);
    }
    await symlink(join(root, "good"), join(root, "linked"));
    const result = await readMetadata([{ path: root, scope: "user" }]);
    expect(result.skills.map(s => s.name)).toEqual(["vercel", "vercel"]);
    expect(new Set(result.skills.map(s => s.path)).size).toBe(1);
    expect(JSON.stringify(result)).not.toContain("BODY-SECRET");
  });
  it("stops project ancestors at .git files and excludes sibling checkouts", async () => {
    const root = await fixture(); await mkdir(join(root, "repo", "child"), { recursive: true }); await writeFile(join(root, "repo", ".git"), "gitdir: elsewhere");
    const result = await projectRoots(join(root, "repo", "child"), "codex");
    expect(result).toHaveLength(4);
    expect(result.every(r => r.path.startsWith(join(root, "repo")))).toBe(true);
  });
});

describe("scoped composer consent", () => {
  it("preserves the prompt and appends only after consent with fresh scope", () => {
    const setPrompt = vi.fn(); const draft = { context: "agent", prompt: "Deploy vercel", setPrompt };
    const access = vi.fn(() => [draft]);
    expect(applyMatches(access, "chat", draft.prompt, draft.prompt, [skill("vercel")], settings)).toBe(true);
    expect(setPrompt).toHaveBeenCalledWith(draft.prompt + references([skill("vercel")]));
    expect(access.mock.calls).toEqual([[{ agentId: "chat" }], [{ focused: true }]]);
  });
  it("fails closed for missing APIs, focus changes, edits, settings and byte/count limits", () => {
    const write = vi.fn(); const draft = { context: "agent", prompt: "new text", setPrompt: write };
    expect(applyMatches(undefined, "chat", "new text", "new text", [skill("vercel")], settings)).toBe(false);
    expect(applyMatches(s => "agentId" in s ? [draft] : [{ ...draft }], "chat", "new text", "new text", [skill("vercel")], settings)).toBe(false);
    for (const [baseline, prompt, config] of [["old", "old", settings], ["new text", "replacement", settings], ["new text", "new text", { ...settings, enabled: false }], ["new text", "new text", { ...settings, maxBytes: 1 }]] as const) {
      expect(applyMatches(() => [draft], "chat", baseline, prompt, [skill("vercel")], config)).toBe(false);
    }
    expect(write).not.toHaveBeenCalled();
  });
  it("allows slash arguments to seed only an empty composer", () => {
    const draft = { context: "agent", prompt: "", setPrompt: vi.fn() };
    expect(applyMatches(() => [draft], "chat", "", "deploy vercel", [skill("vercel")], settings)).toBe(true);
    expect(draft.setPrompt).toHaveBeenCalledWith("deploy vercel" + references([skill("vercel")]));
  });
});

function serverFixture() {
  const metadata = vi.fn(async () => ({ skills: [] as SkillMetadata[], truncated: false }));
  const handlers = new Map<string, Function>();
  const state = { status: "ready", values: { ...settings } };
  const hook = vi.fn(); const commands = vi.fn(async () => ({ error: null, commands: [] as { name: string; kind?: string }[] }));
  const agent = { cwd: process.cwd(), provider: "codex", archivedAt: null as string | null };
  const api = { agents: { ref: () => ({ refresh: async () => ({ agent }), commands }), create: vi.fn() }, config: { get: async () => ({ config: {} }), patch: vi.fn() } };
  const dispose = registerRequestMatching({ registerSettings: () => ({ read: async () => state }), handle: (contract: { name: string }, handler: Function) => handlers.set(contract.name, handler), before: hook, on: hook } as unknown as PluginServerContext, { metadata });
  return { metadata, state, commands, agent, api, hook, dispose, preview: (refresh = false) => handlers.get(previewMatches.name)!({ agentId: "chat", prompt: "deploy vercel", refresh }, { paseo: api }) };
}
describe("public RPC fallback semantics", () => {
  it("uses only installed private or confirmed native metadata, caches scans and refreshes explicitly", async () => {
    const f = serverFixture();
    f.metadata.mockResolvedValue({ skills: [skill("vercel"), { ...skill("private-vercel"), source: "tools" }, skill("not-loaded")], truncated: false });
    f.commands.mockResolvedValue({ error: null, commands: [{ name: "vercel", kind: "skill" }] });
    expect((await f.preview()).matches.map((s: SkillMetadata) => s.name).sort()).toEqual(["private-vercel", "vercel"]);
    await f.preview(); expect(f.metadata).toHaveBeenCalledTimes(1); expect(f.commands).toHaveBeenCalledTimes(2);
    await f.preview(true); expect(f.metadata).toHaveBeenCalledTimes(2);
    f.commands.mockResolvedValue({ error: null, commands: [] });
    expect((await f.preview()).matches.map((s: SkillMetadata) => s.name)).toEqual(["private-vercel"]);
    f.dispose();
  });
  it("excludes ambiguous same-name paths and reports index overflow", async () => {
    const f = serverFixture();
    f.metadata.mockResolvedValue({ skills: [skill("vercel"), { ...skill("vercel"), path: "/another/SKILL.md" }], truncated: true });
    f.commands.mockResolvedValue({ error: null, commands: [{ name: "vercel", kind: "skill" }] });
    const found = await f.preview(); expect(found.matches).toEqual([]); expect(found.truncated).toBe(true); expect(found.note).toContain("partial");
  });
  it("registers no lifecycle, paid work or catalogue and respects off/invalid/stopped settings", async () => {
    const f = serverFixture(); f.state.values.enabled = false;
    expect((await f.preview()).matches).toEqual([]); expect(f.commands).not.toHaveBeenCalled(); expect(f.hook).not.toHaveBeenCalled();
    f.state.status = "invalid"; await expect(f.preview()).rejects.toThrow("settings");
    f.dispose(); await expect(f.preview()).rejects.toThrow("stopped");
    expect(f.api.agents.create).not.toHaveBeenCalled(); expect(f.api.config.patch).not.toHaveBeenCalled();
  });
  it("reports unsupported providers and unknown or failed native skill metadata", async () => {
    const f = serverFixture(); f.agent.provider = "opencode";
    expect((await f.preview()).note).toContain("supports Claude and Codex"); expect(f.commands).not.toHaveBeenCalled();
    f.agent.provider = "codex"; f.commands.mockResolvedValue({ error: null, commands: [{ name: "vercel" }] });
    expect((await f.preview()).note).toContain("did not report typed");
    f.commands.mockResolvedValue({ error: "unsupported", commands: [] } as any);
    expect((await f.preview()).note).toContain("could not confirm");
    f.agent.archivedAt = "now"; await expect(f.preview()).rejects.toThrow("unavailable");
  });
});

describe("bounded private Tools session guidance", () => {
  it("never enumerates the library and preserves instructions, request fields and lifecycle skips", async () => {
    const fs = (await import("node:fs/promises")).default;
    const root = await fixture();
    vi.stubEnv("PASEO_HOME", root);
    try {
      const { toolsSkillsDir } = await import("../server/memories/env");
      const { registerBbSkillHints } = await import("../server/memories/bb-skills");
      await mkdir(toolsSkillsDir(), { recursive: true });
      const { readDaemon } = await import("../server/memories/daemon");
      const aliasApi = { config: { get: async () => ({ config: { providers: { "pooled-account": { extends: "codex" } } } }) } };
      await readDaemon(aliasApi as any, true);
      const read = vi.spyOn(fs, "readdir");
      let callback!: (input: any, context?: { paseo: typeof aliasApi }) => Promise<any>;
      registerBbSkillHints({ addHook: (_: string, handler: typeof callback) => { callback = handler; return () => {}; } });
      const request = { provider: "codex", purpose: "interactive", appendSystemPrompt: ["Existing provider instructions"], env: { KEEP: "value" }, tools: [{ name: "existing" }] };
      const result = await callback({ request });
      const alias = await callback({ request: { ...request, provider: "pooled-account" } }, { paseo: aliasApi });
      expect(alias.appendSystemPrompt).toEqual(result.appendSystemPrompt);
      expect(await callback({ request: { ...request, provider: "unknown-account" } }, { paseo: aliasApi })).toBeUndefined();
      expect(read).not.toHaveBeenCalled();
      expect(result.appendSystemPrompt[0]).toBe(request.appendSystemPrompt[0]);
      expect(result.appendSystemPrompt[1]).toContain("When explicitly asked");
      expect(byteLength(result.appendSystemPrompt[1])).toBeLessThan(2500);
      expect(result.env).toBe(request.env); expect(result.tools).toBe(request.tools);
      expect(request.appendSystemPrompt).toHaveLength(1);
      expect(await callback({ request: result })).toBeUndefined();
      expect(await callback({ request: { ...request, purpose: "history" } })).toBeUndefined();
      expect(await callback({ request: { ...request, provider: "other" } })).toBeUndefined();
      read.mockRestore();
    } finally { vi.unstubAllEnvs(); }
  });
});
