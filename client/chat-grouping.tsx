import { useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { useSettings, type SettingsState } from "@getpaseo/plugin/client";
import { SettingsCard, SettingsSection } from "@getpaseo/plugin/client/ui";
import { Icon } from "@getpaseo/plugin/client/react-native";
import { chatPreferences, groupModes, type GroupMode } from "../shared/chat-sidebar-preferences";
import { RADIUS, SPACE, TYPE } from "./design";
import { tabActivation } from "./tab-activation";
import { Sheet } from "./feedback";
import { Button } from "./kit";

type Preferences = SettingsState<typeof chatPreferences.schema>;
const descriptions: Record<GroupMode, string> = {
  Activity: "Keep pinned workspaces first and sort the rest by activity.",
  Recent: "Put the workspace with the latest chat activity first.",
  Project: "Keep workspaces from the same project together.",
  Workspace: "List workspaces alphabetically.",
  Status: "Group workspaces by the highest-priority chat status.",
};

function Choices({ theme, prefs, done, compact = false }: { theme: PluginTheme; prefs: Preferences; done?(): void; compact?: boolean }) {
  const c = theme.colors;
  const inFlight = useRef(false);
  const [saving, setSaving] = useState(false), [error, setError] = useState("");
  if (prefs.status === "loading") return <Text style={{ color: c.foregroundMuted, padding: SPACE.md }}>Loading chat preferences…</Text>;
  if (prefs.status !== "ready") return <View style={{ padding: SPACE.md, gap: SPACE.sm }}>
    <Text accessibilityRole="alert" style={{ color: c.foreground }}>{prefs.error}</Text>
    <Button theme={theme} label="Reload preferences" onPress={() => { void prefs.reload(); }} />
  </View>;
  const ready = prefs;
  async function select(mode: GroupMode) {
    if (inFlight.current || ready.saving) return;
    if (mode === ready.values.group) { done?.(); return; }
    inFlight.current = true; setSaving(true); setError("");
    try {
      if (await ready.save({ ...ready.values, group: mode }, ready.revision)) done?.();
      else setError("Couldn’t save the grouping.");
    } catch { setError("Couldn’t save the grouping."); }
    finally { inFlight.current = false; setSaving(false); }
  }
  return <View accessibilityRole="radiogroup" accessibilityLabel="Chat grouping">
    {groupModes.map((mode, i) => {
      const checked = ready.values.group === mode, disabled = ready.saving || saving;
      return <Pressable key={mode} accessibilityRole="radio" accessibilityLabel={mode} accessibilityHint={descriptions[mode]}
        {...tabActivation(() => { if (!disabled) void select(mode); })}
        aria-checked={checked} aria-disabled={disabled} accessibilityState={{ checked, disabled }} disabled={disabled}
        style={({ pressed }) => ({ minHeight: compact ? 44 : 48, paddingVertical: SPACE.sm, paddingHorizontal: SPACE.md, gap: SPACE.row,
          flexDirection: "row", alignItems: "center", borderTopWidth: i ? 1 : 0, borderColor: c.border,
          backgroundColor: pressed || (compact && checked) ? c.surface2 : "transparent" })}>
        <View style={{ flex: 1, minWidth: 0, gap: SPACE.xs }}>
          <Text style={{ ...TYPE.control, color: c.foreground }}>{mode}</Text>
          {!compact && <Text style={{ ...TYPE.small, color: c.foregroundMuted }}>{descriptions[mode]}</Text>}
        </View>
        <View style={{ width: 22, alignItems: "center" }}>{checked && <Icon name="Check" size={18} color={c.accent} />}</View>
      </Pressable>;
    })}
    {!!(ready.saveError || error) && <Text accessibilityRole="alert" style={{ color: c.statusDanger, padding: SPACE.row }}>{ready.saveError || error}</Text>}
  </View>;
}

export function ChatGroupingSheet({ theme, prefs, close, openTree, manageFolders, newFolder, reorderPinned }: { theme: PluginTheme; prefs: Preferences; close(): void; openTree(): void; manageFolders?(): void; newFolder?(): void; reorderPinned?(): void }) {
  const c = theme.colors;
  const sectionTitle = { ...TYPE.control, color: c.foregroundMuted };
  const card = { borderWidth: 1, borderColor: c.border, borderRadius: RADIUS.control, overflow: "hidden" as const, backgroundColor: c.surface0 };
  const links = [
    ...(newFolder ? [{ label: "New folder", icon: "FolderPlus", open: newFolder }] : []),
    ...(reorderPinned ? [{ label: "Reorder pinned chats", icon: "ArrowDownUp", open: reorderPinned }] : []),
    ...(manageFolders ? [{ label: "Manage chat folders", icon: "Folders", open: manageFolders }] : []),
    { label: "Browse project hierarchy", icon: "FolderTree", open: openTree },
  ];
  return <Sheet open title="Chat settings" onClose={close} busy={prefs.saving} fallbackCloseLabel="Close chat settings"
    contentContainerStyle={{padding: SPACE.md, gap: SPACE.md}} colors={{ surface: c.surface1, border: c.border, foreground: c.foreground }}>
    <View style={{gap: SPACE.sm}}>
      <Text accessibilityRole="header" style={sectionTitle}>Group chats by</Text>
      <View style={card}><Choices theme={theme} prefs={prefs} done={close} compact /></View>
      {prefs.status === "ready" && <Text style={{ ...TYPE.small, color: c.foregroundMuted }}>{descriptions[prefs.values.group]}</Text>}
    </View>
    <View style={{gap: SPACE.sm}}>
      <Text accessibilityRole="header" style={sectionTitle}>Sidebar actions</Text>
      <View style={card}>{links.map((link, i) =>
        <Pressable key={link.label} accessibilityRole="button" accessibilityLabel={link.label} disabled={prefs.saving} onPress={link.open}
          style={({pressed}) => ({minHeight: 44, flexDirection: "row", alignItems: "center", gap: SPACE.row, paddingHorizontal: SPACE.md,
            paddingVertical: SPACE.sm, borderTopWidth: i ? 1 : 0, borderColor: c.border, backgroundColor: pressed ? c.surface2 : "transparent"})}>
          <Icon name={link.icon} size={16} color={c.foregroundMuted} />
          <Text style={{...TYPE.body, flex: 1, color: c.foreground}}>{link.label}</Text>
          <Icon name="ChevronRight" size={14} color={c.foregroundMuted} />
        </Pressable>
      )}</View>
    </View>
  </Sheet>;
}

export function ChatsSettings({ theme }: { theme: PluginTheme }) {
  const prefs = useSettings(chatPreferences);
  return <SettingsSection title="Group chats by" info="Applies to the Chats sidebar on this host.">
    <SettingsCard><Choices theme={theme} prefs={prefs} /></SettingsCard>
  </SettingsSection>;
}
