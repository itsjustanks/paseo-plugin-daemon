import { ProviderFollowUps } from "./provider-follow-ups";
import { useSettings } from "@getpaseo/plugin/client";
import { budgetNotice, chatBudgets } from "../shared/chat-budget";
import React, { useState } from "react";
import { Text, View } from "react-native";
import { useInfiniteQuery } from "@tanstack/react-query";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { formatUsd, meteredTotal, sessionUsage } from "../shared/chat-burn";
import { useOptionalPaseo } from "./ask";
import { Button, Field, ItemTitle, Meta, RADIUS, Row, SPACE, TYPE } from "./kit";

export function HostUsage({ host, theme, layout, navigation, go }: PluginSurfaceProps & { go(tab: "recommended" | "zerosub"): void }) {
  const api = useOptionalPaseo();
  const budgets = useSettings(chatBudgets);
  const [search, setSearch] = useState("");
  const query = useInfiniteQuery({
    queryKey: ["daemon-link", host.id, "session-usage"],
    initialPageParam: undefined as string | undefined,
    enabled: !!api, retry: false, staleTime: 30_000,
    queryFn: async ({ pageParam }) => {
      const page = await api!.agents.list({ filter: { includeArchived: true }, page: { cursor: pageParam, limit: 50 } });
      return {
        entries: page.entries.map(({ agent }) => ({
          id: agent.id, title: agent.title || agent.provider + " chat", provider: agent.provider,
          ...sessionUsage("sessionMetrics" in agent ? agent.sessionMetrics : undefined),
        })),
        next: page.pageInfo.hasMore ? page.pageInfo.nextCursor : null,
      };
    },
    getNextPageParam: (page, _pages, _last, seen) => page.next && !seen.includes(page.next) ? page.next : undefined,
  });
  const entries = query.data?.pages.flatMap(page => page.entries) ?? [];
  const chats = [...new Map(entries.map(chat => [chat.id, chat])).values()]
    .filter(chat => (chat.title + " " + chat.provider).toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => (b.dollars ?? -1) - (a.dollars ?? -1) || a.title.localeCompare(b.title));
  const total = meteredTotal(chats);
  return <View style={{ gap: SPACE.row }}>
    <ProviderFollowUps hostId={host.id} theme={theme} compact={layout.compact} go={go} />
    {query.data && <View style={{ backgroundColor: theme.colors.surface1, borderColor: theme.colors.border, borderWidth: 1,
      borderRadius: RADIUS.card, padding: SPACE.card, gap: SPACE.xs }}>
      <Text style={{ ...TYPE.secondary, color: theme.colors.foregroundMuted }}>Reported cost</Text>
      <Text style={{ ...(total.priced ? TYPE.figure : TYPE.section), color: theme.colors.foreground, fontVariant: ["tabular-nums"] }}>
        {total.priced ? formatUsd(total.dollars) : "No numeric costs reported"}
      </Text>
      <Meta theme={theme}>{total.priced} of {chats.length} matching loaded chats report a numeric session cost. Totals use rounded provider readings.</Meta>
    </View>}
    <Field theme={theme} label="Filter chats" clearLabel="Clear chat filter" value={search} onChangeText={setSearch} placeholder="Chat name or provider" />
    {!api ? <Meta theme={theme}>This client cannot list chats.</Meta> : query.isLoading ? <Meta theme={theme}>Reading session totals…</Meta> : null}
    {query.isError && <Meta theme={theme}>Could not read this page of chats. Refresh to try again.</Meta>}
    {query.data && <>
      {chats.map(chat => <View key={chat.id} style={{ paddingVertical: SPACE.row, borderBottomWidth: 1, borderColor: theme.colors.border,
        alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: SPACE.row }}>
        <View style={{ flex: 1, minWidth: 100, gap: SPACE.xs }}>
          <ItemTitle theme={theme}>{chat.title}</ItemTitle>
          <Meta theme={theme}>{[chat.provider, chat.tokens && chat.tokens + " tokens",
            budgets.status === "ready" && budgetNotice(budgets.values.limits[chat.id], chat.dollars)].filter(Boolean).join(" · ")}</Meta>
        </View>
        <Text style={{ ...TYPE.secondary, color: chat.value ? theme.colors.foreground : theme.colors.foregroundMuted,
          textAlign: "right", maxWidth: layout.compact ? "45%" : "35%", fontVariant: ["tabular-nums"] }}>{chat.value ?? "Cost unavailable"}</Text>
        {navigation?.openAgent && <Button theme={theme} label="Open chat" accessibilityLabel={"Open " + chat.title} onPress={() => navigation.openAgent!({ agentId: chat.id, serverId: host.id })} />}
      </View>)}
      {!chats.length && <Meta theme={theme}>No matching chats in these pages.</Meta>}
    </>}
    <Row>
      {query.hasNextPage && <Button theme={theme} label="Load more chats" disabled={query.isFetching} onPress={() => { void query.fetchNextPage(); }} />}
      {api && <Button theme={theme} label="Refresh usage" disabled={query.isFetching} onPress={() => { void query.refetch(); }} />}
    </Row>
  </View>;
}
