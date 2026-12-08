import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import type { PluginClientContext } from "@getpaseo/plugin/client";
import { providerChildren, renameChat, type ProviderChild } from "../shared/provider-subagents";
import type { ChatItem } from "./chat-sidebar-model";
import { indexTree } from "./workspace-tree-model";
import { Icon } from "@getpaseo/plugin/client/react-native";
import { ChatContextMenu, type FocusTarget, type MenuAnchor } from "./chat-context-menu";
import { copyToClipboard } from "./feedback";
import { chatIndent } from "./design";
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

export async function renameNativeChat(item: ChatItem, title: string) {
  const client = clients.get(item.ref.hostId);
  if (!client || item.workspace.hostId !== item.ref.hostId) throw Error("This chat’s host is unavailable.");
  await client.rpc(renameChat, {hostId:item.ref.hostId, workspaceId:item.workspace.id, agentId:item.ref.id, title});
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
  const [menu, setMenu] = useState<{child: ProviderChild; point: MenuAnchor; source?: FocusTarget}>();
  const triggers = useRef(new Map<string, FocusTarget>());
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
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
  const childCounts = new Map<string, number>();
  for (const {child, depth: level} of rows) {
    if (level && child.parent) childCounts.set(child.parent, (childCounts.get(child.parent) ?? 0) + 1);
  }
  function showActions(child: ProviderChild, point?: MenuAnchor, suffix = "row") {
    const source = triggers.current.get(child.id + ":" + suffix);
    const show = (anchor: MenuAnchor) => { setProblem(""); setMenu({child, point: anchor, source}); };
    if (point) show(point);
    else if (source?.measureInWindow) source.measureInWindow((x, y, width, height) => show({x, y, width, height}));
    else show({x: 12, y: 12});
  }
  function closeActions() {
    const source = menu?.source;
    setMenu(undefined);
    setTimeout(() => source?.focus?.(), 0);
  }
  function openChild(child: ProviderChild) {
    try {
      if (!api) throw new Error();
      view.navigation.openWorkspace(item.workspace);
      api.workspaceLayout(item.workspace.id).open({panelId: "paseo/subagent", params: {parentAgentId: item.ref.id, subagentId: child.id}});
      setProblem("");
    } catch { setProblem("Could not open the subagent on this host."); }
  }
  function remember(key: string, target: FocusTarget | null) {
    if (target) triggers.current.set(key, target);
    else triggers.current.delete(key);
  }
  let foldedAt = Infinity;
  return <View>{rows.map(({child, depth: level}) => {
    if (level > foldedAt) return null;
    const collapsed = folded.has(child.id);
    foldedAt = collapsed ? level : Infinity;
    const count = childCounts.get(child.id) ?? 0;
    return <View key={child.id} {...(Platform.OS === "web" ? {onContextMenu: (e: {clientX: number; clientY: number; preventDefault(): void}) => {
      e.preventDefault(); showActions(child, {x: e.clientX, y: e.clientY});
    }} : {})} style={{ flexDirection: "row", alignItems: "center", borderLeftWidth: 1,
      borderColor: colors.border, marginLeft: chatIndent(depth + level + 1) - chatIndent(depth) }}>
      <Pressable ref={node => remember(child.id + ":row", node)} accessibilityRole="button" accessibilityLabel={child.title + ", subagent, " + child.status}
        {...(Platform.OS === "web" ? {onKeyDown: (e: {key: string; shiftKey?: boolean; preventDefault(): void}) => {
          if (e.key === "ContextMenu" || e.key === "F10" && e.shiftKey) { e.preventDefault(); showActions(child); }
        }} : {})}
        onPress={() => openChild(child)}
        onLongPress={e => showActions(child, {x: e.nativeEvent.pageX, y: e.nativeEvent.pageY})}
        style={({pressed}) => ({flex: 1, minWidth: 0, minHeight: 44, flexDirection: "row", alignItems: "center",
          paddingHorizontal: 8, paddingVertical: 6, gap: 6, backgroundColor: pressed ? colors.surface2 : "transparent"})}>
        <Text numberOfLines={1} ellipsizeMode="tail" style={{flex: 1, minWidth: 0, color: colors.foreground, fontSize: 13, lineHeight: 20, fontWeight: "500"}}>{child.title}</Text>
        <Text numberOfLines={1} ellipsizeMode="tail" style={{maxWidth: "35%", color: colors.foregroundMuted, fontSize: 11, lineHeight: 17}}>{child.status === "completed" ? "Done" : child.status}</Text>
      </Pressable>
      {count > 0 ? <Pressable accessibilityRole="button" accessibilityState={{expanded: !collapsed}}
        accessibilityLabel={(collapsed ? "Expand " : "Collapse ") + child.title + " subagents"}
        onPress={() => setFolded(previous => {
          const next = new Set(previous);
          if (next.has(child.id)) next.delete(child.id); else next.add(child.id);
          return next;
        })}
        style={{width: 44, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 2}}>
        <Icon name={collapsed ? "ChevronRight" : "ChevronDown"} size={12} color={colors.foregroundMuted} />
        <Text style={{fontSize: 10, color: colors.foregroundMuted}}>{count}</Text>
      </Pressable> : null}
      <Pressable ref={node => remember(child.id + ":actions", node)} accessibilityRole="button"
        accessibilityLabel={"Actions for subagent " + child.title}
        accessibilityState={{expanded: menu?.child.id === child.id}}
        onPress={() => showActions(child, undefined, "actions")}
        style={{width: 44, minHeight: 44, alignItems: "center", justifyContent: "center"}}>
        <Icon name="Ellipsis" size={17} color={colors.foregroundMuted} />
      </Pressable>
    </View>;
  })}
    {menu && <ChatContextMenu title={menu.child.title} anchor={menu.point} colors={colors} error={problem} close={closeActions}
      actions={[
        {label: "Open subagent", icon: "MessageSquare", run: () => { setMenu(undefined); openChild(menu.child); }},
        {label: "Copy subagent ID", icon: "Copy", run: async () => {
          if (await copyToClipboard(menu.child.id)) closeActions();
          else setProblem("Could not copy the subagent ID.");
        }},
      ]} />}
    {!!problem && !menu && <Text accessibilityRole="alert" style={{ color: colors.statusDanger }}>{problem}</Text>}
  </View>;
}
