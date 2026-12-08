import { chatIndent, SIDEBAR_AVATAR } from "./design";
import { ProviderChildren, renameNativeChat, useProviderNavigation, useNativeSession, SessionFields } from "./provider-subagents";
import { useMemo, useRef, useState } from "react";
import { Image, PanResponder, Platform, Pressable, Text, View, TextInput as NativeTextInput } from "react-native";
import { Icon } from "@getpaseo/plugin/client/react-native";
import * as HostUI from "@getpaseo/plugin/client/ui";
import type { PluginTheme } from "@getpaseo/plugin";
import { applyChatAction, renameWorkspace, horizontalSwipe, type ChatAction } from "./chat-sidebar-actions";
import type { ChatRowData, WorkspaceRowData } from "./chat-sidebar-model";
import { ChatDisplayDetails, sidebarRowDetails, sidebarRowHeight } from "./chat-display";
import { defaultSidebarDisplay, type SidebarDisplay, validAvatar } from "../shared/chat-sidebar-preferences";
import type { ViewProps } from "./sidebar-sdk";
import { Button } from "./kit";
import { sessionDetails, paseoCommands } from "../shared/provider-subagents";
import { Sheet, copyToClipboard } from "./feedback";
import { ChatContextMenu, type FocusTarget, type MenuAnchor, type MenuAction } from "./chat-context-menu";

// The host added this wrapper after the oldest supported SDK.
const TextInput = "TextInput" in HostUI
  ? (HostUI as { TextInput: typeof NativeTextInput }).TextInput
  : NativeTextInput;

