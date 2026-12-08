import { useRef, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { useSettings, type SettingsState } from "@getpaseo/plugin/client";
import { SettingsCard, SettingsSection } from "@getpaseo/plugin/client/ui";
import { Icon } from "@getpaseo/plugin/client/react-native";
import { chatPreferences, groupModes, type GroupMode } from "../shared/chat-sidebar-preferences";
import { SPACE, TYPE } from "./design";
import { Sheet } from "./feedback";
import { Button } from "./kit";

type Preferences = SettingsState<typeof chatPreferences.schema>;
const descriptions: Record<GroupMode, string> = {
  Activity: "Pinned in your order, then unread, attention, working and done by recent activity; idle A–Z.",
  Recent: "Put the workspace with the latest chat activity first.",
  Project: "Keep workspaces from the same project together.",
  Workspace: "List workspaces alphabetically.",
  Status: "Group workspaces by the highest-priority chat status.",
};

function Choices({ theme, prefs, done }: { theme: PluginTheme; prefs: Preferences; done?(): void }) {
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
        {...(Platform.OS === "web" ? {onKeyDown:(event:{key:string;repeat?:boolean;preventDefault():void})=>{if(event.key === " " || event.key === "Spacebar"){event.preventDefault();if(!event.repeat && !disabled) void select(mode);}}} : {})}
        aria-checked={checked} aria-disabled={disabled} accessibilityState={{ checked, disabled }} disabled={disabled} onPress={() => { void select(mode); }}
        style={({ pressed }) => ({ minHeight: 48, paddingVertical: SPACE.sm, paddingHorizontal: SPACE.md, gap: SPACE.row,
          flexDirection: "row", alignItems: "center", borderTopWidth: i ? 1 : 0, borderColor: c.border,
          backgroundColor: pressed ? c.surface2 : "transparent" })}>
        <View style={{ flex: 1, minWidth: 0, gap: SPACE.xs }}>
          <Text style={{ ...TYPE.control, color: c.foreground }}>{mode}</Text>
          <Text style={{ ...TYPE.small, color: c.foregroundMuted }}>{descriptions[mode]}</Text>
        </View>
        <View style={{ width: 22, alignItems: "center" }}>{checked && <Icon name="Check" size={18} color={c.accent} />}</View>
      </Pressable>;
    })}
    {!!(ready.saveError || error) && <Text accessibilityRole="alert" style={{ color: c.statusDanger, padding: SPACE.row }}>{ready.saveError || error}</Text>}
  </View>;
}

export function ChatGroupingSheet({ theme, prefs, close, openTree, manageFolders }: { theme: PluginTheme; prefs: Preferences; close(): void; openTree(): void; manageFolders?(): void }) {
  return <Sheet open title="Chat settings" onClose={close} busy={prefs.saving} contentContainerStyle={{padding:0,gap:0}}
    colors={{ surface: theme.colors.surface1, border: theme.colors.border, foreground: theme.colors.foreground }}>
    <Choices theme={theme} prefs={prefs} done={close} />
    {manageFolders && <Button theme={theme} label="Manage chat folders" icon="Folders" onPress={manageFolders}/>}
    <Text style={{paddingHorizontal:16,color:theme.colors.foregroundMuted,fontSize:12}}>Working now includes running chats and active background work. Failed today requires a current error and that chat’s activity since local midnight; missing dates are excluded.</Text>
    <View style={{padding:16,gap:8}}><Button theme={theme} label="Browse project hierarchy" icon="FolderTree" onPress={openTree} disabled={prefs.saving} />
    <Button theme={theme} label="Close" onPress={close} disabled={prefs.saving} /></View>
  </Sheet>;
}

export function ChatsSettings({ theme }: { theme: PluginTheme }) {
  const prefs = useSettings(chatPreferences);
  return <SettingsSection title="Group chats by" info="Applies to the Chats sidebar on this host.">
    <SettingsCard><Choices theme={theme} prefs={prefs} /></SettingsCard>
  </SettingsSection>;
}
