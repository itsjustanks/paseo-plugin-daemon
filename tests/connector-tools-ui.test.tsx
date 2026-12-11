import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";
import { registerComposerTools } from "../client/connectors/composer-tools";
import { ConnectedToolsInventory, exactToolListings, matchToolNames, ScopedToolListing } from "../client/connectors/tools";

const fixture = vi.hoisted(() => ({
  mine: { context: "agent" },
  read: {} as { context: string },
  groups: [{ key: "target-workspace", items: [{ id: "same-id", hostId: "other" }, { id: "mine", hostId: "owner" }] }],
}));
vi.mock("@getpaseo/plugin/client", () => ({ useComposer: () => fixture.mine, useAgents: (query: { groupBy: (agent: { workspace: { id: string } }) => readonly string[] }) =>
  fixture.groups.map(group => {
    const [key] = query.groupBy({ workspace: { id: group.key } });
    return { ...group, key };
  }) }));
vi.mock("@getpaseo/plugin/client/ui", () => ({ Action: "Action", HtmlFrame: undefined }));
vi.mock("@getpaseo/plugin/client/react-native", () => ({ Icon: "Icon" }));
vi.mock("react-native", () => ({ View: "View", Text: "Text" }));
vi.mock("../client/connectors/health", () => ({ cachedReadInterval: () => false }));
vi.mock("../client/connectors/ui", () => {
  const block = ({ children, title, label }: any) => <section>{title}{label}{children}</section>;
  return {
    Button: block, Card: block, Disclosure: block, ErrorText: block, Loading: block,
    Facts: block, Section: block, Row: block, Field: (props: any) => <input {...props}/>,
    useTokens: () => ({ text: {}, space: {}, color: {} }),
  };
});

const tool = (name: string) => ({ name, title: "", description: "", takesArguments: false, arguments: [], required: [] });
const report = {
  checkedAt: "2026-12-09T00:00:00Z",
  servers: [],
  inventory: [
    { id: "x", listingKey: "user-revision", name: "catalogue", scope: "user", source: "Claude Code", kind: "listed", transport: "http", note: "", tools: [tool("list_clients")], serverInfo: null, protocolVersion: "" },
    { id: "y", listingKey: "project-revision", name: "catalogue", scope: "project", source: "Acme", kind: "listed", transport: "http", note: "", tools: [tool("search_orders")], serverInfo: null, protocolVersion: "" },
    { id: "z", listingKey: "stdio-revision", name: "local-runner", scope: "local", source: "Acme", kind: "stdio", transport: "stdio", note: "", tools: [], serverInfo: null, protocolVersion: "" },
  ],
} as const;

it("searches advertised tool names without merging the user and project definitions", async () => {
  const read = { data: report, isFetching: false, refetch: vi.fn(), error: null };
  let view!: ReactTestRenderer;
  await act(async () => { view = create(<ConnectedToolsInventory read={read as any} />); });
  const field = view.root.findByType("input");
  const text = () => JSON.stringify(view.toJSON());
  expect(text()).toContain("User settings");
  expect(text()).toContain("Project settings");
  expect(text()).toContain("local-runner");
  await act(async () => field.props.onChangeText("  SEARCH "));
  expect(text()).toContain("search_orders");
  expect(text()).not.toContain("list_clients");
  expect(text()).not.toContain("local-runner");
  await act(async () => field.props.onChangeText("does-not-exist"));
  expect(text()).toContain("No advertised tool names match");
  expect(matchToolNames([tool("Search_records"),tool("read_record")], " search ").map(x => x.name)).toEqual(["Search_records"]);
  await act(async () => view.unmount());
});

it.each([
  [{ isFetching: true }, "Checking advertised tools"],
  [{ error: Error("private details") }, "Couldn’t load tool lists"],
  [{ data: { servers: [], inventory: [], checkedAt: report.checkedAt } }, "No MCP connectors were found"],
])("shows distinct inventory loading, failure and empty states", async (read, message) => {
  let view!: ReactTestRenderer;
  await act(async () => { view = create(<ConnectedToolsInventory read={{ ...read, refetch: vi.fn() } as any} />); });
  const text = JSON.stringify(view.toJSON());
  expect(text).toContain(message);
  expect(text).not.toContain("private details");
  await act(async () => view.unmount());
});

it("opens the existing agent panel only for a matching focused host composer", async () => {
  fixture.read = fixture.mine;
  const add = vi.fn((_item: any) => vi.fn());
  const open = vi.fn();
  const cleanup = registerComposerTools({
    addComposerItem: add, composers: (selector: any) => ["focused" in selector ? fixture.read : fixture.mine],
  } as never, open);
  const Component = add.mock.calls[0][0].Component;
  let view!: ReactTestRenderer;
  await act(async () => { view = create(<Component host={{ id: "owner" }} />); });
  const action = view.root.findByProps({ title: "Tools" });
  await action.props.onPress();
  expect(open).toHaveBeenCalledExactlyOnceWith("target-workspace", "mine");
  fixture.read = { context: "agent" };
  await expect(action.props.onPress()).rejects.toThrow("Focus this chat");
  cleanup?.();
  await expect(action.props.onPress()).rejects.toThrow("Focus this chat");
  expect(open).toHaveBeenCalledOnce();
  await act(async () => view.unmount());
});

it("uses only an exact scoped listing in the chat disclosure and suppresses ambiguous name-only health", async () => {
  const inventory = report.inventory as any;
  const matched = exactToolListings(inventory, [{ name: "catalogue", listingKey: "project-revision" }]);
  const changed = exactToolListings(inventory, [{ name: "catalogue", listingKey: "changed-credentials" }]);
  expect(matched.unambiguous.has("catalogue")).toBe(false);
  expect(changed.entries.has("catalogue")).toBe(false);
  let view!: ReactTestRenderer;
  await act(async () => { view = create(<ScopedToolListing name="catalogue" entry={matched.entries.get("catalogue")} />); });
  expect(JSON.stringify(view.toJSON())).toContain("search_orders");
  expect(JSON.stringify(view.toJSON())).not.toContain("list_clients");
  await act(async () => view.update(<ScopedToolListing name="catalogue" entry={changed.entries.get("catalogue")} />));
  expect(JSON.stringify(view.toJSON())).toContain("Tool list unknown for this configuration");
  await act(async () => view.unmount());
});
