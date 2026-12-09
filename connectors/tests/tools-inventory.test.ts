import { expect, it, vi } from "vitest";
import { toolListingKey } from "../../server/connectors/tools-source";
import { listConfiguredToolSources } from "../../server/connectors/tools";
import type { ListOutcome } from "../../shared/connectors/tools";

it("lists same-named sources independently and shares only identical endpoint probes", async () => {
  const list = vi.fn(async (url: string): Promise<ListOutcome> => ({
    kind: "listed", note: "", protocolVersion: "2025-06-18", serverInfo: null,
    tools: [{ name: url.endsWith("/user") ? "list_clients" : "search_orders",
      description: "", title: "", takesArguments: false, arguments: [], required: [] }],
  }));
  const keys = new Map<string, string>();
  const report = await listConfiguredToolSources([
    { name: "example", scope: "user", source: "Codex", origin: "user-file", definition: { url: "https://fixture.example.test/user" } },
    { name: "example", scope: "project", source: "Store", origin: "project-file", definition: { url: "https://fixture.example.test/project" } },
    { name: "example", scope: "local", source: "Store", origin: "local-file", definition: { url: "https://fixture.example.test/project" } },
    { name: "local", scope: "user", source: "Claude", origin: "config-file", definition: { command: "synthetic-stdio" } },
  ], keys, list);
  expect(list).toHaveBeenCalledTimes(2);
  expect(report.map(entry => [entry.scope, entry.kind, entry.tools[0]?.name])).toEqual([
    ["user", "listed", "list_clients"], ["project", "listed", "search_orders"],
    ["local", "listed", "search_orders"], ["user", "stdio", undefined],
  ]);
  expect(new Set(report.map(entry => entry.id)).size).toBe(4);
  expect(JSON.stringify(report)).not.toContain("fixture.example.test");
});

it("rotating a definition changes its join key without changing the source identity", async () => {
  const sources = [{ name: "example", scope: "user" as const, source: "Codex", origin: "same-file", definition: { command: "one" } }];
  const first = (await listConfiguredToolSources(sources, new Map()))[0];
  const second = (await listConfiguredToolSources([{ ...sources[0], definition: { command: "two" } }], new Map()))[0];
  expect(first.id).toBe(second.id);
  expect(first.listingKey).not.toBe(second.listingKey);
  expect(second.listingKey).toBe(toolListingKey("user", "same-file", "example", { command: "two" }));
});
