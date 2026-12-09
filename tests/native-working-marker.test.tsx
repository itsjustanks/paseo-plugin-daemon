import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const native = vi.hoisted(() => {
  const opacity = {};
  const interpolate = vi.fn(() => opacity);
  const setValue = vi.fn();
  const Value = vi.fn(function () { return { interpolate, setValue }; });
  const timing = vi.fn(() => ({}));
  const start = vi.fn();
  const stop = vi.fn();
  const loop = vi.fn(() => ({ start, stop }));
  const bezier = vi.fn(() => (value: number) => value);
  const query = vi.fn<() => Promise<unknown>>();
  const remove = vi.fn();
  const subscribe = vi.fn<(event: string, listener: (reduced: unknown) => void) => { remove: () => void } | undefined>();
  const animated = { View: "AnimatedView", Value, timing, loop };
  const accessibility = { isReduceMotionEnabled: query, addEventListener: subscribe };
  const runtime = {
    platform: { OS: "ios" },
    Animated: animated as Partial<typeof animated> | undefined,
    AccessibilityInfo: accessibility as Partial<typeof accessibility> | undefined,
    Easing: { bezier } as { bezier?: typeof bezier } | undefined,
  };

  return { runtime, animated, accessibility, opacity, interpolate, setValue, Value, timing, start, stop, loop, bezier, query, remove, subscribe };
});

vi.mock("react-native", () => ({
  View: "View",
  get Platform() { return native.runtime.platform; },
  get Animated() { return native.runtime.Animated; },
  get AccessibilityInfo() { return native.runtime.AccessibilityInfo; },
  get Easing() { return native.runtime.Easing; },
}));

import { NativeWorkingMarker } from "../client/native-working-marker";

let ui: ReactTestRenderer | undefined;
let notify: (reduced: unknown) => void;
const color = "#456789";

function deferPreference() {
  let resolve!: (reduced: unknown) => void;
  native.query.mockReturnValue(new Promise(done => { resolve = done; }));
  return (reduced: unknown) => act(async () => { resolve(reduced); });
}
async function mount() {
  await act(async () => { ui = create(<NativeWorkingMarker color={color} />); });
}
async function unmount() {
  await act(async () => { ui?.unmount(); });
  ui = undefined;
}
const preferenceChanged = (reduced: unknown) => act(async () => { notify(reduced); });

beforeEach(() => {
  vi.resetAllMocks();
  native.runtime.platform.OS = "ios";
  native.runtime.Animated = native.animated;
  native.runtime.AccessibilityInfo = native.accessibility;
  native.runtime.Easing = { bezier: native.bezier };
  native.query.mockResolvedValue(false);
  native.subscribe.mockImplementation((_event, listener) => {
    notify = listener;
    return { remove: native.remove };
  });
});
afterEach(unmount);

it.each(["ios", "android"])("starts one native opacity loop when motion is allowed on %s", async platform => {
  native.runtime.platform.OS = platform;
  const resolve = deferPreference();
  await mount();
  expect(native.start).not.toHaveBeenCalled();
  expect(native.subscribe).toHaveBeenCalledWith("reduceMotionChanged", expect.any(Function));
  expect(native.subscribe.mock.invocationCallOrder[0]).toBeLessThan(native.query.mock.invocationCallOrder[0]);
  await resolve(false);
  expect(native.Value).toHaveBeenCalledWith(0);
  expect(native.interpolate).toHaveBeenCalledWith({ inputRange: [0, 0.5, 1], outputRange: [1, 0.48, 1] });
  expect(native.bezier).toHaveBeenCalledWith(0.42, 0, 0.58, 1);
  expect(native.timing).toHaveBeenCalledWith(native.Value.mock.results[0].value, {
    toValue: 1, duration: 2400, easing: native.bezier.mock.results[0].value, useNativeDriver: true, isInteraction: false,
  });
  expect(native.loop).toHaveBeenCalledExactlyOnceWith(native.timing.mock.results[0].value);
  expect(native.start).toHaveBeenCalledOnce();
  expect(ui?.toJSON()).toMatchObject({
    type: "AnimatedView",
    props: {
      accessible: false, "aria-hidden": true, importantForAccessibility: "no-hide-descendants", pointerEvents: "none",
      style: { width: 6, height: 6, borderRadius: 3, backgroundColor: color, opacity: native.opacity },
    },
  });
  await act(async () => { ui?.update(<NativeWorkingMarker color="#123456" />); });
  expect(native.start).toHaveBeenCalledOnce();
  expect(ui?.toJSON()).toMatchObject({ props: { style: { backgroundColor: "#123456" } } });
});

