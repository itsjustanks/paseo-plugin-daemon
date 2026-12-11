import React, { useState } from "react";
import { Linking, Platform, Pressable, ScrollView, Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { recommendedPlugins } from "../shared/recommendations";
import { Button, HostIcon, Meta, SPACE, TYPE } from "./kit";
import { PageHeading } from "./page-heading";

import { AccountCapacity } from "./account-capacity";
import { subscriptionOwner, setSubscriptionOwner } from "../shared/subscription-accounts";
import { zeroSubPath } from "../shared/zerosub-links";

export function ZeroSub({ theme, compact, hostId, hostLabel, browse }: {
  theme: PluginTheme; compact: boolean; hostId: string; hostLabel?: string; browse(): void;
}) {
  const list = useRpc(recommendedPlugins);
  const inventory = useQuery({ queryKey: ["daemon-link", hostId, "recommended-plugins"], queryFn: async () => recommendedPlugins.output.parse(await list({})), retry: false, staleTime: 15000 });
  const installation = Array.isArray(inventory.data) ? inventory.data.find(row => row?.id === "zerosub") : undefined;
  const ownerRpc = useRpc(subscriptionOwner);
  const setOwner = useRpc(setSubscriptionOwner);
  const owner = useQuery({ queryKey: ["daemon-link", hostId, "subscription-owner"], queryFn: () => ownerRpc({}), staleTime: 0, retry: false });
  const [saving, setSaving] = useState(false);
  const mode = owner.data?.mode;
  async function configure(enabled: boolean) {
    setSaving(true);
    setError("");
    try { await setOwner({ enabled }); await owner.refetch(); }
    catch { setError("Could not change account ownership. Check this host’s plugin settings."); }
    finally { setSaving(false); }
  }
  const state = installation?.state;
  const [error, setError] = useState("");
  const colors = theme.colors;
  return <ScrollView contentContainerStyle={{ padding: compact ? SPACE.md : SPACE.section, gap: SPACE.md }}>
    <PageHeading title="Subscription accounts" compact={compact} caption={hostLabel} colors={{ fg: colors.foreground, muted: colors.foregroundMuted, border: colors.border }} />
    <AccountCapacity theme={theme} hostId={hostId} />
    <Text accessibilityRole="header" style={{ ...TYPE.section, color: colors.foreground }}>Account manager</Text>
    {mode === "off" && <>
      <Meta theme={theme}>Manage sign-ins, account selection and quota switching on this host with Superpowers. Existing subscription homes are reused. Review switching preferences after activation.</Meta>
      <Button theme={theme} label="Enable built-in accounts" disabled={saving} onPress={() => void configure(true)} />
    </>}
    {mode === "pending" && <Meta theme={theme}>Reload Superpowers in Paseo’s plugin settings to activate account controls.</Meta>}
    {mode === "embedded" && <Meta theme={theme}>Superpowers manages this host’s accounts. Use the Account control or /account in a chat.</Meta>}
    {mode === "standalone" && <Meta theme={theme}>Standalone ZeroSub manages these accounts. To switch, disable ZeroSub in Paseo’s plugin settings, then enable built-in accounts here.</Meta>}
    {(mode === "unavailable" || owner.isError) && <Meta theme={theme}>Account ownership could not be verified on this host.</Meta>}
    {owner.data?.requested && <Button theme={theme} label="Turn off built-in accounts" disabled={saving} onPress={() => void configure(false)} />}
    {inventory.isError && <View style={{ gap: SPACE.sm }}>
      <Meta theme={theme}>{installation ? "Showing the last known plugin status." : "Plugin inventory is unavailable. You can still open ZeroSub on this host."}</Meta>
      <Button theme={theme} label="Retry plugin inventory" disabled={inventory.isFetching} onPress={() => void inventory.refetch({ cancelRefetch: false })} />
    </View>}
    {mode === "embedded" || state === "running" ? <>
      <View style={{ backgroundColor: colors.surface1, borderRadius: 10, borderWidth: 1, borderColor: colors.border }}>
        {(["accounts", "preferences"] as const).map(destination => {
          const accounts = destination === "accounts", path = zeroSubPath(hostId, destination, mode === "embedded" ? "daemon-link" : installation?.installedId);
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

    </> : mode === "off" || mode === "pending" ? null : state === "available" ? <Button theme={theme} label="Find ZeroSub in recommended plugins" onPress={browse} /> :
      <Meta theme={theme}>{!inventory.data ? "Checking this host…" : state === "disabled" ? "Enable ZeroSub in this host’s plugin settings to open its accounts and preferences." : "ZeroSub is unavailable. Check this host’s plugin settings."}</Meta>}
    {error ? <Text accessibilityRole="alert" style={{ ...TYPE.secondary, color: colors.foreground }}>{error}</Text> : null}
  </ScrollView>;
}
