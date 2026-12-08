import { useRef, useState } from "react";
import { Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { useSettings } from "@getpaseo/plugin/client";
import { SettingsAction, SettingsCard, SettingsSection, SettingsSelect, SettingsSwitch } from "@getpaseo/plugin/client/ui";
import { chatPreferences, defaultSidebarDisplay, resetSidebarDisplay, type SidebarDisplay } from "../shared/chat-sidebar-preferences";
import { sidebarRowDetails, sidebarRowHeight } from "./chat-display";

const fields = [
  ["showWorkspace", "Workspace name on chat rows", "Keep the chat title first; add its workspace name to the details."],
  ["showBranch", "Branch", "Show the branch when the connected host supplies it."],
  ["showProject", "Project", "Show the project name in row details."],
  ["showHost", "Host", "Show the machine name when available."],
  ["showTime", "Last activity", "Show a timestamp when the host supplies activity."],
  ["showAvatar", "Workspace avatars", "Show custom workspace or project avatars beside workspace rows."],
  ["showProvider", "Provider on chat rows", "Show the session provider when available. Workspaces have no single provider."],
  ["showModel", "Model on chat rows", "Show the session model when available; no model is inferred."],
] as const;
const organization = [
  ["showFolders", "Show folder tabs", "All, Attention, Pinned and Unread. Turning this off shows all chats."],
  ["showSectionCounts", "Show section counts", "Display the number of root workspaces in each group."],
  ["stickySections", "Keep section headings visible", "Keep the current group heading visible while scrolling."],
] as const;
const example = { workspaceName: "Payments", branch: "feature/receipts", project: {name: "Acme"}, workspace: {hostId: "dev-host"}, hostLabel: "Dev server", provider: "Codex", model: "Example model" };

export function ChatDisplaySettings({ theme }: { theme: PluginTheme }) {
  const prefs = useSettings(chatPreferences);
  const busy = useRef(false);
  const [pending, setPending] = useState(false), [error, setError] = useState("");
  const c = theme.colors;
  if (prefs.status === "loading") return <Text style={{ color: c.foregroundMuted }}>Loading sidebar display…</Text>;
  if (prefs.status !== "ready") return <SettingsSection title="Sidebar display"><SettingsCard>
    <Text accessibilityRole="alert" style={{ color: c.statusDanger }}>{prefs.error}</Text>
    <SettingsAction label="Reload sidebar display" actionLabel="Reload" onPress={() => { void prefs.reload(); }} />
  </SettingsCard></SettingsSection>;
  const ready = prefs, display = { ...defaultSidebarDisplay, ...ready.values.display };
  const disabled = ready.saving || pending;
  async function save(patch?: Partial<SidebarDisplay>) {
    if (busy.current || ready.saving) return;
    busy.current = true; setPending(true); setError("");
    try {
      const values = patch ? { ...ready.values, display: { ...display, ...patch } } : resetSidebarDisplay(ready.values);
      if (!await ready.save(values, ready.revision)) setError("Couldn’t save sidebar display. Reload preferences and try again.");
    } catch { setError("Couldn’t save sidebar display. Reload preferences and try again."); }
    finally { busy.current = false; setPending(false); }
  }
  return <>
    <SettingsSection title="Sidebar row details" info="Saved on this host and shared across devices. Child chats stay on one line; details truncate to leave space for the title. Status and unread indicators stay visible.">
      <SettingsCard>{fields.map(([key, label, hint]) => <SettingsSwitch key={key} label={label} hint={hint} value={display[key]} disabled={disabled} onValueChange={value => { void save({[key]: value}); }} />)}</SettingsCard>
    </SettingsSection>
    <SettingsSection title="Sidebar layout" info="Grouping and its ordering rules are controlled by Group chats by above. Activity keeps your manual pinned order.">
      <SettingsCard>
        <SettingsSelect<SidebarDisplay["density"]> label="Row spacing" hint="Compact keeps child taps at least 44 points high. Comfortable adds breathing room."
          value={display.density} options={[{label: "Compact", value: "compact"}, {label: "Comfortable", value: "comfortable"}]} disabled={disabled} onValueChange={density => { void save({density}); }} />
        {organization.map(([key, label, hint]) => <SettingsSwitch key={key} label={label} hint={hint} value={display[key]} disabled={disabled} onValueChange={value => { void save({[key]: value}); }} />)}
      </SettingsCard>
    </SettingsSection>
    <SettingsSection title="Display example" info="Illustrative values, updated from saved preferences. The model below is an example, not a detected session.">
      <SettingsCard><View style={{ padding: 12, gap: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: sidebarRowHeight(display, false) }}>
          {display.showAvatar && <Text accessibilityLabel="Example workspace avatar" style={{ color: c.accent }}>●</Text>}
          <View style={{ flex: 1, minWidth: 0 }}><Text numberOfLines={1} style={{ color: c.foreground, fontWeight: "600" }}>Payments</Text>
            <Text numberOfLines={1} style={{ color: c.foregroundMuted }}>{sidebarRowDetails(example, display, true) || "2 chats"}</Text></View>
          {display.showTime && <Text style={{ color: c.foregroundMuted }}>2:45 PM</Text>}
        </View>
        <View style={{ flexDirection: "row", gap: 6, alignItems: "center", minHeight: sidebarRowHeight(display, true), paddingLeft: 12 }}>
          <Text numberOfLines={1} style={{ flex: 1, color: c.foreground }}>Fix receipts</Text>
          {!!sidebarRowDetails(example, display, false) && <Text numberOfLines={1} style={{ maxWidth: "40%", flexShrink: 1, color: c.foregroundMuted }}>{sidebarRowDetails(example, display, false)}</Text>}
          {display.showTime && <Text style={{ color: c.foregroundMuted }}>2:45 PM</Text>}
        </View>
      </View></SettingsCard>
    </SettingsSection>
    <SettingsSection title="Reset sidebar display" info="Resets row fields, spacing, folder-tab visibility and heading display. Preserves grouping, pinned order, custom avatars and all folders. Sidebar+ settings are separate and are never changed.">
      <SettingsCard>
        <SettingsAction label="Restore default display" actionLabel="Reset display" disabled={disabled} onPress={() => { void save(); }} />
        <SettingsAction label="Reload sidebar preferences" actionLabel="Reload" disabled={disabled} onPress={() => { setError(""); void ready.reload(); }} />
      </SettingsCard>
      {!!(error || ready.saveError) && <Text accessibilityRole="alert" style={{ color: c.statusDanger }}>{error || ready.saveError}</Text>}
    </SettingsSection>
  </>;
}
