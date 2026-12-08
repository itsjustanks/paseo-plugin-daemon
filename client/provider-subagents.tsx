import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Pressable, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { providerChildren, type ProviderChild } from "../shared/provider-subagents";
import type { ChatItem } from "./chat-sidebar-model";
import { indexTree } from "./workspace-tree-model";
import { treeIndent } from "./design";
import type { ViewProps } from "./sidebar-sdk";

type HostClient = Pick<PluginClientContext, "rpc"> & {
  workspaceLayout(id: string): { open(target: { panelId: string; params: Record<string,string> }): unknown };
};
const clientsKey = Symbol.for("daemon-link.sidebar.host-clients");
const scope = globalThis as typeof globalThis & { [clientsKey]?: { clients: Map<string, HostClient>; listeners: Set<() => void> } };
const { clients, listeners } = scope[clientsKey] ??= { clients: new Map(), listeners: new Set() };
const announce = () => { for (const listener of listeners) listener(); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function registerProviderNavigation(client: PluginClientContext) {
  const api = client as unknown as HostClient & { paseo?: { hosts?: { list(): Promise<{ self: { serverId: string } }> } } };
  let disposed = false, id: string | undefined;
  if (typeof api.workspaceLayout === "function" && api.paseo?.hosts) {
    void api.paseo.hosts.list().then(({ self }) => {
      if (!disposed) { id = self.serverId; clients.set(id, api); announce(); }
    }).catch(() => {});
  }
  return () => { disposed = true; if (id && clients.get(id) === api) { clients.delete(id); announce(); } };
}

export function useProviderNavigation(host: string) {
  return useSyncExternalStore(subscribe, () => clients.has(host), () => false);
}

export function providerRows(children: readonly ProviderChild[]) {
  const entries = new Map(children.map(child => [child.id, { ...child, key: child.id }]));
  const tree = indexTree(entries);
  const rows: { child: ProviderChild; depth: number }[] = [];
  const stack = (tree.get(null) ?? []).map(child => ({ child, depth: 0 })).reverse();
  while (stack.length) {
    const next = stack.pop()!;
    rows.push(next);
    const descendants = tree.get(next.child.id) ?? [];
    for (let i = descendants.length - 1; i >= 0; i--) stack.push({ child: descendants[i], depth: next.depth + 1 });
  }
  return rows;
}

export function ProviderChildren({ item, view, depth, onCount }: { item: ChatItem; view: ViewProps; depth: number; onCount?(direct: number): void }) {
  const api = clients.get(item.ref.hostId);
  const [problem, setProblem] = useState("");
  const result = useQuery({ queryKey: ["superpowers-provider-subagents", item.ref.hostId, item.workspace.id, item.ref.id],
    queryFn: async () => {
      if (!api) throw new Error("Host unavailable.");
      return (await api.rpc(providerChildren, { hostId: item.ref.hostId, agentId: item.ref.id, workspaceId: item.workspace.id })).children;
    }, staleTime: 30_000, retry: false });
  const rows = useMemo(() => result.data ? providerRows(result.data) : undefined, [result.data]);
  useEffect(() => {
    if (rows) onCount?.(rows.filter(row => row.depth === 0).length);
  }, [rows, onCount]);
  const { colors } = view.theme;
  if (result.isError) return <Pressable accessibilityRole="button" onPress={() => void result.refetch()} style={{ padding: 12 }}>
    <Text style={{ color: colors.foregroundMuted }}>Retry loading subagents</Text></Pressable>;
  if (!rows?.length) return <Text style={{ fontSize: 12, color: colors.foregroundMuted, padding: 8 }}>
    {result.isPending ? "Loading subagents…" : "No provider subagents"}</Text>;
  return <View>{rows.map(({ child, depth: level }) =>
    <Pressable key={child.id} accessibilityRole="button" accessibilityLabel={child.title + ", subagent, " + child.status}
      onPress={() => {
        try {
          if (!api) throw new Error();
          view.navigation.openWorkspace(item.workspace);
          api.workspaceLayout(item.workspace.id).open({ panelId: "paseo/subagent", params: { parentAgentId: item.ref.id, subagentId: child.id } });
          setProblem("");
        } catch { setProblem("Could not open the subagent on this host."); }
      }}
      style={({ pressed }) => ({ minHeight: 44, justifyContent: "center", paddingHorizontal: 8, paddingVertical: 6,
        marginLeft: treeIndent(depth + level + 1) - treeIndent(depth), borderLeftWidth: 1, borderColor: colors.border,
        backgroundColor: pressed ? colors.surface2 : "transparent" })}>
      <Text style={{ color: colors.foreground, fontSize: 14 }}>{child.title}</Text>
      <Text style={{ color: colors.foregroundMuted, fontSize: 12 }}>Subagent · {child.status}</Text>
    </Pressable>)}
    {!!problem && <Text accessibilityRole="alert" style={{ color: colors.statusDanger }}>{problem}</Text>}
  </View>;
}
