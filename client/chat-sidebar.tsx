import * as Native from "react-native";
import { tabActivation } from "./tab-activation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FlatList, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/react-native";
import { chatDirectory, chatPlacements, chatStatus, workspaceOutline, movePinned, persistPinnedOrder } from "./chat-sidebar-model";
import { PinnedReorder, type PinnedMeasurements } from "./pinned-reorder";
import { rowKey } from "./sidebar-hierarchy";
import { sidebarSdk, type ViewProps } from "./sidebar-sdk";
import { useHosts, useSettings } from "@getpaseo/plugin/client";
import { ChatRow } from "./chat-row";
import { applyChatAction, unreadField } from "./chat-sidebar-actions";
import { ChatGroupingSheet } from "./chat-grouping";
import { ChatFolderSheet, folderDirectory } from "./chat-folders";
import { smartFolderGroups, useFolderClock } from "./chat-smart-folders";
import { chatFolders } from "../shared/chat-folders";
import { chatPreferences, defaultSidebarDisplay } from "../shared/chat-sidebar-preferences";


export function SidebarAction({ theme, label, icon, onPress, showLabel, active = false }: {
  theme: PluginTheme; label: string; icon: string; onPress(): void; showLabel?: boolean; active?: boolean;
}) {
  const colors = theme.colors;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    {...(Platform.OS === "web" ? {title: label} : {})}
    style={({ pressed }) => ({
      flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minWidth: 44, minHeight: 44,
      width: showLabel ? undefined : 44, paddingHorizontal: showLabel ? 8 : 0, borderRadius: 8,
      backgroundColor: pressed ? colors.surface2 : "transparent",
    })}>
    <Icon name={icon} size={16} color={active ? colors.accent : colors.foregroundMuted} />
    {showLabel && <Text style={{ fontSize: 13, lineHeight: 18, color: colors.foreground }}>{label}</Text>}
  </Pressable>;
}

// Public collection queries carry names and relationships for folded/offscreen chats.
const chatQuery: Parameters<typeof sidebarSdk.useAgents>[0] = {
  orderBy: ["lastActivityAt", "desc"], where: a => !a.background || !!a.parentAgent || !!a.parentAgentId,
  groupBy(a) {
    const parent = a.parentAgent?.key ?? (a.parentAgentId ? JSON.stringify([a.hostId, a.parentAgentId]) : null);
    return ["activity", rowKey(a.workspace), { key: "name:" + a.ref.key, title: a.title || a.provider + " chat" },
      "status:" + chatStatus(a), ...smartFolderGroups(a), ...(a.createdAt ? ["created:" + a.createdAt] : []), ...(a.metadata?.[unreadField] === true ? ["unread"] : []), ...(a.lastActivityAt ? ["time:" + a.lastActivityAt] : []), ...(parent ? ["parent:" + parent] : [])];
  },
};
const workspaceQuery: Parameters<typeof sidebarSdk.useWorkspaces>[0] = {
  orderBy: "name", where: w => !w.archivingAt && (!w.background || !!w.parentWorkspace || !!w.parentAgent),
  groupBy: w => [{ key: rowKey(w.project), title: w.projectDisplayName && w.projectDisplayName !== w.project.id ? w.projectDisplayName : "Project" },
    { key: "ws-name:" + w.ref.key, title: w.title || w.name }, ...(w.branch ? ["branch:" + w.branch] : []),
    ...(w.pinnedAt ? ["pinned"] : []), ...(w.parentWorkspace ? ["ws-parent:" + w.parentWorkspace.key] : []),
    ...(w.parentAgent ? ["ws-agent:" + w.parentAgent.key] : [])],
};


// Keep web scroll chaining inside the list so the sidebar header and host footer stay still.
export const sidebarListStyle = {
  flex: 1, minHeight: 0,
  ...(Platform.OS === "web" ? { overscrollBehaviorY: "contain" as const } : {}),
};

// This sidebar instance belongs to one plugin installation. A settings refetch
// can temporarily report loading; keep its last rendered layout until it resolves.
function useDisplayValues<T>(settings: { status: "ready"; values: T } | { status: "loading" | "invalid" | "error" }) {
  const previous = useRef<T | undefined>(undefined);
  const values = settings.status === "ready" ? settings.values : settings.status === "loading" ? previous.current : undefined;
  useLayoutEffect(() => { previous.current = values; }, [values]);
  return values;
}

