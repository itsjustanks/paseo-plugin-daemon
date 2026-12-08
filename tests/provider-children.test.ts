import { describe, expect, it, vi } from "vitest";
import { registerProviderChildren } from "../server/provider-subagents";

describe("the provider session lookup", () => {
  it.each([["other", "work", null], ["host", "different", null], ["host", "work", "archived"]])(
    "rejects inaccessible parents before reading the provider", async (host, workspace, archivedAt) => {
      const handle = vi.fn();
      registerProviderChildren({ handle } as never);
      for (const [, handler] of handle.mock.calls) await expect(handler({ agentId: "agent", workspaceId: "work", hostId: "host" },
        { paseo: { agents: { ref: () => ({ address: { serverId: host }, refresh: async () => ({ agent: { workspaceId: workspace, archivedAt } }) }) } } }))
        .rejects.toThrow("unavailable");
    });
});
