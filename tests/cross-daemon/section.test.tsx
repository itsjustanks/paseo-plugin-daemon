import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => ({ hosts: null as any, ports: [] as any[], sync: vi.fn() }));
vi.mock("../../client/cross-daemon/hosts.client", () => ({ useCrossDaemonHosts: () => fixture.hosts }));
vi.mock("../../client/cross-daemon/sync-scheduler.client", () => ({ listRegisteredDaemons: () => fixture.ports, requestPeerSync: () => fixture.sync() }));
vi.mock("react-native", async () => {
  const React = await import("react");
  const make = (name: string) => (props: any) => React.createElement(name, props, props.children);
  return { Platform: { OS: "web" }, Text: make("Text"), View: make("View"), ScrollView: make("ScrollView"), Pressable: make("Pressable"), ActivityIndicator: make("ActivityIndicator"), TextInput: make("TextInput"), Clipboard: {} };
});
vi.mock("@getpaseo/plugin/client/react-native", () => ({ Icon: () => null, Modal: undefined }));
const { Confirm } = await import("../../client/feedback");
const { CrossDaemonSection, refreshMachines } = await import("../../client/cross-daemon/section");
const theme = { colors: new Proxy({}, { get: () => "#888888" }) } as never;
const renderers: ReactTestRenderer[] = [];
const clients: QueryClient[] = [];
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 5));
async function render() {
  const query = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }); clients.push(query);
  let renderer!: ReactTestRenderer;
  await act(async () => { renderer = create(<QueryClientProvider client={query}><CrossDaemonSection theme={theme} layout={{ compact: false } as never} /></QueryClientProvider>); await flush(); });
  renderers.push(renderer);
  await act(flush);
  return renderer;
}
const matching = (renderer: ReactTestRenderer, name: string) => renderer.root.findAll((node) => node.type as unknown === name);
const output = (renderer: ReactTestRenderer) => JSON.stringify(renderer.toJSON());
beforeEach(() => {
  fixture.hosts = [{ serverId: "local", label: "My Mac", status: "online" }];
  fixture.ports = [{ status: vi.fn(async () => ({ serverId: "local", switchedOn: false, available: true })), describe: vi.fn(async () => { throw new Error("UI must never query credential transport"); }), listPeers: vi.fn(async () => []), setSwitch: vi.fn(async () => {}) }];
});
afterEach(async () => { await act(async () => renderers.splice(0).forEach((renderer) => renderer.unmount())); clients.splice(0).forEach((client) => client.clear()); vi.clearAllMocks(); });

it("asks for full authority with Cancel before enabling, using link-free status queries", async () => {
  const renderer = await render(); const port = fixture.ports[0];
  const toggle = matching(renderer, "Pressable").find((node) => node.props.accessibilityRole === "switch")!;
  for (const label of ["Computer", "Agent access", "Permission"]) {
    expect(matching(renderer, "Text").some(node => node.props.children === label)).toBe(true);
  }
  expect(toggle.props.disabled).toBe(false);
  await act(async () => toggle.props.onPress());
  expect(port.setSwitch).not.toHaveBeenCalled();
  let confirm = renderer.root.findByType(Confirm);
  expect(confirm.props.open).toBe(true); expect(confirm.props.text).toContain("FULL CONTROL"); expect(confirm.props.text).toContain("beyond Hosts app and file grants");
  await act(async () => confirm.props.onCancel());
  expect(port.setSwitch).not.toHaveBeenCalled();
  await act(async () => toggle.props.onPress());
  confirm = renderer.root.findByType(Confirm);
  const approve = matching(renderer, "Pressable").find((node) => node.props.accessibilityLabel === "Share full daemon authority")!;
  await act(async () => { approve.props.onPress(); approve.props.onPress(); await flush(); });
  expect(port.setSwitch).toHaveBeenCalledExactlyOnceWith(true, true);
  expect(port.describe).not.toHaveBeenCalled();
  expect(output(renderer)).not.toContain("#offer=");
});

it("refreshes the computer list and resource readings together", async () => {
  await render();
  const queries = clients[0]!;
  const invalidate = vi.spyOn(queries, "invalidateQueries");
  await act(async () => { await refreshMachines(queries); });
  expect(fixture.sync).toHaveBeenCalledTimes(1);
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["hosts-cross-daemon", "daemons"] });
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ["tools-machine-resources"] });
});

