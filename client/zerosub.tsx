import React, { useState } from "react";
import { Linking, Platform, Pressable, ScrollView, Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { recommendedPlugins } from "../shared/recommendations";
import { Button, HostIcon, Meta, SPACE, TYPE } from "./kit";
import { PageHeading } from "./page-heading";

import { AccountCapacity } from "./account-capacity";
import { zeroSubPath } from "../shared/zerosub-links";

export function ZeroSub({ theme, compact, hostId, hostLabel, browse }: {
  theme: PluginTheme; compact: boolean; hostId: string; hostLabel?: string; browse(): void;
}) {
  const list = useRpc(recommendedPlugins);
  const inventory = useQuery({ queryKey: ["daemon-link", hostId, "provider-routing-inventory"], queryFn: async () => recommendedPlugins.output.parse(await list({ includeAiRouter: true })), retry: false, staleTime: 15000 });
  const installation = Array.isArray(inventory.data) ? inventory.data.find(row => row?.id === "zerosub") : undefined;
  const state = installation?.state;
  const router = inventory.data?.find(row => row.id === "ai-router");
  const routerPath = `/h/${encodeURIComponent(hostId)}/plugin/${encodeURIComponent(router?.installedId || "ai-router")}/surface/ai-router`;
  const [error, setError] = useState("");
  const colors = theme.colors;
  return <ScrollView contentContainerStyle={{ padding: compact ? SPACE.md : SPACE.section, gap: SPACE.md }}>
    <PageHeading title="Subscription accounts" compact={compact} caption={hostLabel} colors={{ fg: colors.foreground, muted: colors.foregroundMuted, border: colors.border }} />
    <AccountCapacity theme={theme} hostId={hostId} />
    <Text accessibilityRole="header" style={{ ...TYPE.section, color: colors.foreground }}>Native subscriptions</Text>
    {inventory.isError && <View style={{ gap: SPACE.sm }}>
      <Meta theme={theme}>{installation ? "Showing the last known plugin status." : "Plugin inventory is unavailable. You can still open ZeroSub on this host."}</Meta>
      <Button theme={theme} label="Retry plugin inventory" disabled={inventory.isFetching} onPress={() => void inventory.refetch({ cancelRefetch: false })} />
    </View>}
    {state === "running" || (!installation && inventory.isError) ? <>
      <View style={{ backgroundColor: colors.surface1, borderRadius: 10, borderWidth: 1, borderColor: colors.border }}>
        {(["accounts", "preferences"] as const).map(destination => {
          const accounts = destination === "accounts", path = zeroSubPath(hostId, destination, installation?.installedId);
          const label = accounts ? "Provider accounts" : "Switching preferences";
          // A same-client link on web/Electron, or Paseo’s registered scheme on native.
          const link = Platform?.OS === "web" ? { href: path } : { onPress: async () => {
            setError("");
            try { await Linking.openURL(`paseo:/${path}`); } catch { setError("Open ZeroSub in this host’s plugin settings."); }
          } };
          return <Pressable key={destination} accessibilityRole="link" accessibilityLabel={label} {...link}
            style={({ pressed }) => ({ minHeight: 64, flexDirection: "row", alignItems: "center", gap: SPACE.row, padding: SPACE.md, backgroundColor: pressed ? colors.surface2 : "transparent", borderTopWidth: accounts ? 0 : 1, borderColor: colors.border })}>
            {HostIcon && <HostIcon name={accounts ? "Users" : "SlidersHorizontal"} size={18} color={colors.foregroundMuted} />}
            <View style={{ flex: 1, gap: SPACE.xs }}><Text style={{ ...TYPE.item, color: colors.foreground }}>{label}</Text>
              <Meta theme={theme}>{accounts ? "View accounts, sign in and choose defaults" : "Manage limits, automatic switching and follow-ups"}</Meta></View>
            {HostIcon && <HostIcon name="ChevronRight" size={16} color={colors.foregroundMuted} />}
          </Pressable>;
        })}
      </View>
      <Meta theme={theme}>ZeroSub manages this host’s signed-in accounts. Its per-account proxy controls the network connection.</Meta>
    </> : state === "available" ? <Button theme={theme} label="Find ZeroSub in recommended plugins" onPress={browse} /> :
      <Meta theme={theme}>{!inventory.data ? "Checking this host…" : state === "disabled" ? "Enable ZeroSub in this host’s plugin settings to open its accounts and preferences." : "ZeroSub is unavailable. Check this host’s plugin settings."}</Meta>}
    <Text accessibilityRole="header" style={{ ...TYPE.section, color: colors.foreground }}>Optional AI Router</Text>
    <Meta theme={theme}>Keep your usual Claude or Codex model for native subscriptions. On a configured host, use Allow paid Vercel fallback beside the model picker in an idle chat to route that chat through OmniRoute. Its subscription pool is managed separately.</Meta>
    {router?.state === "running" ? <Pressable accessibilityRole="link"
      accessibilityLabel="Open AI Router" {...(Platform?.OS === "web" ? { href: routerPath } : {
        onPress: () => { void Linking.openURL(`paseo:/${routerPath}`).catch(() => setError("Open AI Router in this host’s plugin settings.")); }
      })} style={{ minHeight: 44, justifyContent: "center" }}>
      <Text style={{ ...TYPE.item, color: colors.foreground }}>Open AI Router ›</Text>
    </Pressable> : router?.state === "available" ? <Button theme={theme} label="Find AI Router in recommended plugins" onPress={browse} /> :
      <Meta theme={theme}>{router?.state === "disabled" ? "Enable AI Router in this host’s plugin settings." : router?.state === "installed" ? "AI Router is installed. Check its status in this host’s plugin settings." : inventory.isPending ? "Checking this host…" : "Router availability was not reported by this host."}</Meta>}
    {error ? <Text accessibilityRole="alert" style={{ ...TYPE.secondary, color: colors.foreground }}>{error}</Text> : null}
  </ScrollView>;
}
