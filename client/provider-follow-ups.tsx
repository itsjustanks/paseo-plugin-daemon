import type { PluginTheme } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import React, { useState } from "react";
import { Linking, Platform, Pressable, Text, View } from "react-native";
import { recommendedPlugins } from "../shared/recommendations";
import { useCopy } from "./feedback";
import { Accordion, AccordionItem, Button, ItemTitle, Meta, SPACE, TYPE } from "./kit";

type Props = { theme: PluginTheme; hostId: string; go(tab: "recommended" | "zerosub"): void };
export function ProviderFollowUps({ compact, ...props }: Props & { compact: boolean }) {
  return <Accordion theme={props.theme}><AccordionItem theme={props.theme} compact={compact} icon="Clock"
    title="Scheduled follow-ups" summary="Account switching, quota resets and timed messages">
    <Actions {...props} />
  </AccordionItem></Accordion>;
}

function Actions({ theme, hostId, go }: Props) {
  const list = useRpc(recommendedPlugins);
  const plugins = useQuery({ queryKey: ["daemon-link", hostId, "recommended-plugins-with-later"],
    queryFn: async () => recommendedPlugins.output.parse(await list({ includeLater: true })), staleTime: 15000, retry: false });
  const copy = useCopy();
  const [linkError, setLinkError] = useState(false);
  const auto = plugins.data?.find(p => p.id === "usage-auto-resume");
  const later = plugins.data?.find(p => p.id === "paseo-plugin-later");
  const path = `/h/${encodeURIComponent(hostId)}/plugin/${encodeURIComponent(auto?.installedId ?? "usage-auto-resume")}/surface/scheduled`;
  return <View style={{ gap: SPACE.md }}>
    <View style={{ gap: SPACE.xs }}>
      <ItemTitle theme={theme}>Switch accounts at a limit</ItemTitle>
      <Meta theme={theme}>ZeroSub can continue Claude in place. Codex continues in the destination account’s tab in the same workspace. Choose Automatic switching and Keep going after a switch in preferences.</Meta>
      <Button theme={theme} label="Manage subscription accounts" onPress={() => go("zerosub")} />
    </View>
    {plugins.isPending && <Meta theme={theme}>Checking scheduling plugins…</Meta>}
    {plugins.isError && <Button theme={theme} label="Retry scheduling plugins" disabled={plugins.isFetching} onPress={() => void plugins.refetch({ cancelRefetch: false })} />}
    {auto?.state === "running" && <View style={{ gap: SPACE.xs }}>
      <ItemTitle theme={theme}>After quota resets</ItemTitle>
      <Meta theme={theme}>Review Auto Resume’s reservations before scheduling another continuation for the same work.</Meta>
      <Pressable accessibilityRole="link" accessibilityLabel="Open Auto Resume" style={{ minHeight: 44, justifyContent: "center" }}
        {...(Platform?.OS === "web" ? { href: path } : { onPress: async () => {
          try { await Linking.openURL(`paseo:/${path}`); } catch { setLinkError(true); }
        } })}><Text style={{ ...TYPE.control, color: theme.colors.foreground }}>Open Auto Resume →</Text></Pressable>
      {linkError && <Meta theme={theme}>Open Auto Resume in this host’s Command Center.</Meta>}
    </View>}
    {later?.state === "running" && <View style={{ gap: SPACE.xs }}>
      <ItemTitle theme={theme}>Send a message later</ItemTitle>
      <Meta theme={theme}>Paste this in the target chat and edit the delay and message. You can cancel from the Scheduled row. A message due during a turn will steer that turn.</Meta>
      <Text selectable style={{ ...TYPE.mono, color: theme.colors.foreground }}>/later 16m continue</Text>
      <Button theme={theme} label="Copy Later command" onPress={() => void copy("/later 16m continue", "Later command copied")} />
    </View>}
    {later?.state === "disabled" && <Meta theme={theme}>Later is disabled on this host. Enable it in host plugin settings to schedule a message.</Meta>}
    {plugins.data && (auto?.state === "available" || later?.state === "available") &&
      <Button theme={theme} label="Browse scheduling plugins" onPress={() => go("recommended")} />}
  </View>;
}
