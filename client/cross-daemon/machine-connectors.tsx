import React, { useState } from "react";
import { View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { useQueries } from "@tanstack/react-query";
import { Button, Field, ItemTitle, Meta, SPACE } from "../kit";
import { safeCrossDaemonText } from "../../shared/cross-daemon/privacy";
import type { CrossDaemonHostSummary } from "./hosts.client";
import type { DaemonReading } from "./readings.client";
import { daemonRequest } from "./requests.client";

export function MachineConnectors({ theme, hosts, daemons }: {
  theme: PluginTheme; hosts: readonly CrossDaemonHostSummary[]; daemons: readonly DaemonReading[];
}) {
  const [filter, setFilter] = useState("");
  const queries = useQueries({ queries: hosts.map(host => {
    const port = daemons.find(daemon => daemon.serverId === host.serverId)?.port;
    return {
      queryKey: ["tools-connector-names", host.serverId],
      enabled: host.status === "online" && !!port?.connectorNames,
      queryFn: () => daemonRequest(port!, "connectorNames", () => port!.connectorNames!()),
      staleTime: 30_000, retry: false,
    };
  }) });
  const inventories = hosts.map((host, index) => {
    const query = queries[index]!;
    const available = host.status === "online" && daemons.some(d => d.serverId === host.serverId && d.port.connectorNames);
    return { label: safeCrossDaemonText(host.label), names: available && !query.isError && query.data ? new Set(query.data) : null };
  });
  const names = [...new Set(inventories.flatMap(host => host.names ? [...host.names] : []))].sort();
  const matching = names.filter(name => name.toLowerCase().includes(filter.trim().toLowerCase()));
  return <View style={{ gap: SPACE.sm }}>
    <Meta theme={theme}>User-level MCPs found in each computer’s AI app settings. Projects can add their own.</Meta>
    <Field theme={theme} label="Filter connectors" placeholder="Connector name" value={filter} onChangeText={setFilter} />
    {inventories.map((host, i) => <Meta key={hosts[i]!.serverId} theme={theme}>{host.label} · {host.names ? host.names.size + " found" : queries[i]?.isFetching ? "Checking…" : "Unavailable"}</Meta>)}
    {matching.map(name => <View key={name} style={{ paddingVertical: SPACE.sm, gap: SPACE.xs, borderBottomWidth: 1, borderColor: theme.colors.border }}>
      <ItemTitle theme={theme}>{safeCrossDaemonText(name)}</ItemTitle>
      {inventories.map((host, i) => <Meta key={hosts[i]!.serverId} theme={theme}>{host.label} · {host.names === null ? "Unknown" : host.names.has(name) ? "Configured" : "Not found"}</Meta>)}
    </View>)}
    {!matching.length && <Meta theme={theme}>{names.length ? "No matching connectors." : "No names in the available results."}</Meta>}
    <Button theme={theme} label="Refresh comparison" disabled={queries.some(q => q.isFetching)} onPress={() => {
      hosts.forEach((host, i) => {
        if (host.status === "online" && daemons.some(d => d.serverId === host.serverId && d.port.connectorNames)) void queries[i]!.refetch();
      });
    }} />
  </View>;
}
