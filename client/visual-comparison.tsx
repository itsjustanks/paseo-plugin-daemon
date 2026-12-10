import React, { useMemo, useState, type ComponentType } from "react";
import { Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useRpc, type PluginClientContext, type PluginTimelineItemProps } from "@getpaseo/plugin/client";
import * as HostUI from "@getpaseo/plugin/client/ui";
import { compareImageRpc } from "../shared/visual-compare";
import { comparisonDocument } from "../shared/visual-compare-document";
import { transformVisualComparison, visualCompareMessage, type CompareMessage } from "../shared/visual-compare-message";
import { isDarkSurface } from "./connectors/ui";
import { Button } from "./kit";

const { HtmlFrame, Markdown } = HostUI as unknown as {
  Markdown?: ComponentType<{ children: string }>;
  HtmlFrame?: ComponentType<{ html: string; height: number; autoHeight: { min: number; max: number }; onError(e: { type: string }): void }>;
};
type Props = PluginTimelineItemProps<CompareMessage>;
type Pair = Extract<CompareMessage[number], { pair: unknown }>["pair"];

function Card({ agentId, host, theme, pair }: Pick<Props, "agentId" | "host" | "theme"> & { pair: Pair }) {
  const load = useRpc(compareImageRpc);
  const query = useQuery({
    queryKey: ["daemon-link", "visual-comparison", host.id, agentId, pair.before, pair.after],
    queryFn: () => Promise.all([load({ agentId, path: pair.before }), load({ agentId, path: pair.after })]),
    staleTime: Infinity, gcTime: 15000, retry: false, refetchOnWindowFocus: false,
  });
  const dark = isDarkSurface(theme.colors.surface0);
  const html = useMemo(() => {
    if (!query.data) return undefined;
    try {
      return comparisonDocument({ title: pair.title, before: query.data[0].uri, after: query.data[1].uri, dark });
    } catch { return null; }
  }, [query.data, pair.title, dark]);
  const [failed, setFailed] = useState(false);
  if (failed || query.isError || html === null) {
    return <View>
      <Text style={{ color: theme.colors.foreground }}>{pair.title} · Could not open this comparison.</Text>
      <Button theme={theme} label="Retry comparison" onPress={() => { setFailed(false); void query.refetch(); }} />
    </View>;
  }
  if (!html || !HtmlFrame) return <Text style={{ color: theme.colors.foregroundMuted }}>Loading comparison…</Text>;
  return <HtmlFrame html={html} height={400} autoHeight={{ min: 180, max: 720 }}
    onError={e => { if (e.type === "load" || e.type === "script") setFailed(true); }} />;
}

function ComparisonMessage(props: Props) {
  return <View style={{ gap: 8 }}>{props.item.data.map((part, i) => "pair" in part
    ? <Card key={JSON.stringify([props.host.id, props.agentId, i, part.pair])} {...props} pair={part.pair} />
    : Markdown && <Markdown key={i}>{part.text}</Markdown>)}</View>;
}

export function registerVisualComparison(client: PluginClientContext) {
  if (!HtmlFrame || !Markdown || !client.addTimelineRenderer || !client.addTimelineTransformer) return () => {};
  const cleanups: Array<() => void | Promise<void>> = [];
  const cleanup = () => { for (const remove of cleanups.splice(0).reverse()) void remove(); };
  try {
    cleanups.push(client.addTimelineRenderer({ kind: "visual-comparison", version: 1,
      schema: visualCompareMessage, Component: ComparisonMessage }));
    cleanups.push(client.addTimelineTransformer({ id: "visual-comparison",
      query: { itemType: "assistant_message" }, transform: transformVisualComparison }));
  } catch { cleanup(); }
  return cleanup;
}
