import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vitest";
import type { PluginClientContext, PluginTimelineItemProps } from "@getpaseo/plugin/client";
import type { InspectionImagesData } from "../shared/inspection-images";
const hostUI = vi.hoisted(() => ({ Markdown: undefined as unknown }));
vi.mock("@getpaseo/plugin/client/ui", () => hostUI);
vi.mock("react-native", async () => {
  const { createElement } = await import("react");
  return Object.fromEntries(["View", "Text", "Pressable"].map((name) => [name, (props: Record<string, unknown>) => createElement(name, props, props.children as React.ReactNode)]));
});
const { inspectionImagesRow, registerInspectionImages } = await import("../client/inspection-images");
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let renderer: ReactTestRenderer | undefined;
const markdown = vi.fn(({ children }: { children: string }) => <>{children}</>);
const Row = inspectionImagesRow(markdown);
const props: PluginTimelineItemProps<InspectionImagesData> = {
  theme: { colors: { foregroundMuted: "#888" } } as never,
  layout: { compact: true, platform: "ios" }, host: { id: "host-a", label: "Host" }, agentId: "chat-a",
  timestamp: new Date(0), item: { type: "plugin", kind: "inspection-images", version: 1,
    data: { text: "\n\n![Image](file:///tmp/inspection.png)\n\n" } },
};
const button = () => renderer!.root.findByProps({ accessibilityRole: "button" });
afterEach(async () => { if (renderer) await act(async () => renderer!.unmount()); renderer = undefined; markdown.mockClear(); hostUI.Markdown = undefined; });
it("loads no images until revealed, passes exact Markdown, and collapses again", async () => {
  await act(async () => { renderer = create(<Row {...props} />); });
  expect(markdown).not.toHaveBeenCalled();
  expect(button().props.accessibilityState).toEqual({ expanded: false });
  expect(button().props.style.minHeight).toBe(44);
  await act(async () => button().props.onPress());
  expect(markdown.mock.calls.at(-1)?.[0].children).toBe(props.item.data.text);
  expect(button().props.accessibilityLabel).toBe("Hide inspection image");
  await act(async () => button().props.onPress());
  expect(renderer!.root.findAllByType(markdown)).toHaveLength(0);
});
it.each(["host", "chat", "image"])("starts collapsed when an expanded row changes %s", async (changed) => {
  await act(async () => { renderer = create(<Row {...props} />); });
  await act(async () => button().props.onPress());
  markdown.mockClear();
  const next = { ...props, ...(changed === "host" ? { host: { id: "host-b", label: "Other" } } : {}),
    ...(changed === "chat" ? { agentId: "chat-b" } : {}),
    ...(changed === "image" ? { item: { ...props.item, data: { text: props.item.data.text.replace("inspection", "other") } } } : {}) };
  await act(async () => renderer!.update(<Row {...next} />));
  expect(button().props.accessibilityState.expanded).toBe(false);
  expect(markdown).not.toHaveBeenCalled();
});
it("counts coalesced images and uses the same native surface on compact and wide layouts", async () => {
  for (const compact of [true, false]) {
    await act(async () => { renderer = create(<Row {...props} layout={{ ...props.layout, compact }} item={{ ...props.item, data: { text: props.item.data.text.repeat(2) } }} />); });
    expect(button().props.accessibilityLabel).toBe("Show inspection images (2)");
    await act(async () => renderer!.unmount()); renderer = undefined;
  }
});
it("registers renderer before transformer and cleans up once", () => {
  hostUI.Markdown = markdown;
  const removeRenderer = vi.fn(), removeTransformer = vi.fn();
  const client = { addTimelineRenderer: vi.fn(() => removeRenderer), addTimelineTransformer: vi.fn(() => removeTransformer) };
  const cleanup = registerInspectionImages(client as unknown as PluginClientContext);
  expect(client.addTimelineTransformer.mock.calls[0]).toEqual([{ id: "inspection-images", query: { itemType: "assistant_message" }, transform: expect.any(Function) }]);
  expect(client.addTimelineRenderer.mock.invocationCallOrder[0]).toBeLessThan(client.addTimelineTransformer.mock.invocationCallOrder[0]!);
  cleanup(); cleanup(); expect(removeRenderer).toHaveBeenCalledOnce(); expect(removeTransformer).toHaveBeenCalledOnce();
});
it("keeps older clients native and rolls back partial registration", () => {
  const remove = vi.fn();
  const client = { addTimelineRenderer: vi.fn(() => remove), addTimelineTransformer: vi.fn(() => { throw Error("unsupported"); }) };
  registerInspectionImages(client as unknown as PluginClientContext)();
  expect(client.addTimelineRenderer).not.toHaveBeenCalled();
  hostUI.Markdown = markdown;
  registerInspectionImages({} as PluginClientContext)();
  registerInspectionImages(client as unknown as PluginClientContext)();
  expect(remove).toHaveBeenCalledOnce();
});
