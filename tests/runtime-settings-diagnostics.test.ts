import { expect, it, vi } from "vitest";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { registerDefaultInstructions } from "../server/agent-instructions";
import { registerPredictionDiagnostics } from "../server/prediction-diagnostics";

it("returns counts without instruction text or other config fields", async () => {
  let handler: any;
  registerDefaultInstructions({registerSettings: () => ({read: async () => ({status: "ready", values: {defaultPrompt: "default"}})}),
    handle: (_: unknown, fn: unknown) => {handler = fn;}, before: () => () => {}} as unknown as PluginServerContext);
  const result = await handler({}, {paseo: {config: {get: async () => ({config: {appendSystemPrompt: "host policy", agentProfiles: [{systemPrompt: "profile"}, {}], env: {SECRET: "must not return"}}})}}});
  expect(result).toEqual({defaultChars: 7, appendedChars: 11, profiles: 2, profilesWithPrompts: 1});
  expect(JSON.stringify(result)).not.toMatch(/host policy|profile"|SECRET/);
});
it.each([
  [null, "unknown"], [[], "unavailable"], [[{id: "prompt-suggestions", enabled: false, status: "disabled"}], "disabled"],
  [[{id: "prompt-suggestions", enabled: true, status: "running"}], "running"],
])("only checks versions and catalogs for prediction diagnostics", async (plugins, status) => {
  let handler: any;
  const run = vi.fn().mockResolvedValue({code: 0, timedOut: false, stdout: "1.0", stderr: ""});
  registerPredictionDiagnostics({handle: (_: unknown, fn: unknown) => {handler = fn;}} as unknown as PluginServerContext,
    {list: async () => plugins} as any, run);
  expect(await handler()).toEqual({generator: status, claudeInstalled: true});
  expect(run).toHaveBeenCalledExactlyOnceWith("claude", ["--version"], 8000);
});
