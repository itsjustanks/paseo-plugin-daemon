import { useMemo, useRef, useState } from "react";
import { Image, PanResponder, Pressable, Text, TextInput, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { applyChatAction, horizontalSwipe, type ChatAction } from "./chat-sidebar-actions";
import type { ListRow } from "./chat-sidebar-model";
import { validAvatar } from "../shared/chat-sidebar-preferences";
import type { ViewProps } from "./sidebar-sdk";
import { treeIndent } from "./design";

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
  return <View style={{ width: size, height: size, borderRadius: size / 2, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: background }}>
    {uri && uri !== failed ? <Image source={{ uri }} resizeMode="cover" onError={() => fail(uri)} style={{ width: size, height: size }} />
      : <Text numberOfLines={1} style={{ color: "#fff", fontWeight: "700", fontSize: size / 2.4 }}>{(!uri && value) || initial}</Text>}
  </View>;
}

type Props = { row: ListRow; view: ViewProps; toggle(): void; editing: boolean; edit(open: boolean): void;
  avatars: Record<string, string>; saveAvatar(id: string, value: string): Promise<void> };

export function ChatRow({ row, view, toggle, editing, edit, avatars, saveAvatar }: Props) {
  const { item, depth, open, count } = row, { colors } = view.theme;
  const [panel, setPanel] = useState<"actions" | "archive" | "project" | "workspace">("actions");
  const [draft, setDraft] = useState(""), [error, setError] = useState(""), [pending, setPending] = useState(false);
  const busy = useRef(false);
  const active = view.active.agent?.key === item.key;
  const workspaceKey = "workspace:" + item.workspace.key, projectKey = item.project.id;
  const avatarKey = panel === "workspace" ? workspaceKey : projectKey;
  const toggleActions = (next: boolean) => { if (busy.current) return; setPanel("actions"); setError(""); edit(next); };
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
  const statusColor = item.status === "Error" ? colors.statusDanger : item.status === "Needs input" ? colors.statusWarning :
    item.status === "Finished" ? colors.statusSuccess : item.status === "Idle" ? colors.foregroundMuted : colors.accent;
  async function run(work: () => Promise<void>, after: () => void) {
    if (busy.current) return;
    busy.current = true; setPending(true); setError("");
    try { await work(); after(); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { busy.current = false; setPending(false); }
  }
  const act = (action: ChatAction) => run(() => applyChatAction(item, action), () => edit(false));
  const openChat = () => {
    view.navigation.openAgent(item.ref);
    if (item.unread) void run(() => applyChatAction(item, "read"), () => {});
  };
  const caption = [item.project.name, item.branch].filter(Boolean).join(" · ");
  const avatarSize = depth ? 28 : 36;
  function avatarEditor(which: "project" | "workspace") {
    setDraft(avatars[which === "project" ? projectKey : workspaceKey] || ""); setPanel(which); setError("");
  }
  return <View style={{ marginHorizontal: 4, marginLeft: 4 + treeIndent(depth), borderLeftWidth: depth ? 2 : 0, borderLeftColor: colors.border }}>
    <View {...swipe.panHandlers} style={{ flexDirection: "row", alignItems: "center", borderRadius: 9, backgroundColor: active || editing ? colors.surface2 : "transparent" }}>
      {count > 0 ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={(open ? "Collapse " : "Expand ") + item.title}
        onPress={toggle} style={{ minWidth: 44, minHeight: 44, justifyContent: "center", alignItems: "center" }}>
        <Icon name={open ? "ChevronDown" : "ChevronRight"} size={19} color={colors.foreground} />
      </Pressable> : <View style={{ width: 44 }} />}
      <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={[item.title, item.status, caption].join(", ")}
        onPress={openChat} onLongPress={() => toggleActions(true)} style={({ pressed }) => ({ flex: 1, minWidth: 0, paddingHorizontal: 6, paddingVertical: 7,
          minHeight: 54, flexDirection: "row", alignItems: "center", gap: 8, opacity: pressed ? 0.78 : 1 })}>
        <View style={{ width: 36, alignItems: "center" }}><Avatar value={avatars[workspaceKey] || avatars[projectKey]} size={avatarSize} initial={Array.from(item.project.name.trim())[0]?.toLocaleUpperCase()} background={avatarColor(projectKey)} />
          {item.unread && <View accessibilityLabel="Unread" style={{ position: "absolute", top: -1, right: -1, width: 11, height: 11, borderRadius: 6, borderWidth: 2, borderColor: colors.surface0, backgroundColor: colors.accent }} />}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
            {item.pinned && <Icon name="Pin" size={12} color={colors.foregroundMuted} />}
            <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, lineHeight: 20, fontWeight: item.unread ? "700" : "600", color: colors.foreground }}>{item.title}</Text>
            <Text numberOfLines={1} style={{ fontSize: 11, color: colors.foregroundMuted }}>{activityTime(item.time)}</Text>
          </View>
          <Text numberOfLines={1} style={{ fontSize: 12, lineHeight: 17, color: colors.foregroundMuted }}><Text style={{ color: statusColor }}>{item.status}</Text> · {caption}</Text>
        </View>
      </Pressable>
      <Pressable accessibilityLabel={"Actions for " + item.title} accessibilityRole="button" accessibilityState={{ expanded: editing }} onPress={() => toggleActions(!editing)}
        style={{ width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}><Icon name="Ellipsis" size={17} color={colors.foregroundMuted} /></Pressable>
    </View>
    {editing && <View style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: colors.surface1 }}>
      {panel === "archive" ? <>
        <Text style={{ fontSize: 14, color: colors.foreground }}>Archive {item.workspaceName} on {item.workspace.hostId}? This archives every chat in the workspace. Paseo may remove its worktree.</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}><RowButton label="Cancel" colors={colors} disabled={pending} press={() => setPanel("actions")} />
          <RowButton label="Confirm archive" colors={colors} danger disabled={pending} press={() => void act("archive")} /></View>
      </> : panel === "project" || panel === "workspace" ? <>
        <Text style={{ color: colors.foreground }}>{panel === "project" ? item.project.name : item.workspaceName} avatar</Text>
        <TextInput accessibilityLabel="Custom avatar" placeholder="Emoji, initials or HTTPS image URL" placeholderTextColor={colors.foregroundMuted} value={draft} onChangeText={setDraft} autoCapitalize="none" maxLength={2048} style={{ minHeight: 44, color: colors.foreground }} />
        <View style={{ flexDirection: "row" }}><RowButton label="Cancel" colors={colors} disabled={pending} press={() => setPanel("actions")} />
          <RowButton label={draft.trim() ? "Save avatar" : "Use default"} colors={colors} disabled={pending || !validAvatar(draft.trim())}
            press={() => void run(() => saveAvatar(avatarKey, draft.trim()), () => edit(false))} /></View>
      </> : <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        <RowButton colors={colors} disabled={pending} label={item.pinned ? "Unpin workspace" : "Pin workspace"} press={() => void act(item.pinned ? "unpin" : "pin")} />
        <RowButton colors={colors} disabled={pending} label={item.unread ? "Mark read" : "Mark unread"} press={() => void act(item.unread ? "read" : "unread")} />
        <RowButton colors={colors} disabled={pending} label="Project avatar" press={() => avatarEditor("project")} />
        <RowButton colors={colors} disabled={pending} label="Workspace avatar" press={() => avatarEditor("workspace")} />
        <RowButton colors={colors} disabled={pending} label="Archive workspace" danger press={() => setPanel("archive")} />
      </View>}
    </View>}
    {!!error && <Text accessibilityRole="alert" style={{ color: colors.statusDanger }}>{error}</Text>}
  </View>;
}
