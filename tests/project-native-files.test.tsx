import React from "react";
import { act, create } from "react-test-renderer";
import { expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ layout: { open: vi.fn(), explorer: { show: vi.fn() } }, hook: vi.fn() }));
vi.mock("@getpaseo/plugin/client", () => ({ useWorkspaceLayout: mocks.hook }));
vi.mock("../client/kit", () => ({ Button: (props: object) => React.createElement("Button", props) }));
const { NativeProjectFiles } = await import("../client/explorer/native-files");
it("opens the public native file tree at the relative path before navigating to the workspace", async () => {
  mocks.hook.mockReturnValue(mocks.layout);
  const navigate = vi.fn(), report = vi.fn();
  let ui: any;
  await act(async () => { ui = create(<NativeProjectFiles theme={{} as any} workspaceId="workspace-one" reveal="src/file.ts" navigate={navigate} report={report} />); });
  await act(async () => ui.root.findByType("Button").props.onPress());
  expect(mocks.hook).toHaveBeenCalledWith("workspace-one");
  expect(mocks.layout.open).toHaveBeenCalledWith({ panelId: "paseo/files", params: { reveal: "src/file.ts" } }, { placement: { type: "explorer" } });
  expect(mocks.layout.explorer.show).toHaveBeenCalled(); expect(navigate).toHaveBeenCalledOnce();
  mocks.layout.open.mockImplementationOnce(() => { throw new Error("Unavailable"); });
  await act(async () => ui.root.findByType("Button").props.onPress());
  expect(report).toHaveBeenCalledWith("Unavailable"); expect(navigate).toHaveBeenCalledOnce();
  await act(async () => ui.unmount());
});
it("renders nothing when the host lacks layout methods", async () => {
  mocks.hook.mockReturnValue({}); let ui: any;
  await act(async () => { ui = create(<NativeProjectFiles theme={{} as any} workspaceId="one" reveal="" navigate={vi.fn()} report={vi.fn()} />); });
  expect(ui.toJSON()).toBeNull(); await act(async () => ui.unmount());
});
