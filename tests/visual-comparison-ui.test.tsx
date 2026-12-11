import React, { type ComponentType } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";
import type { PluginClientContext, PluginTimelineItemProps } from "@getpaseo/plugin/client";
import type { CompareMessage } from "../shared/visual-compare-message";

const api = vi.hoisted(() => ({
  load: vi.fn<(input: { agentId: string; path: string }) => Promise<{ uri: string }>>(),
  frame: vi.fn(() => null),
}));
vi.mock("@getpaseo/plugin/client", () => ({ useRpc: () => api.load }));
vi.mock("@getpaseo/plugin/client/ui", () => ({ HtmlFrame: api.frame, Markdown: () => null }));
vi.mock("../client/kit", () => ({ Button: () => null, SPACE: { sm: 8 } }));
vi.mock("../client/connectors/ui", () => ({ isDarkSurface: () => false }));
vi.mock("react-native", () => ({ View: "View", Text: "Text" }));
import { registerVisualComparison } from "../client/visual-comparison";
import { Button } from "../client/kit";
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

it("loads only the displayed pair, isolates host/chat caches and contains malformed images", async () => {
  type Props = PluginTimelineItemProps<CompareMessage>;
  let Row!: ComponentType<Props>;
  const dispose = vi.fn();
  const client = {
    addTimelineRenderer: ({ Component }: { Component: ComponentType<Props> }) => { Row = Component; return dispose; },
    addTimelineTransformer: () => dispose,
  };
  const cleanup = registerVisualComparison(client as unknown as PluginClientContext);
  const cache = new QueryClient();
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4HyUJAAPOAXPqi81wAAAAAElFTkSuQmCC";
  api.load.mockResolvedValue({ uri: png });
  const data = [{ pair: { title: "Sample", before: "reviews/a.png", after: "reviews/b.png" } }];
  const render = (host: string, agentId: string) => <QueryClientProvider client={cache}><Row
    theme={{ colors: { surface0: "#fff" } } as never} layout={{ compact: true, platform: "ios" }}
    host={{ id: host, label: host }} agentId={agentId} timestamp={new Date(0)}
    item={{ type: "plugin", kind: "visual-comparison", version: 1, data }} /></QueryClientProvider>;
  let tree!: ReactTestRenderer;
  try {
    await act(async () => { tree = create(render("one", "a")); });
    await vi.waitFor(() => expect(api.frame).toHaveBeenCalled());
    for (const [host, agent, total] of [["two", "a", 4], ["two", "b", 6]] as const) {
      if (agent === "b") api.load.mockResolvedValue({ uri: "invalid" });
      await act(async () => tree.update(render(host, agent)));
      await vi.waitFor(() => expect(api.load).toHaveBeenCalledTimes(total));
      expect(api.load.mock.calls.slice(-2).map(([input]) => input)).toEqual(
        ["reviews/a.png", "reviews/b.png"].map(path => ({ agentId: agent, path })));
    }
    await vi.waitFor(() => expect(tree.root.findByType(Button).props.label).toBe("Retry comparison"));
    api.load.mockResolvedValue({ uri: png });
    await act(async () => tree.root.findByType(Button).props.onPress());
    await vi.waitFor(() => expect(tree.root.findAllByType(Button)).toHaveLength(0));
  } finally {
    await act(async () => tree?.unmount());
    cache.clear();
    cleanup(); cleanup();
  }
  expect(dispose).toHaveBeenCalledTimes(2);
});
