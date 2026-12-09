import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PluginTheme } from "@getpaseo/plugin";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => {
  const importPreview = { entries: [{ name: "FIXTURE", kind: "secret", existing: true }], revision: "fixture-revision" };
  const exportPreview = { count: 1, revision: "fixture-export-revision" };
  const exportedText = '[{"name":"FIXTURE","kind":"secret","value":"synthetic plaintext value"}]';
  return {
    importPreview, exportPreview, exportedText,
    previewImport: vi.fn(async () => importPreview),
    applyImport: vi.fn(async () => ({ added: 0, skipped: 1, overwritten: 0 })),
    previewExport: vi.fn(async () => exportPreview),
    issueExport: vi.fn(async () => ({ content: exportedText })),
    copy: vi.fn(async () => true),
    download: vi.fn(() => true),
  };
});

vi.mock("@getpaseo/plugin/client", () => ({
  useRpc: (rpc: { name: string }) => ({
    "import-preview": fixture.previewImport, "import-apply": fixture.applyImport,
    "export-preview": fixture.previewExport, "export-issue": fixture.issueExport,
  })[rpc.name.split(".").at(-1)!],
}));
vi.mock("react-native", () => ({ Text: "Text", TextInput: "TextInput", View: "View" }));
vi.mock("../client/connectors/ui", () => ({
  TokensProvider: ({ children }: { children: React.ReactNode }) => children,
  useUi: () => ({}),
  useTokens: () => ({ text: {}, color: {}, space: {}, radius: {} }),
  Button: ({ buttonRef, ...props }: { buttonRef?: React.Ref<unknown> }) => React.createElement("Button", { ...props, ref: buttonRef }),
  Field: (props: object) => React.createElement("Field", props),
  Segmented: (props: object) => React.createElement("Segmented", props),
  Toggle: (props: object) => React.createElement("Toggle", props),
}));
vi.mock("../client/feedback", () => ({
  Sheet: ({ open, children }: { open: boolean; children: React.ReactNode }) => open ? children : null,
  copyToClipboard: fixture.copy,
}));
vi.mock("../client/memories/web", () => ({ canDownload: () => true, downloadText: fixture.download }));

const { VaultTransfer } = await import("../client/vault-transfer");
let ui: ReactTestRenderer;
let cache: QueryClient;
const focusCalls: string[] = [];
const page = (hostId: string) => <QueryClientProvider client={cache}>
  <VaultTransfer hostId={hostId} hostLabel={`Host ${hostId}`} theme={{} as PluginTheme} compact />
</QueryClientProvider>;
const button = (label: string) => ui.root.findByProps({ label });
const press = (label: string) => act(async () => { button(label).props.onPress(); });
const field = (label: string, text: string) => act(async () => { button(label).props.onChangeText(text); });
const paste = (text: string) => act(async () => {
  ui.root.findByProps({ accessibilityLabel: "Paste credential text" }).props.onChangeText(text);
});
const rendered = () => JSON.stringify(ui.toJSON());
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(answer => { resolve = answer; });
  return { promise, resolve };
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  focusCalls.length = 0;
  cache = new QueryClient();
  await act(async () => {
    ui = create(page("one"), {
      createNodeMock: element => {
        const { accessibilityLabel, label } = element.props as { accessibilityLabel?: string; label?: string };
        return { focus: () => focusCalls.push(accessibilityLabel ?? label ?? "") };
      },
    });
  });
});
afterEach(async () => {
  await act(async () => ui.unmount());
  cache.clear();
  vi.clearAllMocks();
  vi.useRealTimers();
});

it("pastes real multiline text, shows safe preview and count-only results, and defaults to skipping", async () => {
  const input = "FIXTURE='first synthetic line\nsecond synthetic line'";
  await press("Import credentials");
  expect(button("Review import").props.disabled).toBe(true);
  await paste(input);
  const pasteInput = ui.root.findByProps({ accessibilityLabel: "Paste credential text" });
  expect(pasteInput.props.multiline).toBe(true);
  expect(pasteInput.props.style.color).toBe("transparent");
  await press("Review import");
  expect(fixture.previewImport).toHaveBeenCalledWith({ hostId: "one", content: input });
  expect(rendered()).toContain("Skip");
  expect(rendered()).not.toContain("synthetic line");
  await press("Confirm import");
  expect(fixture.applyImport).toHaveBeenCalledWith({ hostId: "one", content: input, confirmed: true, revision: "fixture-revision", overwrite: false });
  expect(rendered()).toContain("1 skipped");
  expect(rendered()).not.toContain("synthetic line");
  expect(cache.getQueryCache().getAll()).toEqual([]);
  expect(cache.getMutationCache().getAll()).toEqual([]);
});

it("requires a separate overwrite decision and resets it when a stale import is reviewed again", async () => {
  await press("Import credentials");
  await paste("FIXTURE=synthetic second password");
  await press("Review import");
  const toggle = button("Overwrite existing credentials");
  expect(toggle.props.value).toBe(false);
  await act(async () => { toggle.props.onChange(true); });
  fixture.applyImport.mockRejectedValueOnce(Error("The review expired or changed. Review the transfer again."));
  await press("Confirm overwrite and import");
  expect(fixture.applyImport).toHaveBeenCalledWith(expect.objectContaining({ confirmed: true, overwrite: true }));
  expect(rendered()).toContain("The review expired or changed.");
  await press("Review import again");
  expect(button("Overwrite existing credentials").props.value).toBe(false);
});

