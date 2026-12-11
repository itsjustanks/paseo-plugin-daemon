import { CancelButton } from "./feedback";
import { ResourceTable, ResourceHeader, ResourceCells } from "./resource-table";
import { PageHeading } from "./page-heading";
import React, { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { PluginTheme } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { Button, Card, Field, Link, RADIUS, Row, SPACE, TYPE } from "./kit";
import { openExternal } from "./web";
import { AI_ROUTER } from "../shared/connectors/siblings";
import { recommendations, offeredRecommendations, supersededRecommendations, recommendedPlugins, installRecommendation, type RecommendationId } from "../shared/recommendations";

type Props = { theme: PluginTheme; compact: boolean; hostId: string; hostLabel?: string };

export function PaseoEnhancements({ theme, compact, hostLabel, browse }: Props & { browse(): void }) {
  const colors = theme.colors;
  const body = { ...TYPE.body, color: colors.foregroundMuted, lineHeight: 22 };
  return <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: compact ? SPACE.md : SPACE.section, gap: SPACE.md, width: "100%" }}>
    <PageHeading title="Enhancements" compact={compact} caption={hostLabel}
      colors={{ fg: colors.foreground, muted: colors.foregroundMuted, border: colors.border }} />
    <Card theme={theme} title="Sidebar" icon="PanelLeft" flush>
      <Text style={body}>Choose Chats in Settings → Sidebar → Sidebar view. Use Group chats in the Chats header to organise workspaces by activity, project or status.</Text>
      <Text style={body}>Change visible shortcuts in Settings → Sidebar → Header. Select Search to open the Command Center.</Text>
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
    queryKey: ["daemon-link", hostId, "recommended-plugins-with-router-and-later"], queryFn: async () => recommendedPlugins.output.parse(await list({ includeLater: true, includeAiRouter: true })), retry: false, staleTime: 15000,
  });
  const matches = offeredRecommendations.filter(item => (item.name + " " + item.detail).toLowerCase().includes(search.trim().toLowerCase()));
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
    <Field theme={theme} fullWidth clearLabel="Clear recommended plugin search" label="Find a plugin" placeholder="Search by name or purpose" value={search} onChangeText={setSearch} />
    <View style={{ gap: SPACE.xs }}>
      {inventory.isError && <Button theme={theme} label="Retry plugin inventory" onPress={() => void inventory.refetch()} />}
      {notice ? <Text accessibilityLiveRegion="polite" style={body}>{notice}</Text> : null}
      <Text style={body}>Inventory and installations apply only to {hostLabel || "this host"}. A plugin running here does not establish parity on another computer.</Text>
      <ResourceTable compact={compact} theme={theme} header={narrow => <ResourceHeader theme={theme} compact={narrow} columns={recommendationColumns} />}>
      {narrow => matches.map(item => {
        const state = inventory.data?.find(row => row.id === item.id)?.state;
        const installing = action.isPending && action.variables === item.id;
        const status = inventory.isError ? "Inventory unavailable" : !state ? inventory.isPending ? "Checking…" : "Not reported" : state === "running" ? "Running" : state === "disabled" ? "Installed · disabled" : state === "installed" ? "Installed" : "Available";
        return <View key={item.id} style={{ paddingVertical: SPACE.row, gap: SPACE.sm, borderTopWidth: 1, borderColor: colors.border }}>
          <ResourceCells theme={theme} compact={narrow} columns={recommendationColumns} cells={{
            plugin:<View style={{gap:SPACE.xs}}><Text style={{...TYPE.item,color:colors.foreground}}>{item.name}</Text><Text style={body}>{item.detail}</Text></View>,
            status:<Text style={{...TYPE.secondary,color:colors.foregroundMuted}}>{status}</Text>,
          }} />
          <Row>
            <Link theme={theme} label={item.id === AI_ROUTER.id ? "Repository" : "Registry"} accessibilityLabel={item.id === AI_ROUTER.id ? `View ${item.name} repository` : `View ${item.name} in the registry`} onPress={() => { void openExternal(item.id === AI_ROUTER.id ? AI_ROUTER.repoUrl : `https://paseo.sh/plugins/${item.source}`).catch(() => setNotice("Could not open the plugin source.")); }} />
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
      })}</ResourceTable>
      <View style={{gap:SPACE.sm,paddingVertical:SPACE.row}}><Text accessibilityRole="header" style={{...TYPE.section,color:colors.foreground}}>Built-in overlap and optional alternatives</Text>
        {Object.entries(supersededRecommendations).map(([id,note]) => {
          const state = inventory.data?.find(row => row.id === id)?.state;
          const status = inventory.isError ? "Inventory unavailable" : !state ? inventory.isPending ? "Checking…" : "Not reported" : state === "available" ? "Not installed" : state === "running" ? "Running" : state === "disabled" ? "Installed · disabled" : "Installed";
          return <Text key={id} style={body}>{recommendations.find(item => item.id === id)?.name} · {status} on {hostLabel || "this host"}. {note}</Text>;
        })}
      </View>
      {!matches.length && <Text style={body}>No matching plugins.</Text>}
    </View>
  </ScrollView>;
}

const recommendationColumns = [{id:"plugin",label:"Plugin",weight:3},{id:"status",label:"On this host",weight:1}] as const;
