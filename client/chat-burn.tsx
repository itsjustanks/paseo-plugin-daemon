import type { PluginAgentPanelProps } from "@getpaseo/plugin/client";
import { ChatBudget } from "./chat-budget";
import { useAgent, usePaseo } from "@getpaseo/plugin/client";
import { useInfiniteQuery } from "@tanstack/react-query";
import React, { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { burnReport, formatUsd, meteredTotal, sessionUsage, turnsInRange, type BurnRange } from "../shared/chat-burn";
import { Button, Meta, Row, SectionTitle, SPACE, TYPE } from "./kit";

type Cursor = { epoch: string; seq: number };

export function ChatBurn({ agentId, host, theme }: PluginAgentPanelProps) {
  const paseo = usePaseo();
  const liveMetrics = useAgent(agentId, agent => "sessionMetrics" in agent ? agent.sessionMetrics : undefined);
  const [range, setRange] = useState<BurnRange>("All loaded");
  const query = useInfiniteQuery({
    queryKey: ["daemon-link", host.id, "chat-burn", agentId],
    initialPageParam: null as Cursor | null,
    queryFn: async ({ pageParam }) => {
      const timeline = paseo.agents.ref(agentId).timeline;
      const page = await timeline.refetch(pageParam
        ? { direction: "before", cursor: pageParam, projection: "projected", limit: 100 }
        : { direction: "tail", projection: "projected", limit: 100 });
      const next = page.hasOlder && page.startCursor && page.startCursor.seq !== pageParam?.seq ? page.startCursor : null;
      return { ...burnReport(page), next };
    },
    getNextPageParam: page => page.next ?? undefined,
    staleTime: 30_000, retry: false,
  });
  const session = liveMetrics ? burnReport({ agent: { sessionMetrics: liveMetrics }, entries: [] }).session : query.data?.pages[0]?.session ?? [];
  const loaded = query.data?.pages.flatMap(page => page.turns) ?? [];
  const turns = turnsInRange([...new Map(loaded.map(turn => [turn.seq, turn])).values()], range, new Date());
  const total = meteredTotal(turns.map(turn => sessionUsage(turn.rows)));
  const body = { ...TYPE.body, color: theme.colors.foreground };
  return <ScrollView contentContainerStyle={{ padding: SPACE.card, gap: SPACE.md }}>
    <SectionTitle theme={theme} icon="Flame">Chat usage</SectionTitle>
    <ChatBudget key={host.id + ":" + agentId} theme={theme} agentId={agentId} dollars={sessionUsage(session).dollars} />
    {query.isPending && <Meta theme={theme}>Loading provider readings…</Meta>}
    {query.isError && <Text style={body}>Paseo couldn’t read this page of the conversation.</Text>}
    {query.data && <>
      <SectionTitle theme={theme} icon="Gauge">Session</SectionTitle>
      {session.map(row => <Text key={row.label} style={body}>{row.label} · {row.value}</Text>)}
      {!session.some(row => row.label === "Cost") && <Meta theme={theme}>The provider has supplied no session cost.</Meta>}
      <SectionTitle theme={theme} icon="History">Turns</SectionTitle>
      <Row>{(["All loaded", "Today", "7 days", "30 days"] as const).map(option => <Button key={option} theme={theme}
        label={option} primary={option === range} disabled={option === range} onPress={() => setRange(option)} />)}</Row>
      {total.priced > 0 && <Meta theme={theme}>{formatUsd(total.dollars)} across {total.priced} of {turns.length} loaded turns with a numeric cost.</Meta>}
      {turns.map(turn => <View key={turn.seq} style={{ gap: SPACE.xs }}>
        <Text style={body}>{new Date(turn.timestamp).toLocaleString()}</Text>
        <Meta theme={theme}>{turn.rows.map(row => row.label + " " + row.value).join(" · ")}</Meta>
      </View>)}
      {!turns.length && <Meta theme={theme}>No turn readings in this range of the loaded history.</Meta>}
    </>}
    <Row>
      {query.hasNextPage && <Button theme={theme} label="Load older turns" disabled={query.isFetching} onPress={() => { void query.fetchNextPage(); }} />}
      <Button theme={theme} label="Refresh usage" disabled={query.isFetching} onPress={() => { void query.refetch(); }} />
    </Row>
  </ScrollView>;
}
