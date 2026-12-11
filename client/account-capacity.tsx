import React, { useState } from "react";
import { Text, View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { useQuery } from "@tanstack/react-query";
import { subscriptionQuotas } from "../shared/subscription-accounts";
import { Button, Meta, SPACE, TYPE } from "./kit";

export function AccountCapacity({ theme, hostId }: { theme: PluginTheme; hostId: string }) {
  const rpc = useRpc(subscriptionQuotas);
  const query = useQuery({ queryKey: ["daemon-link", hostId, "subscription-quotas"], queryFn: () => rpc({}), retry: false, staleTime: 30_000 });
  const [expanded, setExpanded] = useState(false);
  const accounts = query.data?.accounts ?? [];
  return <View style={{ gap: SPACE.sm }}>
    <Text accessibilityRole="header" style={{ ...TYPE.section, color: theme.colors.foreground }}>Account capacity</Text>
    <Meta theme={theme}>Quota windows reported by this Paseo host.</Meta>
    {query.isError && <Meta theme={theme}>Usage is unavailable on this host.</Meta>}
    {!query.data && query.isLoading && <Meta theme={theme}>Loading accounts…</Meta>}
    {query.data && !accounts.length && <Meta theme={theme}>No account reports available yet.</Meta>}
    {(expanded ? accounts : accounts.slice(0, 4)).map(a => <View key={a.id} style={{ gap: SPACE.xs, paddingVertical: SPACE.sm, borderBottomWidth: 1, borderColor: theme.colors.border }}>
      <Text style={{ ...TYPE.item, color: theme.colors.foreground }}>{a.label}</Text>
      {a.label !== a.source && <Meta theme={theme}>{a.source}</Meta>}
      {a.status !== "available" || !a.windows.length ? <Meta theme={theme}>{a.status === "error" ? "Reading failed" : "No quota window reported"}</Meta> :
        a.windows.map((w, i) => <Meta key={i} theme={theme}>{w.label} · {w.remainingPct == null ? "Remaining quota unknown" : Math.round(w.remainingPct) + "% left"}{w.resetsAt ? " · Resets " + new Date(w.resetsAt).toLocaleString() : ""}</Meta>)}
    </View>)}
    {accounts.length > 4 && <Button theme={theme} label={expanded ? "Show fewer accounts" : "Show all " + accounts.length + " accounts"} onPress={() => setExpanded(!expanded)} />}
    <Button theme={theme} label="Refresh reports" disabled={query.isFetching} onPress={() => void query.refetch()} />
  </View>;
}