type Directory = ReturnType<typeof chatDirectory>;

// The SDK publishes collections separately and has no loading flag. Bridge only
// a completely empty snapshot for a still-connected, previously visible selection.
function useNavigationDirectory(current: Directory, selection: ViewProps["active"], hosts: ReturnType<typeof useHosts>) {
  const scope = JSON.stringify(hosts.map(host => [host.serverId, host.status]).sort(([a], [b]) => a.localeCompare(b)));
  const previous = useRef<{ scope: string; directory: Directory } | null>(null);
  const [, redraw] = useState(0);
  const cached = previous.current;
  const active = selection.workspace ? cached?.directory.workspaceItems.get(rowKey(selection.workspace))
    : selection.agent ? cached?.directory.items.get(selection.agent.key) : undefined;
  const bridge = !!active && !current.workspaceItems.size && !current.items.size && cached?.scope === scope
    && hosts.some(host => host.serverId === active.workspace.hostId && host.status === "online");
  useLayoutEffect(() => {
    if (!bridge) previous.current = { scope, directory: current };
  }, [current, scope, bridge]);
  useEffect(() => {
    if (!bridge) return;
    const timer = setTimeout(() => { previous.current = null; redraw(value => value + 1); }, 300);
    return () => clearTimeout(timer);
  }, [bridge, scope]);
  return bridge && cached ? cached.directory : current;
}