it("starts and stops on preference changes, resets opacity, and removes the listener on unmount", async () => {
  native.query.mockResolvedValue(true);
  await mount();
  expect(native.start).not.toHaveBeenCalled();
  await preferenceChanged(false);
  await preferenceChanged(false);
  expect(native.start).toHaveBeenCalledOnce();
  await preferenceChanged(true);
  await preferenceChanged(true);
  expect(native.stop).toHaveBeenCalledOnce();
  expect(native.setValue).toHaveBeenCalledExactlyOnceWith(0);
  await preferenceChanged(false);
  expect(native.start).toHaveBeenCalledTimes(2);
  await unmount();
  expect(native.remove).toHaveBeenCalledOnce();
  expect(native.stop).toHaveBeenCalledTimes(2);
  await preferenceChanged(false);
  expect(native.start).toHaveBeenCalledTimes(2);
});

it("ignores a late initial query after a preference change", async () => {
  const resolve = deferPreference();
  await mount();
  await preferenceChanged(false);
  await preferenceChanged(true);
  await resolve(false);
  expect(native.start).toHaveBeenCalledOnce();
  expect(native.stop).toHaveBeenCalledOnce();
});

it("keeps the marker static if the initial query settles after unmount", async () => {
  const resolve = deferPreference();
  await mount();
  await unmount();
  await resolve(false);
  expect(native.remove).toHaveBeenCalledOnce();
  expect(native.start).not.toHaveBeenCalled();
});

it("only animates for an explicit false preference", async () => {
  native.query.mockResolvedValue(undefined);
  await mount();
  expect(native.start).not.toHaveBeenCalled();
  await preferenceChanged(false);
  await preferenceChanged(undefined);
  expect(native.start).toHaveBeenCalledOnce();
  expect(native.stop).toHaveBeenCalledOnce();
});

it.each(["reject", "throw"])("stays still on a preference query %s and can recover on a later event", async failure => {
  const error = Error("synthetic accessibility error");
  if (failure === "reject") native.query.mockRejectedValue(error);
  else native.query.mockImplementation(() => { throw error; });
  await mount();
  expect(native.start).not.toHaveBeenCalled();
  await preferenceChanged(false);
  expect(native.start).toHaveBeenCalledOnce();
});

it("stays still when event subscription throws", async () => {
  native.subscribe.mockImplementation(() => { throw Error("synthetic listener error"); });
  await mount();
  expect(native.query).not.toHaveBeenCalled();
  expect(native.start).not.toHaveBeenCalled();
});

it("does not start before obtaining a removable subscription", async () => {
  native.subscribe.mockImplementation((_event, listener) => {
    listener(false);
    return undefined;
  });
  await mount();
  expect(native.query).not.toHaveBeenCalled();
  expect(native.start).not.toHaveBeenCalled();
});

it("returns the opacity to full if native startup fails", async () => {
  native.start.mockImplementationOnce(() => { throw Error("synthetic animation start failure"); });
  await mount();
  expect(native.stop).toHaveBeenCalledOnce();
  expect(native.setValue).toHaveBeenCalledExactlyOnceWith(0);
  await unmount();
  expect(native.remove).toHaveBeenCalledOnce();
  expect(native.stop).toHaveBeenCalledOnce();
});

it.each([
  ["web", () => { native.runtime.platform.OS = "web"; }],
  ["unknown platform", () => { native.runtime.platform.OS = "unknown"; }],
  ["missing Animated", () => { native.runtime.Animated = undefined; }],
  ["missing Animated.View", () => { native.runtime.Animated = { ...native.animated, View: undefined }; }],
  ["missing AccessibilityInfo", () => { native.runtime.AccessibilityInfo = undefined; }],
  ["missing query", () => { native.runtime.AccessibilityInfo = { addEventListener: native.subscribe }; }],
  ["missing subscription", () => { native.runtime.AccessibilityInfo = { isReduceMotionEnabled: native.query }; }],
  ["missing easing", () => { native.runtime.Easing = undefined; }],
] as const)("falls back to the same decorative static dot on %s", async (_reason, hideCapability) => {
  hideCapability();
  await mount();
  expect(ui?.toJSON()).toMatchObject({
    type: "View",
    props: {
      accessible: false, "aria-hidden": true, importantForAccessibility: "no-hide-descendants", pointerEvents: "none",
      style: { width: 6, height: 6, borderRadius: 3, backgroundColor: color },
    },
  });
  expect(native.Value).not.toHaveBeenCalled();
  expect(native.query).not.toHaveBeenCalled();
  expect(native.subscribe).not.toHaveBeenCalled();
});
