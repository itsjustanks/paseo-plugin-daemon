import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import type { PluginClientContext, PluginSurfaceProps } from "@getpaseo/plugin/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const fixture = vi.hoisted(() => {
  const values = new Map<string, "pending" | "skipped" | "completed">();
  const save = vi.fn(async (hostId: string, next: { outcome: "skipped" | "completed" }, _revision: string) => {
    values.set(hostId, next.outcome);
    return true;
  });
  return {
    values, save, destination: vi.fn(), hostId: "", status: "ready", legacy: false,
    reads: vi.fn(), syncProfiles: vi.fn().mockResolvedValue({ added: 1, upgraded: 3, available: 4 }),
  };
});
vi.mock("@getpaseo/plugin/client", () => ({
  useRpc: () => fixture.syncProfiles,
  get useSettings() {
    if (fixture.legacy) return undefined;
    return (definition: { id: string }) => {
      fixture.reads(definition.id);
      const hostId = fixture.hostId;
      return {
        status: fixture.status, values: { outcome: fixture.values.get(hostId) ?? "pending" }, revision: "test-revision",
        save: (next: { outcome: "skipped" | "completed" }, revision: string) => fixture.save(hostId, next, revision),
      };
    };
  },
}));
vi.mock("@getpaseo/plugin/client/ui", () => ({ SidebarRow: undefined }));
vi.mock("react-native", () => ({ Text: "Text", View: "View" }));
vi.mock("../client/feedback", () => ({
  Sheet: ({ children, ...props }: { children: React.ReactNode }) => React.createElement("Sheet", props, children),
}));
vi.mock("../client/kit", () => ({
  Meta: (props: object) => React.createElement("Text", props),
  Button: (props: object) => React.createElement("Button", props),
  IconBadge: (props: object) => React.createElement("IconBadge", props),
  SPACE: { xs: 4, sm: 8, row: 12, md: 16, section: 24 },
  RADIUS: { pill: 100, card: 12 },
  TYPE: { small: {}, body: {}, section: {} },
}));

import { registerMainScreen } from "../client/native";
import { registerSetupGuideSettings, SetupGuideAction, SetupGuideBoundary } from "../client/setup-guide";
import { setupSteps, superpowersSetupSettings, type SetupDestination } from "../shared/setup-guide";

let ui: ReactTestRenderer | undefined;
let nextHost = 0;

function props(hostId: string): PluginSurfaceProps {
  return { host: { id: hostId, label: `Fixture ${hostId}` }, theme: { colors: {} } as PluginSurfaceProps["theme"],
    layout: { compact: true, platform: "web" } };
}
const Demo = ({ theme }: PluginSurfaceProps) => <SetupGuideAction theme={theme} />;
const screen = (hostId: string, auto = true) =>
  <SetupGuideBoundary {...props(hostId)} auto={auto} openDestination={fixture.destination}><Demo {...props(hostId)} /></SetupGuideBoundary>;
async function mount() {
  await act(async () => { ui = create(screen(fixture.hostId)); });
}
async function unmount() {
  await act(async () => { ui?.unmount(); });
  ui = undefined;
}
function button(label: string) { return ui!.root.findByProps({ label }); }
async function press(label: string) { await act(async () => { button(label).props.onPress(); }); }
function sheet() { return ui!.root.findAllByProps({ title: "Get started with Superpowers" })[0]; }
function rendered() { return JSON.stringify(ui?.toJSON()); }

beforeEach(() => {
  fixture.hostId = "host-" + ++nextHost;
  fixture.status = "ready";
  fixture.legacy = false;
  vi.clearAllMocks();
});
afterEach(unmount);

it("defaults to a pending, host-scoped setup preference", () => {
  expect(superpowersSetupSettings.scope).toBe("host");
  expect(superpowersSetupSettings.schema.parse({})).toEqual({ outcome: "pending" });
});

it("waits for the host setting, opens only on entrance, and records Skip once", async () => {
  fixture.status = "loading";
  await mount();
  expect(sheet()).toBeUndefined();
  fixture.status = "ready";
  await act(async () => ui!.update(screen(fixture.hostId)));
  expect(sheet()).toBeDefined();
  expect(rendered()).toContain("Find your projects");
  expect(fixture.reads).toHaveBeenCalledWith("superpowers-setup");
  expect(fixture.save).not.toHaveBeenCalled();
  expect(fixture.destination).not.toHaveBeenCalled();
  const skip = button("Skip guide").props.onPress;
  await act(async () => { skip(); skip(); });
  expect(fixture.save).toHaveBeenCalledExactlyOnceWith(fixture.hostId, { outcome: "skipped" }, "test-revision");
  expect(sheet()).toBeUndefined();
  await unmount();
  await mount();
  expect(sheet()).toBeUndefined();
  await press("Open setup guide");
  expect(rendered()).toContain("Find your projects");
});

