import { useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/react-native";
import { chatDirectory, chatStatus, workspaceOutline } from "./chat-sidebar-model";
import { rowKey } from "./sidebar-hierarchy";
import { sidebarSdk, type ViewProps } from "./sidebar-sdk";
import { useSettings } from "@getpaseo/plugin/client";
import { ChatRow, RowButton, avatarColor } from "./chat-row";
import { applyChatAction, unreadField } from "./chat-sidebar-actions";
import { chatPreferences, groupModes, type GroupMode } from "../shared/chat-sidebar-preferences";


export function SidebarAction({ theme, label, icon, onPress, showLabel }: { theme: PluginTheme; label: string; icon: string; onPress(): void; showLabel?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minWidth: 44, minHeight: 44, paddingHorizontal: 8,
    borderRadius: 22, backgroundColor: pressed ? theme.colors.surface2 : "transparent",
  })}><Icon name={icon} size={18} color={theme.colors.foreground} />{showLabel && <Text style={{ color: theme.colors.foreground }}>{label}</Text>}</Pressable>;
}

// Public collection queries carry names and relationships for folded/offscreen chats.
const chatQuery: Parameters<typeof sidebarSdk.useAgents>[0] = {
  orderBy: ["lastActivityAt", "desc"], where: a => !a.background,
  groupBy(a) {
    const parent = a.parentAgent?.key ?? (a.parentAgentId ? JSON.stringify([a.hostId, a.parentAgentId]) : null);
    return ["activity", rowKey(a.workspace), { key: "name:" + a.ref.key, title: a.title || a.provider + " chat" },
      "status:" + chatStatus(a), ...(a.createdAt ? ["created:" + a.createdAt] : []), ...(a.metadata?.[unreadField] === true ? ["unread"] : []), ...(a.lastActivityAt ? ["time:" + a.lastActivityAt] : []), ...(parent ? ["parent:" + parent] : [])];
  },
};
const workspaceQuery: Parameters<typeof sidebarSdk.useWorkspaces>[0] = {
  orderBy: "name", where: w => !w.background && !w.archivingAt,
  groupBy: w => [{ key: rowKey(w.project), title: w.projectDisplayName || w.project.id },
    { key: "ws-name:" + w.ref.key, title: w.title || w.name }, ...(w.branch ? ["branch:" + w.branch] : []),
    ...(w.pinnedAt ? ["pinned"] : [])],
};
const projectQuery: Parameters<typeof sidebarSdk.useProjects>[0] = {
  orderBy: "displayName", groupBy: p => [{ key: rowKey(p.ref), title: p.displayName }],
};