it("shows unsupported apps and hosts as unavailable, with no enabled switch", async () => {
  fixture.hosts = null;
  const renderer = await render();
  expect(output(renderer)).toContain("Update Paseo to use connected-host discovery");
  expect(fixture.ports[0].status).not.toHaveBeenCalled();
  expect(matching(renderer, "Pressable").filter((node) => node.props.accessibilityRole === "switch")).toEqual([]);
});

it("shows offline hosts truthfully and disables their switches", async () => {
  fixture.hosts[0].status = "offline";
  const renderer = await render();
  expect(output(renderer)).toContain("Offline.");
  expect(matching(renderer, "Pressable").find((node) => node.props.accessibilityRole === "switch")!.props.disabled).toBe(true);
});

it("closes a failed confirmation, refreshes status, and never implies successful enablement", async () => {
  const port = fixture.ports[0];
  port.setSwitch.mockRejectedValue(new Error("uncertain save"));
  const renderer = await render();
  const toggle = matching(renderer, "Pressable").find((node) => node.props.accessibilityRole === "switch")!;
  await act(async () => toggle.props.onPress());
  const approve = matching(renderer, "Pressable").find((node) => node.props.accessibilityLabel === "Share full daemon authority")!;
  await act(async () => { approve.props.onPress(); approve.props.onPress(); await flush(); });
  expect(port.setSwitch).toHaveBeenCalledTimes(1);
  expect(renderer.root.findByType(Confirm).props.open).toBe(false);
  expect(output(renderer)).toContain("change could not be confirmed");
  expect(port.status.mock.calls.length).toBeGreaterThan(1);
  expect(matching(renderer, "Pressable").find((node) => node.props.accessibilityRole === "switch")!.props.accessibilityState.checked).toBe(false);
});

it("puts configured computers ahead of folded setup and keeps permission review explicit", async () => {
  fixture.hosts.push({ serverId: "remote", label: "Development server", status: "online" });
  const renderer = await render();
  expect(output(renderer)).toContain("Development server");
  expect(output(renderer)).not.toContain("Paste pairing link");
  const guide = matching(renderer, "Pressable").find((node) => node.props.accessibilityLabel === "Setup guide and example task")!;
  expect(guide.props.accessibilityState.expanded).toBe(false);
  await act(async () => guide.props.onPress());
  const add = matching(renderer, "Pressable").find((node) => node.props.accessibilityLabel === "Add a computer with a pairing link")!;
  await act(async () => add.props.onPress());
  expect(output(renderer)).toContain("Paste pairing link");
  expect(output(renderer)).toContain("does not send a prompt or move an agent");
  expect(matching(renderer, "Pressable").some((node) => node.props.accessibilityLabel === "Paste pairing link")).toBe(false);
});

it("guides an empty inventory without a credential input or invented Paste action", async () => {
  fixture.hosts = [];
  const renderer = await render();
  expect(output(renderer)).toContain("No computers are configured");
  expect(matching(renderer, "TextInput")).toEqual([]);
  expect(matching(renderer, "Pressable").find((node) => node.props.accessibilityLabel === "Setup guide and example task")!.props.accessibilityState.expanded).toBe(true);
});

it("shows each online computer's own measurements with agent access off", async () => {
  const first = fixture.ports[0];
  first.resources = vi.fn(async () => ({ checkedAt: 1000, load: { cpuPercent: 12, memoryUsedBytes: 1e9, memoryLimitBytes: 2e9, memoryBasis: "machine" }, disk: { freeBytes: 4e9 } }));
  fixture.hosts.push({ serverId: "mini", label: "Mac mini", status: "online" }, { serverId: "air", label: "Air", status: "offline" });
  const second = { ...first, status: async () => ({ serverId: "mini", switchedOn: false }), resources: vi.fn(async () => { throw new Error("unavailable"); }) };
  const offline = { ...first, status: async () => ({ serverId: "air", switchedOn: false }), resources: vi.fn() };
  fixture.ports.push(second, offline);
  const renderer = await render();
  await act(flush);
  const text = output(renderer);
  expect(text).toContain("CPU 12%");
  expect(text).toContain("RAM");
  expect(text).toContain("disk free");
  expect(text).toContain("Resource readings unavailable");
  expect(first.resources).toHaveBeenCalledTimes(1);
  expect(second.resources).toHaveBeenCalledTimes(1);
  expect(offline.resources).not.toHaveBeenCalled();
  expect(first.describe).not.toHaveBeenCalled();
  expect(first.setSwitch).not.toHaveBeenCalled();
});
