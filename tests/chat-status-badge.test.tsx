import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import type { PluginTheme } from "@getpaseo/plugin";
import type { ChatStatus } from "../client/chat-sidebar-model";
import { ChatStatusBadge } from "../client/chat-status-badge";

const platform = vi.hoisted(() => ({ OS: "web" }));
vi.mock("react-native", () => ({ Platform: platform, Text: "Text", View: "View" }));

const colors = {
  foregroundMuted: "#798590",
  accent: "#2277cc",
  statusSuccess: "#23804b",
  statusWarning: "#ad6a10",
  statusDanger: "#aa2424",
} as PluginTheme["colors"];

async function renderBadge(status: ChatStatus, createNodeMock = () => ({})) {
  let ui!: ReactTestRenderer;
  await act(async () => { ui = create(<ChatStatusBadge status={status} colors={colors} />, { createNodeMock }); });
  return ui;
}

afterEach(() => {
  platform.OS = "web";
  vi.unstubAllGlobals();
});

it.each([
  ["Idle", "idle", colors.foregroundMuted],
  ["Working", "working", colors.accent],
  ["Finished", "finished", colors.statusSuccess],
  ["Needs input", "needs-input", colors.statusWarning],
  ["Error", "error", colors.statusDanger],
] as const)("renders the visible %s badge without duplicating the accessible row status", async (status, id, color) => {
  const ui = await renderBadge(status);
  const badge = ui.root.findByProps({ testID: `chat-status-badge-${id}` });
  expect(badge.props).toMatchObject({ "aria-hidden": true, importantForAccessibility: "no-hide-descendants", pointerEvents: "none" });
  expect(badge.findByType("Text" as never).children).toEqual([status]);
  expect(badge.findAllByType("View" as never).at(-1)?.props.style.backgroundColor).toBe(color);
  await act(async () => ui.unmount());
});

it("animates only the web marker when motion is allowed and cancels on preference change and unmount", async () => {
  const cancel = vi.fn();
  const animate = vi.fn(() => ({ cancel }));
  let listener: () => void = () => undefined;
  const preference = {
    matches: false,
    addEventListener: vi.fn((_event, callback) => { listener = callback; }),
    removeEventListener: vi.fn(),
  };
  const matchMedia = vi.fn(() => preference);
  vi.stubGlobal("matchMedia", matchMedia);
  const ui = await renderBadge("Working", () => ({ animate }));
  expect(matchMedia).toHaveBeenCalledWith("(prefers-reduced-motion: no-preference)");
  expect(animate).not.toHaveBeenCalled();
  preference.matches = true;
  listener();
  expect(animate).toHaveBeenCalledExactlyOnceWith(
    [{ opacity: 1 }, { opacity: 0.48 }, { opacity: 1 }],
    { duration: 2400, easing: "ease-in-out", iterations: Infinity }
  );
  preference.matches = false;
  listener();
  expect(cancel).toHaveBeenCalledOnce();
  preference.matches = true;
  listener();
  await act(async () => ui.unmount());
  expect(cancel).toHaveBeenCalledTimes(2);
  expect(preference.removeEventListener).toHaveBeenCalledWith("change", listener);
});

it("uses a static marker on native and when web motion support is unknown", async () => {
  const animate = vi.fn();
  const matchMedia = vi.fn(() => ({ matches: true }));
  vi.stubGlobal("matchMedia", matchMedia);
  platform.OS = "ios";
  const native = await renderBadge("Working", () => ({ animate }));
  expect(matchMedia).not.toHaveBeenCalled();
  await act(async () => native.unmount());
  platform.OS = "web";
  const web = await renderBadge("Working", () => ({ animate }));
  expect(animate).not.toHaveBeenCalled();
  await act(async () => web.unmount());
});
