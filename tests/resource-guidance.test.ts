import { expect, it, vi } from "vitest";
import type { PluginBeforeRequests, PluginHookContext, PluginServerContext } from "@getpaseo/plugin/server";
import { registerResourceGuidance, RESOURCE_GUIDANCE } from "../server/resource-guidance";

type Request = PluginBeforeRequests["agent.create"];
function fixture(enabled = true) {
  let transform!: (input: { request: Request }, context: PluginHookContext) => Promise<Request>;
  const remove = vi.fn();
  const before = vi.fn((name, handler) => { expect(name).toBe("agent.create"); transform = handler; return remove; });
  const cleanup = registerResourceGuidance({ before, registerSettings: () => ({ read: async () => ({status: "ready", values: {enabled}}) }) } as unknown as PluginServerContext);
  const controller = new AbortController();
  // A startup prompt must never probe the daemon or launch anything.
  const context = { signal: controller.signal, get paseo(): never { throw Error("Unexpected daemon access"); } } satisfies PluginHookContext;
  return { apply: (request: Request) => transform({ request }, context), cleanup, remove, controller };
}

it.each(["claude", "codex", "custom-provider"])("adds resource guidance without changing %s configuration or permissions", async (provider) => {
  const { apply, cleanup, remove } = fixture();
  const request: Request = { config: { provider, cwd: "/workspace", systemPrompt: "Existing project instructions", model: "existing-model", mcpServers: {} }, env: { KEEP: "unchanged" } };
  const before = structuredClone(request);
  const result = await apply(request);
  expect(result.config.systemPrompt).toBe(`Existing project instructions\n\n${RESOURCE_GUIDANCE}`);
  expect({ ...result.config, systemPrompt: before.config.systemPrompt }).toEqual(before.config);
  expect(result.env).toBe(request.env); expect(request).toEqual(before);
  expect(await apply(result)).toBe(result);
  cleanup(); expect(remove).toHaveBeenCalledOnce();
});

it("handles an absent prompt without a marker alone suppressing the instructions", async () => {
  const { apply } = fixture();
  expect((await apply({ config: { provider: "codex", cwd: "/workspace" } })).config.systemPrompt).toBe(RESOURCE_GUIDANCE);
  const request = { config: { provider: "codex", cwd: "/workspace", systemPrompt: "Discuss <hosts-resource-guidance>" } };
  expect((await apply(request)).config.systemPrompt).toBe(`${request.config.systemPrompt}\n\n${RESOURCE_GUIDANCE}`);
});

it("leaves internal helpers and cancelled creation untouched", async () => {
  const { apply, controller } = fixture();
  const internal = { config: { provider: "codex", cwd: "/workspace", internal: true } };
  expect(await apply(internal)).toBe(internal);
  controller.abort();
  const cancelled = { config: { provider: "claude", cwd: "/workspace" } };
  expect(await apply(cancelled)).toBe(cancelled);
});

it("keeps browser selection with Paseo and the user", () => {
  expect(RESOURCE_GUIDANCE).not.toMatch(/Tools Browser|hosts-browser|hosts_browser/iu);
});

it("preserves inherited host guidance verbatim when disabled", async () => {
  const {apply}=fixture(false);
  const request={config:{cwd:"/workspace",provider:"codex",systemPrompt:"Owner workflow and model choices"}};
  expect(await apply(request)).toBe(request);
});

it("ships with resource guidance disabled", async () => {
  const { resourceGuidanceSettings } = await import("../shared/resource-guidance");
  expect(resourceGuidanceSettings.schema.parse({})).toEqual({enabled:false});
});
