import { expect, it, vi } from "vitest";
import type { PluginBeforeRequests, PluginHookContext, PluginServerContext } from "@getpaseo/plugin/server";
import { registerDefaultInstructions } from "../server/agent-instructions";

type Request = PluginBeforeRequests["agent.create"];
function fixture(read = vi.fn().mockResolvedValue({ status: "ready", values: { defaultPrompt: "Review layout" } })) {
  let hook!: (args: { request: Request }, context: PluginHookContext) => Promise<Request>;
  registerDefaultInstructions({
    handle: vi.fn(),
    registerSettings: () => ({ read }),
    before: (_: string, callback: typeof hook) => { hook = callback; return () => {}; },
  } as unknown as PluginServerContext);
  return (config: Request["config"]) => hook({ request: { config } }, { signal: new AbortController().signal } as PluginHookContext);
}
it.each(["codex", "claude", "custom-acp"])("sets the default on new %s chats", async provider => {
  const result = await fixture()({ provider, cwd: "/repo" });
  expect(result.config).toEqual({ provider, cwd: "/repo", systemPrompt: "Review layout" });
});
it("preserves explicit profile instructions, internal helpers and deliberate empty prompts", async () => {
  const read = vi.fn(), apply = fixture(read);
  for (const extra of [{ systemPrompt: "Profile" }, { systemPrompt: "" }, { internal: true }]) {
    const config = { cwd: "/repo", provider: "codex", ...extra };
    expect((await apply(config)).config).toBe(config);
  }
  expect(read).not.toHaveBeenCalled();
});
it("allows chat creation when settings are unavailable or blank", async () => {
  const config = { cwd: "/repo", provider: "codex" };
  for (const read of [vi.fn().mockRejectedValue(Error("Offline")), vi.fn().mockResolvedValue({status:"invalid"}), vi.fn().mockResolvedValue({status:"ready", values:{defaultPrompt:" "}})]) {
    expect((await fixture(read)(config)).config).toBe(config);
  }
});
