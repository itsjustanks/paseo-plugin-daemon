import { CancelButton } from "./feedback";
import { PageHeading } from "./page-heading";
import React, { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { PluginTheme } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { Button, Card, Field, Link, RADIUS, Row, SPACE, TYPE } from "./kit";
import { openExternal } from "./web";
import { recommendations, recommendedPlugins, installRecommendation, type RecommendationId } from "../shared/recommendations";

type Props = { theme: PluginTheme; compact: boolean; hostId: string; hostLabel?: string };

export function PaseoEnhancements({ theme, compact, hostLabel, browse }: Props & { browse(): void }) {
  const colors = theme.colors;
  const body = { ...TYPE.body, color: colors.foregroundMuted, lineHeight: 22 };
  return <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: compact ? SPACE.md : SPACE.section, gap: SPACE.md, width: "100%" }}>
    <PageHeading title="Enhancements" compact={compact} caption={hostLabel}
      colors={{ fg: colors.foreground, muted: colors.foregroundMuted, border: colors.border }} />
    <Card theme={theme} title="Sidebar" icon="PanelLeft" flush>
      <Text style={body}>Choose a view in Settings → Sidebar → Sidebar view. Your installed views appear there, including Tools’ “Chats” view with project filters and a workspace tree.</Text>
      <Text style={body}>Select Search to open the Command Center. In Settings → Sidebar, keep Search and Tools visible and hide the header actions you use less often.</Text>
    </Card>
    <Button theme={theme} label="Browse enhancement plugins" icon="Puzzle" onPress={browse} />
  </ScrollView>;
}

export function RecommendedPlugins({ theme, compact, hostId, hostLabel }: Props) {
  const list = useRpc(recommendedPlugins), install = useRpc(installRecommendation);
  const [search, setSearch] = useState("");
  const [review, setReview] = useState<RecommendationId | null>(null);
  const [notice, setNotice] = useState("");
  const inventory = useQuery({
    queryKey: ["daemon-link", hostId, "recommended-plugins-with-later"], queryFn: async () => recommendedPlugins.output.parse(await list({ includeLater: true })), retry: false, staleTime: 15000,
  });
  const matches = recommendations.filter(item => item.id !== "beautiful-chat" && (item.name + " " + item.detail).toLowerCase().includes(search.trim().toLowerCase()));
  const action = useMutation({
    mutationFn: (id: RecommendationId) => install({ id }),
    onSuccess: async result => {
      setReview(null);
      setNotice(`${recommendations.find(item => item.id === result.id)?.name} is ${result.state} on this host.`);
      await inventory.refetch();
    },
    onError: async () => {
      setReview(null);
      setNotice("Could not verify the installation. Check Settings → Plugins for details.");
      await inventory.refetch();
    },
  });
  const colors = theme.colors;
  const body = { ...TYPE.body, color: colors.foregroundMuted, lineHeight: 22 };
  return <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: compact ? SPACE.md : SPACE.section, gap: SPACE.md, width: "100%" }}>
    <PageHeading title="Recommended plugins" compact={compact} caption={hostLabel}
      colors={{ fg: colors.foreground, muted: colors.foregroundMuted, border: colors.border }} />
    <Field theme={theme} label="Find a plugin" placeholder="Search by name or purpose" value={search} onChangeText={setSearch} />
    <View style={{ gap: SPACE.xs }}>
      {inventory.isError && <Button theme={theme} label="Retry plugin inventory" onPress={() => void inventory.refetch()} />}
      {notice ? <Text accessibilityLiveRegion="polite" style={body}>{notice}</Text> : null}
      {matches.map(item => {
        const state = inventory.data?.find(row => row.id === item.id)?.state;
        const installing = action.isPending && action.variables === item.id;
        const status = inventory.isError ? "Inventory unavailable" : !state ? "Checking…" : state === "running" ? "Running" : state === "disabled" ? "Installed · disabled" : state === "installed" ? "Installed" : "Available";
        return <View key={item.id} style={{ paddingVertical: SPACE.row, gap: SPACE.sm, borderTopWidth: 1, borderColor: colors.border }}>
          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: SPACE.sm }}>
            <Text style={{ ...TYPE.body, fontWeight: "600", color: colors.foreground }}>{item.name}</Text>
            <Text style={{ ...TYPE.secondary, color: colors.foregroundMuted }}>{status}</Text>
          </View>
          <Text style={body}>{item.detail}</Text>
          <Row>
            <Link theme={theme} label="Registry" accessibilityLabel={`View ${item.name} in the registry`} onPress={() => { void openExternal(`https://paseo.sh/plugins/${item.source}`).catch(() => setNotice("Could not open the registry.")); }} />
            {state === "available" && !inventory.isError && review !== item.id &&
              <Button theme={theme} label="Install" accessibilityLabel={`Install ${item.name}`} disabled={action.isPending} onPress={() => { setNotice(""); setReview(item.id); }} />}
          </Row>
          {state === "available" && !inventory.isError && review === item.id &&
            <View style={{ padding: SPACE.md, borderRadius: RADIUS.control, backgroundColor: colors.surface2, gap: SPACE.sm }}>
              <Text accessibilityRole="header" style={{ ...TYPE.item, color: colors.foreground }}>Install {item.name} on {hostLabel || "this host"}?</Text>
              <Text selectable style={body}>{item.source} will run with the daemon user’s permissions.</Text>
              <Row>
                <CancelButton theme={theme} disabled={action.isPending} onPress={() => setReview(null)} />
                <Button theme={theme} primary label="Confirm install" accessibilityLabel={`Confirm install of ${item.name}`} busy={installing} onPress={() => action.mutate(item.id)} />
              </Row>
            </View>}
        </View>;
      })}
      {!matches.length && <Text style={body}>No matching plugins.</Text>}
    </View>
  </ScrollView>;
}
