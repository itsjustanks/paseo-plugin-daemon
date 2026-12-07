import React, { useEffect, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { TAB_IDS, TAB_LABELS, type TabId } from "../shared/tabs";
import { HostIcon, TYPE, SPACE, RADIUS } from "./kit";
import { TAB_ICONS, TabBar } from "./navigation";
export const DESTINATION_GROUPS = [
  { title: "Monitor", ids: ["overview", "host", "processes", "usage"] },
  { title: "Manage", ids: ["workspaces", "connections", "connectors", "zerosub"] },
  { title: "Knowledge", ids: ["skills", "memories", "instructions"] },
  { title: "Customize", ids: ["enhancements", "recommended"] },
  { title: "Support", ids: ["help"] },
] as const;

/** One destination model, with grouped rows on desktop and a labelled picker on mobile. */
export function ToolsNavigation({ theme, rail, active, onSelect }: { theme: PluginTheme; rail: boolean; active: TabId; onSelect(id: TabId): void }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<View>(null), first = useRef<View>(null), wasOpen = useRef(false);
  useEffect(() => {
    if (open || wasOpen.current) {
      const timer = setTimeout(() => ((open ? first : trigger).current as (View & { focus?(): void }) | null)?.focus?.(), 0);
      wasOpen.current = open;
      return () => clearTimeout(timer);
    }
  }, [open]);
  useEffect(() => { setOpen(false); }, [rail]);
  if (rail) return <View style={{ gap: SPACE.md }}>
    <Text style={{ color: theme.colors.foreground, ...TYPE.tabTitle, paddingHorizontal: SPACE.row }}>Tools</Text>
    {DESTINATION_GROUPS.map(group => <View key={group.title} style={{ gap: SPACE.xs }}>
      <Text style={{ color: theme.colors.foregroundMuted, ...TYPE.small, fontWeight: "600", paddingHorizontal: SPACE.row }}>{group.title}</Text>
      <TabBar theme={theme} compact={false} vertical tabs={group.ids} active={active} onSelect={onSelect} />
    </View>)}
  </View>;
  return <View style={{ paddingHorizontal: SPACE.md, paddingVertical: SPACE.xs, borderBottomWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface1 }}>
    <Pressable ref={trigger} accessibilityRole="button" accessibilityLabel={`Tools destination: ${TAB_LABELS[active]}`} {...({ "aria-haspopup": "dialog", "aria-expanded": open } as object)} onPress={() => setOpen(true)}
      style={({ pressed }) => ({ minHeight: 44, flexDirection: "row", alignItems: "center", gap: SPACE.sm, opacity: pressed ? 0.75 : 1 })}>
      <Text style={{ ...TYPE.secondary, color: theme.colors.foregroundMuted }}>Tools</Text>
      <Text accessibilityElementsHidden style={{ color: theme.colors.foregroundMuted }}>/</Text>
      <Text style={{ ...TYPE.control, flex: 1, color: theme.colors.foreground }}>{TAB_LABELS[active]}</Text>
      {HostIcon ? <HostIcon name="ChevronsUpDown" size={16} color={theme.colors.foregroundMuted} /> : <Text style={{ color: theme.colors.foreground }}>⌄</Text>}
    </Pressable>
    <Modal visible={open} transparent animationType="none" onRequestClose={() => setOpen(false)}>
      <Pressable accessibilityLabel="Dismiss destination picker" onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", padding: 16, justifyContent: "center", alignItems: "center" }}>
        <Pressable onPress={event => event.stopPropagation()} style={{ width: "100%", maxWidth: 440, maxHeight: "85%", backgroundColor: theme.colors.surface1, borderRadius: RADIUS.card, padding: SPACE.md }}>
          <Text accessibilityRole="header" style={{ color: theme.colors.foreground, ...TYPE.tabTitle, paddingBottom: SPACE.md }}>Choose a Tools destination</Text>
          <ScrollView>{DESTINATION_GROUPS.map(group => <View key={group.title} style={{ marginBottom: 16 }}>
            <Text style={{ color: theme.colors.foregroundMuted, ...TYPE.small, padding: SPACE.sm }}>{group.title}</Text>
            {group.ids.map(id => <Pressable key={id} ref={id === TAB_IDS[0] ? first : undefined} accessibilityRole="button" accessibilityLabel={TAB_LABELS[id]} {...({ "aria-current": id === active ? "page" : undefined } as object)} onPress={() => { setOpen(false); onSelect(id); }} style={{ minHeight: 44, paddingHorizontal: SPACE.row, flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 8, backgroundColor: id === active ? theme.colors.surface2 : "transparent" }}>{HostIcon && <View style={{ width: 20, alignItems: "center" }}><HostIcon name={TAB_ICONS[id]} size={16} color={theme.colors.foregroundMuted} /></View>}<Text style={{ ...TYPE.secondary, color: id === active ? theme.colors.accent : theme.colors.foreground, fontWeight: id === active ? "600" : "400" }}>{TAB_LABELS[id]}{id === active ? " ✓" : ""}</Text></Pressable>)}
          </View>)}</ScrollView>
          <Pressable accessibilityRole="button" onPress={() => setOpen(false)} style={{ minHeight: 44, padding: 12 }}><Text style={{ color: theme.colors.accent }}>Cancel</Text></Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  </View>;
}
