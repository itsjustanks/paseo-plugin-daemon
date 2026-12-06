import type { PluginClientContext, PluginSurfaceProps } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useOptionalPaseo } from "./ask";
import { Meta, SectionTitle, SPACE, TYPE } from "./kit";
import { listConnectorWorkspaces } from "./workspace-tree";

export type OpenConnectors = (workspaceId: string) => void;

export function workspaceConnectorOpener(client: PluginClientContext): OpenConnectors | undefined {
  const host = client as PluginClientContext & {
    workspaceLayout?(workspaceId: string): { open(target: { panelId: string }): unknown };
  };
  if (typeof host.workspaceLayout !== "function") return undefined;
  return id => { host.workspaceLayout!(id).open({ panelId: "daemon-link/mcp-connections" }); };
}

export function ConnectorWorkspaces({ theme, host, navigation, openConnectors }: PluginSurfaceProps & { openConnectors?: OpenConnectors }) {
  const api = useOptionalPaseo();
  const canOpen = !!(api && openConnectors && navigation?.openWorkspace);
  const workspaces = useQuery({ queryKey: ["daemon-link", host.id, "connector-workspaces"], queryFn: () => listConnectorWorkspaces(api!), enabled: canOpen });
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const rows = workspaces.data?.filter(row => (row.name + " " + row.directory).toLowerCase().includes(search.trim().toLowerCase()));
  const colors = theme.colors;
  function open(id: string) {
    setError("");
    try {
      openConnectors!(id);
      navigation!.openWorkspace({ workspaceId: id, serverId: host.id });
    } catch {
      setError("Paseo could not open this panel. Refresh the workspaces and try again.");
    }
  }
  if (!canOpen) return null;
  return <View style={{ gap: SPACE.md }}>
    <SectionTitle theme={theme} icon="Folder">Open workspace connectors</SectionTitle>
    <TextInput accessibilityLabel="Filter workspaces" placeholder="Filter by workspace or folder" placeholderTextColor={colors.foregroundMuted}
      value={search} onChangeText={setSearch} style={{ ...TYPE.body, color: colors.foreground, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: SPACE.row }} />
    {error ? <Text accessibilityRole="alert" style={{ ...TYPE.body, color: colors.foreground }}>{error}</Text> : null}
    {workspaces.isError ? <Meta theme={theme}>Could not load this host’s workspaces. Use Refresh to try again.</Meta>
      : !rows ? <Meta theme={theme}>Loading workspaces…</Meta>
      : rows.length === 0 ? <Meta theme={theme}>No matching workspaces.</Meta>
      : rows.map(row => <Pressable key={row.id} accessibilityRole="button" accessibilityLabel={"Open connectors for " + row.name} onPress={() => open(row.id)}
          style={{ minHeight: 48, paddingVertical: SPACE.sm, borderBottomWidth: 1, borderColor: colors.border }}>
          <Text style={{ ...TYPE.body, fontWeight: "600", color: colors.foreground }}>{row.name}</Text>
          <Meta theme={theme}>{row.directory}</Meta>
        </Pressable>)}
  </View>;
}