export function ChatList({ view, openTree }: { view: ViewProps; openTree(): void }) {
  const { theme } = view, { colors } = theme;
  const [query, setQuery] = useState(""), [selected, select] = useState("all");
  const [expansions, expand] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  const workspaces = sidebarSdk.useWorkspaces(workspaceQuery), agents = sidebarSdk.useAgents(chatQuery);
  const prefs = useSettings(chatPreferences);
  const folders = useSettings(chatFolders);
  const [folderPicker, pickFolder] = useState<false | "create" | "manage">(false), [folderId, selectFolder] = useState("");
  const hosts = useHosts();
  const [groupPicker, pickGroup] = useState(false), [editing, edit] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const [folded, fold] = useState<ReadonlySet<string>>(() => new Set());
  const reorderInFlight = useRef(false);
  const measurements = useRef<PinnedMeasurements>(new Map());
  const layoutValues = useDisplayValues(prefs);
  const loadingLayout = prefs.status === "loading" && !layoutValues;
  const folderValues = useDisplayValues(folders);
  const pinnedOrder = layoutValues?.pinnedOrder ?? [];
  const group = layoutValues?.group ?? "Activity";
  const display = layoutValues?.display ?? defaultSidebarDisplay;
  const avatars = layoutValues?.avatars ?? {};
  async function saveAvatar(id: string, value: string) {
    if (prefs.status !== "ready" || prefs.saving) throw Error("Avatar settings are unavailable.");
    const next = { ...avatars };
    if (value) next[id] = value; else delete next[id];
    if (!await prefs.save({ ...prefs.values, avatars: next }, prefs.revision)) throw Error("Avatar could not be saved. Refresh settings and try again.");
  }
  const [actionError, reportError] = useState("");
  const [searchFocused, focusSearch] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchInput = useRef<TextInput>(null), searchToggle = useRef<View>(null);
  const searchVisible = searchOpen || query.length > 0;
  useEffect(() => {
    if (!searchVisible) return;
    const timer = setTimeout(() => searchInput.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [searchVisible]);
  function closeSearch() {
    setQuery(""); setSearchOpen(false); focusSearch(false);
    setTimeout(() => {
      const target = searchToggle.current as (View & {focus?():void}) | null;
      if (target?.focus) target.focus();
      else if (target && Native.findNodeHandle && Native.AccessibilityInfo?.setAccessibilityFocus) {
        const handle = Native.findNodeHandle(target);
        if (handle) Native.AccessibilityInfo.setAccessibilityFocus(handle);
      }
    }, 0);
  }
  function toggleSearch() {
    if (searchVisible) closeSearch();
    else setSearchOpen(true);
  }
  const snapshot = useMemo(() => chatDirectory(workspaces, agents, hosts), [workspaces, agents, hosts]);
  const directory = useNavigationDirectory(snapshot, view.active, hosts);
  const committedPlacements = useRef<ReturnType<typeof chatPlacements>>(new Map());
  const placements = useMemo(() => chatPlacements(directory.items, committedPlacements.current), [directory]);
  useLayoutEffect(() => { committedPlacements.current = placements; }, [placements]);
  const activeAgent = view.active.agent?.key;
  const activeWorkspace = view.active.workspace?.key ?? directory.items.get(activeAgent ?? "")?.workspace.key;
  const folder = display.showFolders ? selected : "all";
  const customFolder = folderValues?.folders?.find(f => f.id === folderId);
  const visibleDirectory = useMemo(() => folderDirectory(directory, customFolder), [directory, customFolder]);
  const now = useFolderClock();
  const { entries, firstMatch, attention, pinnedRoots } = useMemo(() => workspaceOutline(visibleDirectory, folder, query, group, expansions, folded, pinnedOrder, Date.now(), placements),
    [visibleDirectory, folder, query, group, expansions, folded, pinnedOrder, now, placements]);
  const fullPinList = !customFolder && !query.trim() && (folder === "all" || folder === "pinned");
  const canReorder = group === "Activity" && fullPinList && pinnedRoots.length > 1 && prefs.status === "ready";
  useEffect(() => {
    if (reordering && prefs.status === "ready" && (group !== "Activity" || (fullPinList && pinnedRoots.length < 2))) {
      setReordering(false);
    }
  }, [group, fullPinList, pinnedRoots.length, prefs.status, reordering]);
  function startReordering() {
    if (!canReorder) return;
    pickGroup(false);
    setReordering(true);
    fold(previous => { const next = new Set(previous); next.delete("Activity:Pinned"); return next; });
  }
  async function reorder(source: string, target: string) {
    if (prefs.status !== "ready" || prefs.saving || reorderInFlight.current || !canReorder) return;
    const next = movePinned(pinnedRoots, source, target);
    if (next.every((key,index) => key === pinnedRoots[index])) return;
    reorderInFlight.current = true;
    try {
      if (!await prefs.save({...prefs.values, pinnedOrder: persistPinnedOrder(pinnedOrder, next, hosts.filter(host => host.status !== "online").map(host => host.serverId))}, prefs.revision)) reportError("Couldn’t save pinned order. Reload preferences and try again.");
      else reportError("");
    } catch { reportError("Couldn’t save pinned order. Reload preferences and try again."); }
    finally { reorderInFlight.current = false; }
  }
  const tabs = [{ id: "all", name: "All" }, { id: "pinned", name: "Pinned" }, { id: "attention", name: "Attention" }, { id: "unread", name: "Unread" }, {id:"working-now",name:"Working now"}, {id:"failed-today",name:"Failed today"}, ...(folderValues?.folders ?? []).map(f=>({id:"folder:"+f.id,name:f.name}))];
  function chooseTab(id: string) {
    if (id !== "all" && id !== "pinned") setReordering(false);
    if(id.startsWith("folder:")){selectFolder(id.slice(7));select("all");}
    else {selectFolder("");select(id);}
  }
  const activeTab = customFolder ? "folder:"+folderId : folder;
  const strip = useRef<ScrollView>(null), stripOffset = useRef(0), stripWidth = useRef(0);
  const tabLayouts = useRef(new Map<string,{x:number;width:number}>());
  function revealTab(id: string) {
    const layout = tabLayouts.current.get(id), width = stripWidth.current;
    if (!layout || !width) return;
    const x = layout.x < stripOffset.current ? layout.x : layout.x+layout.width > stripOffset.current+width
      ? layout.x+layout.width-width : stripOffset.current;
    if (x !== stripOffset.current) { strip.current?.scrollTo({x,animated:false}); stripOffset.current=x; }
  }
  useEffect(()=>{ revealTab(activeTab); },[activeTab,tabs.length]);
  const stickyHeaders = useMemo(() => entries.flatMap((entry, index) => entry.kind === "section" ? [index] : []), [entries]);
  return <View style={{ flex: 1, minHeight: 0 }}>
    {(prefs.status === "invalid" || prefs.status === "error") && <Text accessibilityRole="alert" style={{paddingHorizontal:12,color:colors.foregroundMuted}}>Saved chat settings are unavailable. Showing the default grouping.</Text>}
    {!!actionError && <Text accessibilityRole="alert" style={{color:colors.statusDanger}}>{actionError}</Text>}
    {groupPicker && <ChatGroupingSheet theme={theme} prefs={prefs} openTree={() => { pickGroup(false); openTree(); }} close={() => pickGroup(false)} manageFolders={()=>{pickGroup(false);pickFolder("manage");}} newFolder={()=>{pickGroup(false);pickFolder("create");}} reorderPinned={canReorder ? startReordering : undefined} />}
    <View testID="chat-filter-toolbar" style={{flexDirection:"row",alignItems:"center",minWidth:0}}>
      <Pressable ref={searchToggle} accessibilityRole="button" accessibilityLabel={searchVisible ? "Hide chat search" : "Show chat search"}
        accessibilityState={{expanded:searchVisible}} aria-expanded={searchVisible}
        {...tabActivation(toggleSearch)}
        style={({pressed})=>({width:44,minWidth:44,minHeight:44,flexShrink:0,alignItems:"center",justifyContent:"center",backgroundColor:pressed?colors.surface2:"transparent"})}>
        <Icon name="Search" size={16} color={searchVisible?colors.accent:colors.foregroundMuted} />
      </Pressable>{display.showFolders && <ScrollView ref={strip} onLayout={event=>{stripWidth.current=event.nativeEvent.layout.width;revealTab(activeTab);}} onScroll={event=>{stripOffset.current=event.nativeEvent.contentOffset.x;}} scrollEventThrottle={16} accessibilityRole="tablist" accessibilityLabel="Chat folders" testID="chat-folder-strip" style={{flex:1,minWidth:0}} horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ alignItems: "center", gap: 5, paddingHorizontal: 8 }}>
      {tabs.map(t => <Pressable key={t.id} onLayout={event=>{tabLayouts.current.set(t.id,event.nativeEvent.layout);if(t.id === activeTab)revealTab(t.id);}} onFocus={()=>revealTab(t.id)} accessibilityRole="tab" aria-selected={t.id === activeTab} accessibilityState={{ selected: t.id === activeTab }} accessibilityLabel={t.name} {...tabActivation(() => chooseTab(t.id))}
        style={{ minHeight: 44, minWidth:44, flexShrink:0, justifyContent: "center" }}><View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 11, paddingVertical: 4, borderRadius: 20, backgroundColor: t.id === activeTab ? colors.foreground : colors.surface1 }}>
        <Text numberOfLines={1} ellipsizeMode="tail" style={{ maxWidth:160, fontSize: 13, fontWeight: "600", color: t.id === activeTab ? colors.surface0 : colors.foregroundMuted }}>{t.name}{t.id === "attention" && attention ? "  " + attention : ""}</Text>
      </View></Pressable>)}
    </ScrollView>}
      {!display.showFolders && <View style={{flex:1}} />}
      <SidebarAction theme={theme} label="Chat settings" icon="Settings" onPress={()=>pickGroup(true)}/>
    </View>
    {searchVisible && <View testID="chat-search-row" style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingTop: 6, gap: 4 }}>
      <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", paddingLeft: 12, borderRadius: 22, borderWidth: 1, borderColor: searchFocused ? colors.accent : colors.border, backgroundColor: colors.surface1 }}>
        <Icon name="Search" size={15} color={colors.foregroundMuted} />
        <TextInput ref={searchInput} accessibilityLabel="Search chats" placeholder="Search chats" placeholderTextColor={colors.foregroundMuted} value={query} onChangeText={setQuery}
          returnKeyType="search" onSubmitEditing={() => { const item = firstMatch;
            if (item) {
              if (item.ref) view.navigation.openAgent(item.ref); else view.navigation.openWorkspace(item.workspace);
              if (item.ref && item.unread) void applyChatAction(item, "read").catch(e => reportError(String(e)));
            } }} onKeyPress={e => { if (e.nativeEvent.key === "Escape") closeSearch(); }}
          onFocus={() => focusSearch(true)} onBlur={() => focusSearch(false)}
          autoCapitalize="none" autoCorrect={false} style={{ ...(Platform.OS === "web" ? { outlineStyle: "none" as never } : {}), flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: 8, fontSize: 13, color: colors.foreground }} />
        <SidebarAction theme={theme} label="Close search" icon="X" onPress={closeSearch} />
      </View>
    </View>}
    {folderPicker && <ChatFolderSheet mode={folderPicker} theme={theme} prefs={folders} directory={directory} activeWorkspace={activeWorkspace} selected={folderPicker === "create" ? "" : folderId} show={id=>{selectFolder(id);select("all");setQuery("");}} close={()=>pickFolder(false)}/>}
    {folder === "failed-today" && <Text style={{paddingHorizontal:12,paddingVertical:4,fontSize:12,color:colors.foregroundMuted}}>Current error chats active since local midnight. Chats without dated activity are excluded.</Text>}
    {customFolder && <View style={{flexDirection:"row",alignItems:"center",paddingHorizontal:12}}><Text numberOfLines={1} style={{flex:1,color:colors.foregroundMuted,fontSize:12}}>Folder: {customFolder.name}</Text><SidebarAction theme={theme} label="Clear folder filter" icon="X" onPress={()=>selectFolder("")}/></View>}
    {reordering && group === "Activity" && <Text style={{paddingHorizontal:12,paddingVertical:6,fontSize:12,color:colors.foregroundMuted}}>{fullPinList ? "Drag a grip or use the arrows to change the order." : "Clear the filter to change the pinned order."}</Text>}
    <FlatList style={sidebarListStyle} accessibilityLabel="Chats" keyboardShouldPersistTaps="handled" data={loadingLayout ? [] : entries} stickyHeaderIndices={!loadingLayout && display.stickySections ? stickyHeaders : []} removeClippedSubviews={false} keyExtractor={entry => entry.key}
      ListEmptyComponent={<Text style={{ padding: 16, color: colors.foregroundMuted }}>{loadingLayout ? "Loading chat settings…" : query.trim() ? "No matching chats." : folder === "attention" ? "You’re all caught up." : "No chats in this folder."}</Text>}
      renderItem={({ item: row }) => row.kind === "section" ? <View style={{flexDirection:"row",alignItems:"center",backgroundColor:colors.surface0,borderBottomWidth:1,borderColor:colors.border}}><Pressable accessibilityRole="button" accessibilityLabel={"Group " + row.title}
        aria-expanded={!!query.trim() || !folded.has(row.key)}
        accessibilityState={{ expanded: !!query.trim() || !folded.has(row.key) }} disabled={!!query.trim()}
        onPress={() => fold(previous => { const next = new Set(previous); if (next.has(row.key)) next.delete(row.key); else next.add(row.key); return next; })}
        style={{ flex: 1, flexDirection: "row", gap: 8, alignItems: "center", minHeight: 44, paddingHorizontal: 12, backgroundColor: colors.surface0 }}>
        {group === "Activity" && <Icon name={row.title === "Pinned" ? "Pin" : row.title === "Unread" ? "Mail" : row.title === "Done" ? "Check" : row.title === "Working" ? "Activity" : row.title === "Attention" ? "Bell" : "Circle"} size={14}
          color={row.title === "Attention" ? colors.statusWarning : row.title === "Working" ? colors.accent : colors.foregroundMuted} />}
        <Text style={{ color: colors.foreground, fontSize: 13, lineHeight: 18, fontWeight: "600", flex: 1 }}>{row.title}</Text>{display.showSectionCounts && <Text style={{ color: colors.foregroundMuted, fontSize: 12, lineHeight: 16 }}>{row.count}</Text>}
        <Icon name={!query.trim() && folded.has(row.key) ? "ChevronRight" : "ChevronDown"} size={15} color={colors.foregroundMuted} />
      </Pressable>
        {group === "Activity" && row.title === "Pinned" && (canReorder || reordering) && <SidebarAction theme={theme}
          active={reordering} label={reordering ? "Finish reordering pinned" : "Reorder pinned"} icon={reordering ? "Check" : "ArrowDownUp"}
          onPress={reordering ? () => setReordering(false) : startReordering} />}
      </View> :
        (() => {
          const content = <ChatRow display={display} row={row} view={view} avatars={avatars} saveAvatar={saveAvatar} editing={editing === row.key} edit={open => edit(open ? row.key : null)} toggle={() => expand(previous => new Map(previous).set(row.key, !row.open))} />;
          return reordering && group === "Activity" && row.depth === 0 && pinnedRoots.includes(row.key)
            ? <PinnedReorder id={row.key} label={row.item.title} order={pinnedRoots} theme={theme} disabled={prefs.status !== "ready" || prefs.saving || !!customFolder || !!query.trim() || (folder !== "all" && folder !== "pinned")}
                measurements={measurements.current} move={(source,target) => { void reorder(source,target); }}>{content}</PinnedReorder>
            : content;
        })()} />
  </View>;
}