it("requires a purpose and confirmation before issuance and a distinct local action to deliver", async () => {
  await press("Export credentials");
  expect(fixture.issueExport).not.toHaveBeenCalled();
  await press("Review export");
  expect(button("Confirm plaintext export").props.disabled).toBe(true);
  expect(fixture.issueExport).not.toHaveBeenCalled();
  await field("Export purpose", "Synthetic export");
  const confirm = button("Confirm plaintext export").props.onPress;
  await act(async () => { confirm(); confirm(); });
  expect(fixture.issueExport).toHaveBeenCalledTimes(1);
  expect(fixture.issueExport).toHaveBeenCalledWith({
    hostId: "one", format: "json", revision: "fixture-export-revision", purpose: "Synthetic export", confirmed: true,
  });
  expect(rendered()).not.toContain("synthetic plaintext value");
  expect(cache.getQueryCache().getAll()).toEqual([]);
  expect(cache.getMutationCache().getAll()).toEqual([]);
  expect(fixture.copy).not.toHaveBeenCalled();
  expect(fixture.download).not.toHaveBeenCalled();
  fixture.copy.mockResolvedValueOnce(false);
  await press("Copy export");
  expect(rendered()).toContain("Could not copy");
  await press("Copy export");
  expect(fixture.copy).toHaveBeenLastCalledWith(fixture.exportedText, { verbatim: true });
  expect(rendered()).toContain("Export copied");
  expect(rendered()).not.toContain("Download export");
});

it("downloads only on a local owner press", async () => {
  await press("Export credentials");
  await press("Review export");
  await field("Export purpose", "Synthetic file");
  await press("Confirm plaintext export");
  await press("Download export");
  expect(fixture.download).toHaveBeenCalledWith("secrets.json", fixture.exportedText, "application/json");
  expect(fixture.copy).not.toHaveBeenCalled();
});

it("clears a ready export on a host switch and discards a late export after close", async () => {
  await press("Export credentials");
  await press("Review export");
  await field("Export purpose", "Synthetic host switch");
  await press("Confirm plaintext export");
  expect(button("Copy export")).toBeTruthy();
  await act(async () => ui.update(page("two")));
  expect(rendered()).not.toContain("Copy export");
  await press("Export credentials");
  await press("Review export");
  await field("Export purpose", "Synthetic delayed response");
  const delayed = deferred<{ content: string }>();
  fixture.issueExport.mockReturnValueOnce(delayed.promise);
  await press("Confirm plaintext export");
  await press("Close transfer");
  await press("Import credentials");
  await act(async () => delayed.resolve({ content: fixture.exportedText }));
  expect(rendered()).toContain("Review import");
  expect(rendered()).not.toMatch(/Copy export|synthetic plaintext value/);
  expect(fixture.copy).not.toHaveBeenCalled();
  expect(fixture.download).not.toHaveBeenCalled();
});

it("drops late previews and clears drafts when closing or revisiting a host", async () => {
  const delayed = deferred<typeof fixture.importPreview>();
  fixture.previewImport.mockReturnValueOnce(delayed.promise);
  await press("Import credentials");
  await paste("FIXTURE=synthetic draft");
  await press("Review import");
  await press("Close transfer");
  await press("Import credentials");
  await act(async () => delayed.resolve(fixture.importPreview));
  expect(button("Review import").props.disabled).toBe(true);
  expect(rendered()).not.toMatch(/Confirm import|synthetic draft/);
  await paste("FIXTURE=synthetic draft for host one");
  await act(async () => ui.update(page("two")));
  await act(async () => ui.update(page("one")));
  await press("Import credentials");
  expect(button("Review import").props.disabled).toBe(true);
  expect(rendered()).not.toContain("synthetic draft");
});

it("renders safe error copy without displaying RPC diagnostics", async () => {
  await press("Import credentials");
  await paste("FIXTURE=synthetic private input");
  fixture.previewImport.mockRejectedValueOnce(Error("Underlying request: synthetic private input"));
  await press("Review import");
  expect(rendered()).toContain("Could not review the import.");
  expect(ui.root.findByProps({ accessibilityRole: "alert" }).children.join("")).not.toContain("synthetic private input");
});

it("focuses import steps and returns focus to the initiating control on close", async () => {
  await press("Import credentials");
  const heading = ui.root.findByProps({ accessibilityRole: "header" });
  expect(heading.props.tabIndex).toBe(-1);
  await act(async () => { vi.runOnlyPendingTimers(); });
  await paste("FIXTURE=synthetic import");
  await press("Review import");
  await act(async () => { vi.runOnlyPendingTimers(); });
  await press("Confirm import");
  await act(async () => { vi.runOnlyPendingTimers(); });
  await press("Close transfer");
  await act(async () => { vi.runOnlyPendingTimers(); });
  expect(focusCalls).toEqual(["Paste credentials", "Review import", "Import complete", "Import credentials"]);
});

it("focuses export review and the initiating button, and cancels pending restoration on host switch", async () => {
  await press("Export credentials");
  await act(async () => { vi.runOnlyPendingTimers(); });
  await press("Review export");
  await act(async () => { vi.runOnlyPendingTimers(); });
  await press("Close transfer");
  await act(async () => { vi.runOnlyPendingTimers(); });
  expect(focusCalls).toEqual(["Choose export format", "Review export", "Export credentials"]);
  await press("Export credentials");
  await press("Close transfer");
  await act(async () => ui.update(page("two")));
  await act(async () => { vi.runOnlyPendingTimers(); });
  expect(focusCalls).toHaveLength(3);
});