export function ChatList({ view, openTree }: { view: ViewProps; openTree(): void }) {
  const { theme } = view, { colors } = theme;
  const [query, setQuery] = useState(""), [selected, select] = useState("all"), [choosing, choose] = useState(false);
  const [expansions, expand] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  const projects = sidebarSdk.useProjects(projectQuery), workspaces = sidebarSdk.useWorkspaces(workspaceQuery), agents = sidebarSdk.useAgents(chatQuery);
  const prefs = useSettings(chatPreferences);
  const [groupPicker, pickGroup] = useState(false), [editing, edit] = useState<string | null>(null);
  const [folded, fold] = useState<ReadonlySet<string>>(() => new Set());
  const group = prefs.status === "ready" ? prefs.values.group : "Activity";
  const avatars = prefs.status === "ready" ? prefs.values.avatars : {};
  async function saveAvatar(id: string, value: string) {
    if (prefs.status !== "ready" || prefs.saving) throw Error("Avatar settings are unavailable.");
    const next = { ...avatars };
    if (value) next[id] = value; else delete next[id];
    if (!await prefs.save({ ...prefs.values, avatars: next }, prefs.revision)) throw Error("Avatar could not be saved. Refresh settings and try again.");
  }
  async function regroup(mode: GroupMode) {
    if (prefs.status === "ready" && await prefs.save({ ...prefs.values, group: mode }, prefs.revision)) pickGroup(false);
  }
  const [actionError, reportError] = useState("");
  const directory = useMemo(() => chatDirectory(workspaces, agents), [workspaces, agents]);
  const activeAgent = view.active.agent?.key;
  const activeWorkspace = view.active.workspace?.key ?? directory.items.get(activeAgent ?? "")?.workspace.key;
  useEffect(() => {
    const path = new Set<string>();
    if (activeWorkspace) path.add("workspace:" + activeWorkspace);
    let parent = activeAgent && directory.links.get(activeAgent)?.parent;
    while (parent && !path.has(parent)) { path.add(parent); parent = directory.links.get(parent)?.parent; }
    expand(previous => {
      const missing = [...path].filter(key => !previous.has(key));
      return missing.length ? new Map([...previous, ...missing.map(key => [key, true] as const)]) : previous;
    });
  }, [activeWorkspace, activeAgent, directory.links]);
  const folder = ["attention", "pinned", "unread"].includes(selected) || directory.projects.some(p => p.id === selected) ? selected : "all";
  const { entries, firstMatch, attention } = useMemo(() => workspaceOutline(directory, folder, query, group, expansions, folded,
    { workspace: view.active.workspace?.key, agent: view.active.agent?.key }), [directory, folder, query, group, expansions, folded, view.active.workspace?.key, view.active.agent?.key]);
  const tabs = useMemo(() => {
    const seen = new Set<string>(), duplicates = new Set<string>();
    for (const p of directory.projects) { if (seen.has(p.name)) duplicates.add(p.name); seen.add(p.name); }
    return [{ id: "all", name: "All" }, { id: "attention", name: "Attention" }, { id: "pinned", name: "Pinned" }, { id: "unread", name: "Unread" }, ...directory.projects.map(p =>
      ({ id: p.id, name: duplicates.has(p.name) ? p.name + " · " + p.host : p.name }))];
  }, [directory]);
  function newChat() {
    const target = projects.find(p => p.key === folder) ?? (projects.length === 1 ? projects[0] : undefined);
    if (target?.items[0] && view.navigation.openProject) view.navigation.openProject(target.items[0]);
    else choose(true);
  }
  if (choosing) return <View style={{ flex: 1 }}>
    <SidebarAction theme={theme} label="Back to chats" icon="ArrowLeft" onPress={() => choose(false)} showLabel />
    <Text style={{ margin: 12, color: colors.foreground, fontWeight: "600" }}>New chat in project</Text>
    <FlatList data={projects} keyExtractor={p => p.key} ListEmptyComponent={<Text style={{ margin: 12, color: colors.foregroundMuted }}>Connect a project to start a chat.</Text>}
      renderItem={({ item }) => <Pressable accessibilityRole="button" onPress={() => { if (item.items[0]) { choose(false); view.navigation.openProject?.(item.items[0]); } }}
        style={{ paddingHorizontal: 12, minHeight: 44, justifyContent: "center" }}><Text style={{ color: colors.foreground }}>{item.title}</Text>
        <Text style={{ fontSize: 11, color: colors.foregroundMuted }}>{item.items[0]?.hostId}</Text></Pressable>} />
  </View>;
  return <View style={{ flex: 1, minHeight: 0 }}>
    <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingTop: 6, gap: 4 }}>
      <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", paddingLeft: 12, borderRadius: 22, backgroundColor: colors.surface1 }}>
        <Icon name="Search" size={15} color={colors.foregroundMuted} />
        <TextInput accessibilityLabel="Search chats" placeholder="Search chats" placeholderTextColor={colors.foregroundMuted} value={query} onChangeText={setQuery}
          returnKeyType="search" onSubmitEditing={() => { const item = firstMatch;
            if (item) {
              view.navigation.openAgent(item.ref);
              if (item.unread) void applyChatAction(item, "read").catch(e => reportError(String(e)));
            } }} onKeyPress={e => { if (e.nativeEvent.key === "Escape") setQuery(""); }}
          autoCapitalize="none" autoCorrect={false} style={{ flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: 8, fontSize: 14, color: colors.foreground }} />
        {!!query && <SidebarAction theme={theme} label="Clear search" icon="X" onPress={() => setQuery("")} />}
      </View>
      <SidebarAction theme={theme} label="Group chats" icon="Group" onPress={() => pickGroup(!groupPicker)} />
      {view.navigation.openProject && <SidebarAction theme={theme} label="New chat" icon="Plus" onPress={newChat} />}
      <SidebarAction theme={theme} label="Browse workspace tree" icon="ListTree" onPress={openTree} />
    </View>
    {!!actionError && <Text accessibilityRole="alert" style={{color:colors.statusDanger}}>{actionError}</Text>}
    {groupPicker && <View style={{ paddingHorizontal: 8, backgroundColor: colors.surface1 }}>
      <Text style={{ color: colors.foregroundMuted, paddingTop: 6 }}>Group chats by</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>{groupModes.map(mode =>
        <RowButton key={mode} colors={colors} disabled={prefs.status !== "ready" || prefs.saving} label={(mode === group ? "✓ " : "") + mode} press={() => void regroup(mode)} />)}</View>
      {prefs.saveError && <Text accessibilityRole="alert" style={{ color: colors.statusDanger }}>{prefs.saveError}</Text>}
    </View>}
    <View><ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ alignItems: "center", gap: 5, paddingHorizontal: 8 }}>
      {tabs.map(t => <Pressable key={t.id} accessibilityRole="tab" accessibilityState={{ selected: t.id === folder }} accessibilityLabel={t.name} onPress={() => select(t.id)}
        style={{ minHeight: 44, justifyContent: "center" }}><View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 11, paddingVertical: 4, borderRadius: 20, backgroundColor: t.id === folder ? colors.foreground : colors.surface1 }}>
        {t.id.startsWith("project:") && <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: avatarColor(t.id) }} />}
        <Text style={{ fontSize: 13, fontWeight: "600", color: t.id === folder ? colors.surface0 : colors.foregroundMuted }}>{t.name}{t.id === "attention" && attention ? "  " + attention : ""}</Text>
      </View></Pressable>)}
    </ScrollView></View>
    <FlatList accessibilityLabel="Chats" keyboardShouldPersistTaps="handled" data={entries} keyExtractor={entry => entry.key}
      ListEmptyComponent={<Text style={{ padding: 16, color: colors.foregroundMuted }}>{query.trim() ? "No matching chats." : folder === "attention" ? "You’re all caught up." : "No chats in this folder."}</Text>}
      renderItem={({ item: row }) => row.kind === "section" ? <Pressable accessibilityRole="button" accessibilityLabel={"Group " + row.title}
        accessibilityState={{ expanded: !!query.trim() || !folded.has(row.key) }} disabled={!!query.trim()}
        onPress={() => fold(previous => { const next = new Set(previous); if (next.has(row.key)) next.delete(row.key); else next.add(row.key); return next; })}
        style={{ flexDirection: "row", gap: 8, alignItems: "center", minHeight: 48, marginTop: 10, paddingHorizontal: 12, borderBottomWidth: 1, borderColor: colors.border }}>
        <Icon name={!query.trim() && folded.has(row.key) ? "ChevronRight" : "ChevronDown"} size={15} color={colors.foregroundMuted} />
        {group === "Activity" && <Icon name={row.title === "Pinned" ? "Pin" : row.title === "Working" ? "Activity" : row.title === "Needs attention" ? "Bell" : "Circle"} size={14}
          color={row.title === "Needs attention" ? colors.statusWarning : row.title === "Working" ? colors.accent : colors.foregroundMuted} />}
        <Text style={{ color: colors.foreground, fontWeight: "600", flex: 1 }}>{row.title}</Text><Text style={{ color: colors.foregroundMuted }}>{row.count}</Text></Pressable> :
        <ChatRow row={row} view={view} avatars={avatars} saveAvatar={saveAvatar} editing={editing === row.key} edit={open => edit(open ? row.key : null)} toggle={() => expand(previous => new Map(previous).set(row.key, !row.open))} />} />
  </View>;
}