it("keeps the tour scoped to the active host and waits for explicit Done", async () => {
  const first = fixture.hostId;
  fixture.values.set(first, "completed");
  await mount();
  expect(sheet()).toBeUndefined();
  fixture.hostId = first + "-other";
  await act(async () => ui!.update(screen(fixture.hostId)));
  expect(sheet()).toBeDefined();
  await press("Next");
  expect(rendered()).toContain("See what’s running");
  await press("Back");
  expect(rendered()).toContain("Find your projects");
  for (let index = 1; index < setupSteps.length; index++) await press("Next");
  expect(rendered()).toContain("Manage credentials");
  expect(fixture.save).not.toHaveBeenCalled();
  await press("Done");
  expect(fixture.save).toHaveBeenCalledExactlyOnceWith(fixture.hostId, { outcome: "completed" }, "test-revision");
  expect(fixture.values.get(first)).toBe("completed");
  expect(sheet()).toBeUndefined();
});

it.each(setupSteps.map((step, index) => [step.action, index, step.destination] as const))(
  "%s opens a registered destination without saving tour completion", async (action, index, destination) => {
    await mount();
    for (let count = 0; count < index; count++) await press("Next");
    await press(action);
    expect(fixture.destination).toHaveBeenCalledExactlyOnceWith(destination);
    expect(fixture.save).not.toHaveBeenCalled();
    expect(sheet()).toBeUndefined();
    await unmount();
    await mount();
    expect(sheet()).toBeUndefined();
  },
);

it("offers a retry when the host rejects persistence and keeps the current step", async () => {
  fixture.save.mockResolvedValueOnce(false);
  await mount();
  for (let index = 1; index < setupSteps.length; index++) await press("Next");
  await press("Done");
  expect(rendered()).toContain("The host couldn’t save your choice.");
  expect(rendered()).toContain("Manage credentials");
  await press("Done");
  expect(sheet()).toBeUndefined();
  expect(fixture.save).toHaveBeenCalledTimes(2);
});

it("does not overwrite a completed preference when skipping a replay", async () => {
  fixture.values.set(fixture.hostId, "completed");
  await mount();
  await press("Open setup guide");
  await press("Skip guide");
  expect(fixture.save).not.toHaveBeenCalled();
  expect(sheet()).toBeUndefined();
});

it("offers an inline guide on older clients without the settings hook", async () => {
  fixture.legacy = true;
  await mount();
  expect(sheet()).toBeUndefined();
  await press("Open setup guide");
  expect(sheet()?.props.fallbackCloseLabel).toBe("Close setup guide");
  await press("Skip guide");
  expect(fixture.save).not.toHaveBeenCalled();
  expect(sheet()).toBeUndefined();
});

it("reopens from the public Settings entry without triggering when Settings opens", async () => {
  const addSettingsScreen = vi.fn().mockReturnValue(() => {});
  registerSetupGuideSettings({ addSettingsScreen } as unknown as PluginClientContext, fixture.destination);
  const entry = addSettingsScreen.mock.calls[0]?.[0];
  expect(entry?.id).toBe("superpowers-setup-guide");
  await act(async () => { ui = create(<entry.Component {...props(fixture.hostId)} />); });
  expect(sheet()).toBeUndefined();
  await press("Open setup guide");
  expect(sheet()).toBeDefined();
});

it.each(["screen", "surface"] as const)("wraps registered top-level %s components with setup and routes through the host opener", async (api) => {
  const addScreen = vi.fn(), addSurface = vi.fn(), openScreen = vi.fn(), openSurface = vi.fn();
  const context = {
    addScreen: api === "screen" ? addScreen : undefined, addSurface,
    openScreen: api === "screen" ? openScreen : undefined, openSurface, addSidebarItem: vi.fn(),
  };
  registerMainScreen(context as unknown as PluginClientContext, {
    id: "demo", title: "Demo", icon: "Compass", Component: Demo,
  });
  expect(openScreen).not.toHaveBeenCalled();
  expect(openSurface).not.toHaveBeenCalled();
  const Screen = (api === "screen" ? addScreen.mock.calls[0]?.[0]?.Component : addSurface.mock.calls[0]?.[1]) as React.ComponentType<PluginSurfaceProps>;
  await act(async () => { ui = create(<Screen {...props(fixture.hostId)} />); });
  expect(sheet()).toBeDefined();
  await press("Open Projects");
  if (api === "screen") expect(openScreen).toHaveBeenCalledExactlyOnceWith({ screenId: "projects" });
  else expect(openSurface).toHaveBeenCalledExactlyOnceWith("projects" satisfies SetupDestination);
});

it("enables specialist profiles only through the explicit setup action", async () => {
  await mount();
  await press("Next");
  expect(fixture.syncProfiles).not.toHaveBeenCalled();
  await press("Enable specialist profiles");
  expect(fixture.syncProfiles).toHaveBeenCalledExactlyOnceWith({enableSpecialists:true});
  expect(rendered()).toContain("Added 1 and updated 3 worker profiles.");
  await press("Set up worker profiles");
  expect(fixture.syncProfiles).toHaveBeenLastCalledWith({enableSpecialists:false});
});
