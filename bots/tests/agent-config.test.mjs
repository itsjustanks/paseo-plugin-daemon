import assert from "node:assert/strict";
import { test } from "node:test";
import { preferredAgentConfig, selectAgentConfig } from "../server/agent-config.ts";

test("uses the first usable provider and its default model from Paseo when no preference is given", async () => {
  const calls = [];
  const providers = {
    listAvailable: async () => ({
      providers: [
        { provider: "offline", available: false },
        { provider: "empty", available: true },
        { provider: "custom", available: true },
      ],
    }),
    listModels: async (provider, options) => {
      calls.push([provider, options.cwd]);
      return provider === "empty"
        ? { models: [{ id: "hidden", isSelectable: false }] }
        : { models: [{ id: "fallback" }, { id: "vendor/default", isDefault: true }] };
    },
  };
  assert.deepEqual(await selectAgentConfig(providers, "/workspace"), { provider: "custom/vendor/default" });
  assert.deepEqual(calls, [["empty", "/workspace"], ["custom", "/workspace"]]);
});

test("preserves preferred provider/model/thinking/mode and degrades gracefully when partially unavailable", async () => {
  const providers = {
    listAvailable: async () => ({
      providers: [
        { provider: "codex", available: true },
        { provider: "antigravity", available: true },
      ],
    }),
    listModels: async (provider) => provider === "codex"
      ? { models: [{ id: "lite/gpt-6.2-sol", isDefault: true }] }
      : { models: [{ id: "gemini-4-hydrogen", isDefault: false, thinkingOptions: [{ id: "high" }] }] },
    listModes: async () => ({ modes: [{ id: "default" }, { id: "full-access" }] }),
  };

  assert.deepEqual(
    await selectAgentConfig(providers, "/workspace", {
      provider: "antigravity",
      model: "gemini-4-hydrogen",
      thinkingOptionId: "high",
      modeId: "full-access",
    }),
    {
      provider: "antigravity/gemini-4-hydrogen",
      thinkingOptionId: "high",
      modeId: "full-access",
    },
  );

  // Invalid thinking/mode are dropped while keeping the preferred provider/model.
  assert.deepEqual(
    await selectAgentConfig(providers, "/workspace", {
      provider: "antigravity",
      model: "gemini-4-hydrogen",
      thinkingOptionId: "removed",
      modeId: "removed",
    }),
    { provider: "antigravity/gemini-4-hydrogen" },
  );

  // Unavailable preferred provider falls back to default catalog selection.
  assert.deepEqual(
    await selectAgentConfig(providers, "/workspace", {
      provider: "missing",
      model: "some-model",
      thinkingOptionId: "high",
      modeId: "full-access",
    }),
    { provider: "codex/lite/gpt-6.2-sol" },
  );
});

test("extracts preferred provider/model/thinking/mode from a previous agent snapshot", () => {
  assert.equal(preferredAgentConfig(null), null);
  assert.deepEqual(
    preferredAgentConfig({
      provider: "antigravity",
      model: "gemini-4-hydrogen",
      thinkingOptionId: "medium",
      effectiveThinkingOptionId: "high",
      currentModeId: "full-access",
      runtimeInfo: { provider: "antigravity", model: "gemini-4-hydrogen", thinkingOptionId: "low", modeId: "default" },
    }),
    {
      provider: "antigravity",
      model: "gemini-4-hydrogen",
      thinkingOptionId: "high",
      modeId: "full-access",
    },
  );
});

test("saved Bot config validates explicit settings and schedule defaults exclude permissions and provider options", async () => {
  const { resolveBotConfig } = await import("../server/agent-config.ts");
  const { scheduleAgentDefaults } = await import("../shared/bots.ts");
  const providers = {
    listAvailable: async () => ({ providers: [{ provider: "codex", available: true }] }),
    listModels: async () => ({ models: [{ id: "default", isDefault: true }, { id: "chosen", thinkingOptions: [{ id: "high" }] }] }),
    listModes: async () => ({ modes: [{ id: "auto" }] }),
    listControls: async () => ({ controls: [{ type: "toggle", key: "fast" }] }),
  };
  const saved = { provider: "codex", model: "chosen", thinkingOptionId: "high", modeId: "auto", options: { fast: false } };
  assert.deepEqual(await resolveBotConfig(providers, "/workspace", saved), {
    provider: "codex/chosen", thinkingOptionId: "high", modeId: "auto", options: { fast: false },
  });
  assert.deepEqual(scheduleAgentDefaults(saved), { provider: "codex", model: "chosen", thinkingOptionId: "high" });
  await assert.rejects(resolveBotConfig(providers, "/workspace", { ...saved, model: "removed" }), /BOT_MODEL_UNAVAILABLE/);
  await assert.rejects(resolveBotConfig(providers, "/workspace", { ...saved, provider: "removed" }), /BOT_PROVIDER_UNAVAILABLE/);
  await assert.rejects(resolveBotConfig(providers, "/workspace", { ...saved, thinkingOptionId: "removed" }), /BOT_THINKING_UNAVAILABLE/);
});

test("provider-only drafts query provider controls with the host's default model", async () => {
  const { listAgentOptions } = await import("../server/agent-config.ts");
  const providers = {
    listModels: async () => ({ models: [{ id: "first" }, { id: "preferred", isDefault: true }] }),
    listModes: async () => ({ modes: [] }),
    listControls: async ({ provider }) => {
      assert.equal(provider, "codex/preferred");
      return { controls: [{ type: "toggle", key: "fast" }], options: { fast: true, privateSetting: "internal" } };
    },
  };
  const options = await listAgentOptions(providers, "/workspace", { provider: "codex" });
  assert.deepEqual(options.options, { fast: true });
});
