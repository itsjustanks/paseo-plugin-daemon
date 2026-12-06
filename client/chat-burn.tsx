import type { PluginAgentPanelProps } from "@getpaseo/plugin/client";
import { usePaseo } from "@getpaseo/plugin/client";
import { useInfiniteQuery } from "@tanstack/react-query";
import React from "react";
import { ScrollView, Text, View } from "react-native";
import { burnReport } from "../shared/chat-burn";
import { Button, Meta, Row, SectionTitle, SPACE, TYPE } from "./kit";

type Cursor = { epoch: string; seq: number };

export function ChatBurn({ agentId, host, theme }: PluginAgentPanelProps) {
  const paseo = usePaseo();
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
  const session = query.data?.pages[0]?.session ?? [];
  const turns = query.data?.pages.flatMap(page => page.turns) ?? [];
  const body = { ...TYPE.body, color: theme.colors.foreground };
  return <ScrollView contentContainerStyle={{ padding: SPACE.card, gap: SPACE.md }}>
    <SectionTitle theme={theme} icon="Flame">Chat usage</SectionTitle>
    {query.isPending && <Meta theme={theme}>Loading provider readings…</Meta>}
    {query.isError && <Text style={body}>Paseo couldn’t read this page of the conversation.</Text>}
    {query.data && <>
      <SectionTitle theme={theme} icon="Gauge">Session</SectionTitle>
      {session.map(row => <Text key={row.label} style={body}>{row.label} · {row.value}</Text>)}
      {!session.some(row => row.label === "Cost") && <Meta theme={theme}>The provider has supplied no session cost.</Meta>}
      <SectionTitle theme={theme} icon="History">Turns</SectionTitle>
      {turns.map(turn => <View key={turn.seq} style={{ gap: SPACE.xs }}>
        <Text style={body}>{new Date(turn.timestamp).toLocaleString()}</Text>
        <Meta theme={theme}>{turn.rows.map(row => row.label + " " + row.value).join(" · ")}</Meta>
      </View>)}
      {!turns.length && <Meta theme={theme}>No turn readings in the loaded history.</Meta>}
    </>}
    <Row>
      {query.hasNextPage && <Button theme={theme} label="Load older turns" disabled={query.isFetching} onPress={() => { void query.fetchNextPage(); }} />}
      <Button theme={theme} label="Refresh usage" disabled={query.isFetching} onPress={() => { void query.refetch(); }} />
    </Row>
  </ScrollView>;
}