type Colors = PluginTheme["colors"];
export function avatarColor(id: string) {
  const palette = ["#286aa3", "#a53668", "#237568", "#8055a4", "#965526", "#56668b"];
  let hash = 0;
  for (const char of id) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return palette[hash % palette.length];
}
function activityTime(value?: string) {
  if (!value) return "";
  const when = new Date(value);
  if (!Number.isFinite(when.getTime())) return "";
  return when.toDateString() === new Date().toDateString()
    ? when.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : when.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function RowButton({ label, colors, press, danger, disabled }: { label: string; colors: Colors; press(): void; danger?: boolean; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} accessibilityState={{ disabled }} onPress={press}
    style={({ pressed }) => ({ minHeight: 44, paddingHorizontal: 10, justifyContent: "center", opacity: disabled ? 0.5 : 1, borderRadius: 8, backgroundColor: pressed ? colors.surface2 : "transparent" })}>
    <Text style={{ fontSize: 13, fontWeight: "600", color: danger ? colors.statusDanger : colors.foreground }}>{label}</Text></Pressable>;
}

function Avatar({ value, size, initial, background }: { value?: string; size: number; initial: string; background: string }) {
  const [failed, fail] = useState<string>();
  const uri = value?.startsWith("https://") ? value : undefined;
  return <View testID="chat-row-avatar" style={{ width: size, height: size, borderRadius: size / 2, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: background }}>
    {uri && uri !== failed ? <Image source={{ uri }} resizeMode="cover" onError={() => fail(uri)} style={{ width: size, height: size }} />
      : <Text numberOfLines={1} style={{ color: "#fff", fontWeight: "700", fontSize: size / 2.4 }}>{(!uri && value) || initial}</Text>}
  </View>;
}

type Props = { row: ChatRowData | WorkspaceRowData; view: ViewProps; toggle(): void; editing: boolean; edit(open: boolean): void;
  display?: SidebarDisplay; avatars: Record<string, string>; saveAvatar(id: string, value: string): Promise<void> };

export function ChatRow({ row, view, toggle, editing, edit, avatars, saveAvatar, display = defaultSidebarDisplay }: Props) {
  const { item, open, count } = row, { colors } = view.theme;
  const workspace = row.kind === "workspace";
  const nativeSession=useNativeSession(row.kind === "chat" ? row.item : undefined,editing);
  const identity=nativeSession?.info;
  const supplied=item as typeof item & {provider?:string;model?:string|null};
  const providerModel=workspace ? "" : [display?.showProvider !== false && (identity?.provider ?? supplied.provider),display?.showModel !== false && (identity?.model ?? supplied.model)].filter(Boolean).join(" · ");
  const hostSupportsProvider = useProviderNavigation(item.workspace.hostId);
  const providerBranch = row.kind === "chat" && hostSupportsProvider;
  const [providerCount, setProviderCount] = useState<number>();
  const visibleCount = count + (providerBranch ? providerCount ?? 0 : 0);
  const depth = row.depth;
  const compact = depth > 0;
  const [hovered, hover] = useState(false);
  const [focused, focus] = useState(false);
  const role = workspace ? "Workspace" : item.parent ? "Subagent" : row.primary ? "Primary chat" : "Chat";
  const title = workspace ? item.workspaceName : item.title;
  const status = workspace ? row.status : item.status;
  const unread = workspace ? row.unread : item.unread;
  const targetLabel = workspace ? "workspace " + title : title;
  const [panel, setPanel] = useState<"actions" | "archive" | "project" | "workspace" | "rename" | "session">("actions");
  const [draft, setDraft] = useState(""), [error, setError] = useState(""), [pending, setPending] = useState(false);
  const busy = useRef(false);
  const active = workspace ? view.active.workspace?.key === item.workspace.key : view.active.agent?.key === item.key;
  const workspaceKey = "workspace:" + item.workspace.key, projectKey = item.project.id;
  const avatarKey = panel === "workspace" ? workspaceKey : projectKey;
  const trigger = useRef<FocusTarget | null>(null), main = useRef<FocusTarget | null>(null);
  const returnFocus = useRef<FocusTarget | null>(null);
  const [anchor, setAnchor] = useState<MenuAnchor>({x:12,y:12});
  const close = () => { if (busy.current) return; edit(false); const target = returnFocus.current; setTimeout(() => target?.focus?.(), 0); };
  const toggleActions = (next: boolean, point?: MenuAnchor, source = trigger.current) => {
    if (busy.current) return;
    if (!next) { close(); return; }
    returnFocus.current = source;
    const show = (position: MenuAnchor) => { setAnchor(position); setPanel("actions"); setError(""); edit(true); };
    if (point) show(point);
    else if (source?.measureInWindow) source.measureInWindow((x,y,width,height) => show({x,y,width,height}));
    else show({x:12,y:12});
  };
  const contextKey = (event: {key:string;shiftKey?:boolean;preventDefault():void;stopPropagation():void}, source: FocusTarget | null) => {
    if (event.key === "ContextMenu" || event.key === "F10" && event.shiftKey) {
      event.preventDefault(); event.stopPropagation(); toggleActions(true,undefined,source);
    }
  };
  const reveal = useRef(toggleActions);
  reveal.current = toggleActions;
  const direction = useRef(false);
  const swipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, gesture) => {
      if (!horizontalSwipe(gesture.dx, gesture.dy)) return false;
      direction.current = gesture.dx < 0;
      return true;
    },
    onPanResponderRelease: () => reveal.current(direction.current),
  }), []);
  const statusColor = status === "Error" ? colors.statusDanger : status === "Needs input" ? colors.statusWarning :
    status === "Finished" ? colors.statusSuccess : status === "Idle" ? colors.foregroundMuted : colors.accent;
  async function run(work: () => Promise<void>, after: () => void) {
    if (busy.current) return;
    busy.current = true; setPending(true); setError("");
    try { await work(); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); return; }
    finally { busy.current = false; setPending(false); }
    after();
  }
  const act = (action: ChatAction) => run(() => applyChatAction(item, action), () => close());
  const openChat = () => {
    if (workspace) { view.navigation.openWorkspace(item.workspace); return; }
    if (!item.ref) return;
    view.navigation.openAgent(item.ref);
    if (item.unread) void run(() => applyChatAction(item, "read"), () => {});
  };
  const caption = sidebarRowDetails(item, { ...display, showProvider: false, showModel: false }, workspace);
  function avatarEditor(which: "project" | "workspace") {
    setDraft(avatars[which === "project" ? projectKey : workspaceKey] || ""); setPanel(which); setError("");
  }
  const renameLabel = workspace ? "Rename workspace" : "Rename chat";
  async function saveTitle() {
    const name = draft.trim();
    if (!name || name === title || busy.current) return;
    await run(() => row.kind === "workspace" ? renameWorkspace(row.item, name) : renameNativeChat(row.item, name), close);
  }
  const copySession=(value:string)=>run(async()=>{if(!await copyToClipboard(value))throw Error("Could not copy session details.");},close);
  const contextDetails=[`Title: ${title}`,`Project: ${item.project.name}`,`Project ref: ${item.project.id}`,`Host: ${item.workspace.hostId}`,`Workspace ID: ${item.workspace.id}`];
  const actions: MenuAction[] = [
    {label:item.pinned ? "Unpin workspace" : "Pin workspace",icon:item.pinned ? "PinOff" : "Pin",run:() => void act(item.pinned ? "unpin" : "pin")},
    ...(!workspace ? [{label:item.unread ? "Mark read" : "Mark unread",icon:item.unread ? "MailOpen" : "Mail",run:() => void act(item.unread ? "read" : "unread")}] : []),
    {label:renameLabel,icon:"Pencil",run:() => { setDraft(title); setError(""); setPanel("rename"); }},
    {label:"Project avatar",icon:"Image",run:() => avatarEditor("project")},
    {label:"Workspace avatar",icon:"Image",run:() => avatarEditor("workspace")},
    ...(!workspace ? [
      {label:"Session details",icon:"Fingerprint",run:()=>setPanel("session")},
      {label:"Copy Paseo ID",icon:"Copy",run:()=>void copySession(row.item.ref!.id)},
      ...(identity ? [
        {label:"Copy all session details",icon:"Copy",run:()=>void copySession(sessionDetails(identity,contextDetails))},
        ...(identity.sessionId ? [{label:"Copy provider session ID",icon:"Copy",run:()=>void copySession(identity.sessionId!)}] : []),
        ...(identity.resumeCommand ? [{label:"Copy provider resume command",icon:"Terminal",run:()=>void copySession(identity.resumeCommand!)}] : []),
        {label:"Copy Paseo attach command (on owning host)",icon:"Terminal",run:()=>void copySession(paseoCommands(identity).attach)},
        ...(paseoCommands(identity).import ? [{label:"Copy Paseo import command (on owning host)",icon:"Terminal",run:()=>void copySession(paseoCommands(identity).import!)}] : []),
      ] : []),
    ] : []),
    {label:"Archive workspace",icon:"Archive",danger:true,divider:true,run:() => setPanel("archive")},
  ].map(action => ({...action,disabled:pending}));
  const workspaceCaption = workspace ? [row.chatCount + (row.chatCount === 1 ? " chat" : " chats"),
    ...(row.workspaceCount ? [row.workspaceCount + " workspaces"] : []), depth ? "Child workspace" : "", caption].filter(Boolean).join(" · ") : [role, caption].filter(Boolean).join(" · ");
  return <View style={{ minWidth: 0, marginHorizontal: 4, marginTop: workspace && !depth ? 8 : 0, marginLeft: 4 + chatIndent(depth), borderLeftWidth: depth ? 1 : 0, borderLeftColor: colors.border }}>
    <View {...swipe.panHandlers} {...(Platform.OS === "web" ? { onMouseEnter: () => hover(true), onMouseLeave: () => hover(false), onContextMenu: (event: { preventDefault(): void; clientX: number; clientY: number }) => { event.preventDefault(); toggleActions(true,{x:event.clientX,y:event.clientY},main.current); } } : {})} style={{ flexDirection: "row", alignItems: "center", paddingLeft: SIDEBAR_AVATAR.inset, borderRadius: 9, backgroundColor: active || editing ? colors.surface2 : hovered || focused ? colors.surface1 : "transparent" }}>
      {workspace && display.showAvatar && <Avatar value={avatars[workspaceKey] || avatars[projectKey]} size={depth ? SIDEBAR_AVATAR.childSize : SIDEBAR_AVATAR.size} initial={Array.from(item.project.name.trim())[0]?.toLocaleUpperCase()} background={avatarColor(projectKey)} />}
      <Pressable ref={node => {main.current = node;}} {...(Platform.OS === "web" ? {onKeyDown:(e:Parameters<typeof contextKey>[0]) => contextKey(e,main.current)} : {})} accessibilityRole="button" accessibilityState={{ selected: active }} {...(Platform.OS === "web" ? {"aria-current":active ? "page" as const : undefined} : {})} accessibilityLabel={[targetLabel, ...(workspace ? [] : [role]), status, caption, ...(providerModel ? [providerModel] : []), ...(unread ? ["Unread"] : [])].join(", ")}
        onFocus={() => focus(true)} onBlur={() => focus(false)} onPress={openChat} onLongPress={event => toggleActions(true,{x:event.nativeEvent.pageX,y:event.nativeEvent.pageY},main.current)} style={({ pressed }) => ({ flex: 1, minWidth: 0, paddingHorizontal: 8, paddingVertical: 6,
          minHeight: sidebarRowHeight(display, compact), flexDirection: compact ? "row" : "column",
          alignItems: compact ? "center" : "stretch", justifyContent: "center", gap: compact ? 6 : 4, opacity: pressed ? 0.78 : 1 })}>
        <Text numberOfLines={1} ellipsizeMode="tail" style={{ flex: compact ? 1 : undefined, minWidth: 0, fontSize: !depth && (workspace || row.kind === "chat" && row.primary) ? 14 : 13, lineHeight: 20, fontWeight: workspace || row.kind === "chat" && row.primary || unread ? "600" : "500", color: colors.foreground }}>{title}</Text>
        {compact ? <View style={{flexDirection: "row", alignItems: "center", gap: 6, maxWidth: "55%", flexShrink: 1, minWidth: 0}}>
          {!!providerModel && <Text numberOfLines={1} ellipsizeMode="tail" style={{ minWidth: 0, flexShrink: 1, fontSize: 11, color: colors.foregroundMuted }}>{providerModel}</Text>}
          <ChatDisplayDetails text={caption} theme={view.theme} />
          {display.showTime && !!item.time && <Text numberOfLines={1} style={{fontSize: 11, color: colors.foregroundMuted}}>{activityTime(item.time)}</Text>}
          {row.kind === "chat" && row.primary && <Text numberOfLines={1} style={{fontSize: 11, color: colors.foregroundMuted}}>Primary</Text>}
          {unread && <Icon name="Mail" size={12} color={colors.accent} />}
          {status !== "Idle" && <Text numberOfLines={1} style={{maxWidth: "35%", fontSize: 11, color: statusColor}}>{status}</Text>}
        </View> : <View style={{flexDirection: "row", alignItems: "center", gap: 4}}>
          {item.pinned && workspace && <Icon name="Pin" size={12} color={colors.foregroundMuted} />}
          {unread && <View accessibilityLabel="Unread" style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.accent }} />}
          <Text numberOfLines={1} ellipsizeMode="tail" style={{ flexShrink: 1, fontSize: depth ? 11 : 12, lineHeight: 17, color: colors.foregroundMuted }}>
            {workspaceCaption}{providerModel ? " · "+providerModel : ""} · <Text style={{ color: statusColor }}>{status}</Text>
          </Text>
          {display.showTime && !!item.time && <Text numberOfLines={1} style={{ flexShrink: 0, fontSize: 11, color: colors.foregroundMuted }}>{activityTime(item.time)}</Text>}
        </View>}
      </Pressable>
      {count > 0 || providerBranch ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open}
        accessibilityLabel={(open ? "Collapse " : "Expand ") + targetLabel} onPress={toggle}
        style={{ width: 44, minHeight: 44, flexDirection:"row", gap:4, alignItems: "center", justifyContent: "center" }}>
        <Icon name={open ? "ChevronDown" : "ChevronRight"} size={14} color={colors.foregroundMuted} />
        {(visibleCount > 0 || providerBranch && providerCount === 0) && <Text style={{fontSize:12,color:colors.foregroundMuted}}>{visibleCount}</Text>}
      </Pressable> : null}
      <Pressable ref={node => {trigger.current = node;}} {...(Platform.OS === "web" ? {onKeyDown:(e:Parameters<typeof contextKey>[0]) => { contextKey(e,trigger.current); if (e.key === "ArrowDown") { e.preventDefault(); toggleActions(true); } }, "aria-haspopup":"menu" as const} : {})} accessibilityLabel={"Actions for " + targetLabel} accessibilityRole="button" accessibilityState={{ expanded: editing }} aria-expanded={editing} onPress={() => toggleActions(!editing)}
        style={{ width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}><Icon name="Ellipsis" size={17} color={colors.foregroundMuted} /></Pressable>
    </View>
    {row.kind === "chat" && providerBranch && open &&
      <ProviderChildren display={display} item={row.item} view={view} depth={depth} onCount={setProviderCount} />}
    {editing && panel === "actions" && <ChatContextMenu title={title} colors={colors} anchor={anchor} actions={actions} error={error} close={close} />}
    {editing && panel !== "actions" && <Sheet open title={panel === "session" ? "Session details" : panel === "rename" ? renameLabel : panel === "archive" ? "Archive workspace" : panel === "project" ? "Project avatar" : "Workspace avatar"} busy={pending} onClose={close}
      colors={{ surface: colors.surface1, border: colors.border, foreground: colors.foreground }}>
      <View style={{ gap: 16, paddingVertical: 4 }}>
      {panel === "session" ? <>
        {contextDetails.map(text=><Text key={text} selectable style={{color:colors.foreground}}>{text}</Text>)}
        {identity ? <SessionFields info={identity} colors={colors} error={error} copy={value=>void run(async()=>{if(!await copyToClipboard(value))throw Error("Could not copy session details.");},()=>{})} />
          : <Text accessibilityRole="alert" style={{color:colors.foregroundMuted}}>{nativeSession?.error || "Loading session details…"}</Text>}
      </> : panel === "rename" ? <>
        <TextInput accessibilityLabel={workspace ? "Workspace name" : "Chat name"} autoFocus selectTextOnFocus
          value={draft} onChangeText={setDraft} editable={!pending} returnKeyType="done" onSubmitEditing={() => void saveTitle()}
          style={{ minHeight: 44, fontSize: 14, paddingHorizontal: 10, color: colors.foreground, borderWidth: 1, borderColor: colors.border, borderRadius: 8 }} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent:"flex-end", gap:8 }}>
          <Button theme={view.theme} label="Cancel" disabled={pending} onPress={close} />
          <Button theme={view.theme} primary label="Save name" disabled={pending || !draft.trim() || draft.trim() === title} onPress={() => void saveTitle()} />
        </View>
      </> : panel === "archive" ? <>
        <Text style={{ fontSize: 14, color: colors.foreground }}>Archive {item.workspaceName} on {item.workspace.hostId}? This archives every chat in the workspace. Paseo may remove its worktree.</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent:"flex-end", gap:8 }}><Button theme={view.theme} label="Cancel" disabled={pending} onPress={() => setPanel("actions")} />
          <Button theme={view.theme} label="Confirm archive" danger disabled={pending} onPress={() => void act("archive")} /></View>
      </> : panel === "project" || panel === "workspace" ? <>
        <Text style={{ color: colors.foreground }}>{panel === "project" ? item.project.name : item.workspaceName} avatar</Text>
        <Text style={{color:colors.foregroundMuted,fontSize:12,lineHeight:18}}>Use up to 6 characters, or an HTTPS image URL.</Text>
        <TextInput accessibilityLabel="Custom avatar" placeholder="Emoji, initials or HTTPS image URL" placeholderTextColor={colors.foregroundMuted} value={draft} onChangeText={setDraft} autoCapitalize="none" maxLength={2048} style={{ minHeight: 44, paddingHorizontal:12, borderWidth:1, borderColor:colors.border, borderRadius:10, color: colors.foreground }} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent:"flex-end", gap:8 }}><Button theme={view.theme} label="Cancel" disabled={pending} onPress={() => setPanel("actions")} />
          <Button theme={view.theme} primary label={draft.trim() ? "Save avatar" : "Use default"} disabled={pending || !validAvatar(draft.trim())}
            onPress={() => void run(() => saveAvatar(avatarKey, draft.trim()), () => close())} /></View>
      </> : null}
      {!!error && <Text accessibilityRole="alert" style={{ color: colors.statusDanger }}>{error}</Text>}
      </View>
    </Sheet>}
    {!editing && !!error && <Text accessibilityRole="alert" style={{ color: colors.statusDanger }}>{error}</Text>}
  </View>;
}
