import { useMemo, useState } from "react";
import { FlatList, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/react-native";
import { chatDirectory, chatRows, chatStatus, type ChatItem } from "./chat-sidebar-model";
import { rowKey } from "./sidebar-hierarchy";
import { sidebarSdk, type ViewProps } from "./sidebar-sdk";
import { treeIndent } from "./design";

type Colors = PluginTheme["colors"];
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
      "status:" + chatStatus(a), ...(a.lastActivityAt ? ["time:" + a.lastActivityAt] : []), ...(parent ? ["parent:" + parent] : [])];
  },
};
const workspaceQuery: Parameters<typeof sidebarSdk.useWorkspaces>[0] = {
  orderBy: "name", where: w => !w.background && !w.archivingAt,
  groupBy: w => [{ key: rowKey(w.project), title: w.projectDisplayName || w.project.id }],
};
const projectQuery: Parameters<typeof sidebarSdk.useProjects>[0] = {
  orderBy: "displayName", groupBy: p => [{ key: rowKey(p.ref), title: p.displayName }],
};

const avatarColors = ["#286aa3", "#a53668", "#237568", "#8055a4", "#965526", "#56668b"];
function avatarColor(id: string) {
  let hash = 0;
  for (const char of id) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return avatarColors[hash % avatarColors.length];
}
function statusColor(status: ChatItem["status"], colors: Colors) {
  if (status === "Error") return colors.statusDanger;
  if (status === "Needs input") return colors.statusWarning;
  if (status === "Finished") return colors.statusSuccess;
  return colors.accent;
}
function activityTime(value?: string) {
  if (!value) return "";
  const when = new Date(value);
  if (!Number.isFinite(when.getTime())) return "";
  return when.toDateString() === new Date().toDateString()
    ? when.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : when.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

type ListRow = ReturnType<typeof chatRows>[number];
function ChatRow({ row, view, toggle }: { row: ListRow; view: ViewProps; toggle(): void }) {
  const { item, depth, open, count } = row;
  const agent = sidebarSdk.useAgent(item.ref);
  const workspace = sidebarSdk.useWorkspace(agent?.workspace ?? item.workspace);
  if (!agent) return null;
  const { colors } = view.theme;
  const active = view.active.agent?.key === item.key;
  const color = statusColor(item.status, colors);
  const caption = [item.project.name, workspace?.branch].filter(Boolean).join(" · ");
  const avatarSize = depth ? 28 : 36;
  return <View style={{ flexDirection: "row", alignItems: "center", marginHorizontal: 4, paddingLeft: treeIndent(depth),
    borderRadius: 10, backgroundColor: active ? colors.surface2 : "transparent" }}>
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={[item.title, item.status, caption].join(", ")}
      onPress={() => view.navigation.openAgent(item.ref)} style={({ pressed }) => ({ flex: 1, minWidth: 0, paddingHorizontal: 8, paddingVertical: 7,
        minHeight: 54, flexDirection: "row", alignItems: "center", gap: 10, opacity: pressed ? 0.78 : 1 })}>
      <View style={{ width: avatarSize, height: avatarSize, borderRadius: avatarSize / 2, alignItems: "center", justifyContent: "center", backgroundColor: avatarColor(item.project.id) }}>
        <Text style={{ color: "#fff", fontWeight: "700", fontSize: depth ? 13 : 16 }}>{Array.from(item.project.name.trim())[0]?.toLocaleUpperCase()}</Text>
        {item.status !== "Idle" && <View style={{ position: "absolute", bottom: -1, right: -1, width: 11, height: 11, borderRadius: 6, borderWidth: 2, borderColor: colors.surface0, backgroundColor: color }} />}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: "row", gap: 6, alignItems: "baseline" }}>
          <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, lineHeight: 20, fontWeight: "600", color: colors.foreground }}>{item.title}</Text>
          <Text numberOfLines={1} style={{ fontSize: 11, color: colors.foregroundMuted }}>{activityTime(item.time)}</Text>
        </View>
        <Text numberOfLines={1} style={{ fontSize: 12, lineHeight: 17, color: colors.foregroundMuted }}>
          {item.status !== "Idle" && <Text style={{ color }}>{item.status} · </Text>}{caption}
        </Text>
      </View>
    </Pressable>
    {count > 0 && <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={(open ? "Collapse " : "Expand ") + item.title}
      onPress={toggle} style={{ minWidth: 44, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
      <Text style={{ fontSize: 12, color: colors.foregroundMuted }}>{count}</Text><Icon name={open ? "ChevronDown" : "ChevronRight"} color={colors.foregroundMuted} size={14} />
    </Pressable>}
  </View>;
}

export function ChatList({ view, openTree }: { view: ViewProps; openTree(): void }) {
  const { theme } = view, { colors } = theme;
  const [query, setQuery] = useState(""), [selected, select] = useState("all"), [choosing, choose] = useState(false);
  const [expansions, expand] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  const projects = sidebarSdk.useProjects(projectQuery), workspaces = sidebarSdk.useWorkspaces(workspaceQuery), agents = sidebarSdk.useAgents(chatQuery);
  const directory = useMemo(() => chatDirectory(workspaces, agents), [workspaces, agents]);
  const folder = selected === "attention" || directory.projects.some(p => p.id === selected) ? selected : "all";
  const rows = useMemo(() => chatRows(directory, folder, query, expansions, view.active.agent?.key), [directory, folder, query, expansions, view.active.agent?.key]);
  const attention = useMemo(() => chatRows(directory, "attention", "", new Map()).length, [directory]);
  const tabs = useMemo(() => {
    const seen = new Set<string>(), duplicates = new Set<string>();
    for (const p of directory.projects) { if (seen.has(p.name)) duplicates.add(p.name); seen.add(p.name); }
    return [{ id: "all", name: "All" }, { id: "attention", name: "Attention" }, ...directory.projects.map(p =>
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
          returnKeyType="search" onSubmitEditing={() => { if (rows[0]) view.navigation.openAgent(rows[0].item.ref); }} onKeyPress={e => { if (e.nativeEvent.key === "Escape") setQuery(""); }}
          autoCapitalize="none" autoCorrect={false} style={{ flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: 8, fontSize: 14, color: colors.foreground }} />
        {!!query && <SidebarAction theme={theme} label="Clear search" icon="X" onPress={() => setQuery("")} />}
      </View>
      {view.navigation.openProject && <SidebarAction theme={theme} label="New chat" icon="Plus" onPress={newChat} />}
      <SidebarAction theme={theme} label="Browse workspace tree" icon="ListTree" onPress={openTree} />
    </View>
    <View><ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ alignItems: "center", gap: 5, paddingHorizontal: 8 }}>
      {tabs.map(t => <Pressable key={t.id} accessibilityRole="tab" accessibilityState={{ selected: t.id === folder }} accessibilityLabel={t.name} onPress={() => select(t.id)}
        style={{ minHeight: 44, justifyContent: "center" }}><View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 11, paddingVertical: 4, borderRadius: 20, backgroundColor: t.id === folder ? colors.foreground : colors.surface1 }}>
        {t.id !== "all" && t.id !== "attention" && <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: avatarColor(t.id) }} />}
        <Text style={{ fontSize: 13, fontWeight: "600", color: t.id === folder ? colors.surface0 : colors.foregroundMuted }}>{t.name}{t.id === "attention" && attention ? "  " + attention : ""}</Text>
      </View></Pressable>)}
    </ScrollView></View>
    <FlatList accessibilityLabel="Chats" keyboardShouldPersistTaps="handled" data={rows} keyExtractor={row => row.item.key}
      ListEmptyComponent={<Text style={{ padding: 16, color: colors.foregroundMuted }}>{query.trim() ? "No matching chats." : folder === "attention" ? "You’re all caught up." : "No chats in this folder."}</Text>}
      renderItem={({ item: row }) => <ChatRow row={row} view={view} toggle={() => expand(previous => new Map(previous).set(row.item.key, !row.open))} />} />
  </View>;
}
