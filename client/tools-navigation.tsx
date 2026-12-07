import React, { useEffect, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { TAB_IDS, TAB_LABELS, type TabId } from "../shared/tabs";
import { TabBar } from "./navigation";
export const DESTINATION_GROUPS = [
  { title: "Monitor", ids: ["overview", "host", "processes", "usage"] },
  { title: "Manage", ids: ["workspaces", "connections", "connectors"] },
  { title: "Knowledge", ids: ["skills", "memories"] },
  { title: "Support", ids: ["help", "enhancements"] },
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
  if (rail) return <View style={{ gap: 24 }}>
    <Text style={{ color: theme.colors.foreground, fontSize: 18, fontWeight: "700", paddingHorizontal: 12 }}>Tools</Text>
    {DESTINATION_GROUPS.map(group => <View key={group.title} style={{ gap: 8 }}>
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, paddingHorizontal: 12 }}>{group.title}</Text>
      <TabBar theme={theme} compact={false} vertical tabs={group.ids} active={active} onSelect={onSelect} />
    </View>)}
  </View>;
  return <View style={{ padding: 12, borderBottomWidth: 1, borderColor: theme.colors.border }}>
    <Pressable ref={trigger} accessibilityRole="button" accessibilityLabel={`Tools destination: ${TAB_LABELS[active]}`} {...({ "aria-haspopup": "dialog", "aria-expanded": open } as object)} onPress={() => setOpen(true)} style={{ minHeight: 56, padding: 12, borderRadius: 8, backgroundColor: theme.colors.surface1, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      <View><Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>Tools destination</Text><Text style={{ color: theme.colors.foreground, fontSize: 16, fontWeight: "600" }}>{TAB_LABELS[active]}</Text></View><Text style={{ color: theme.colors.foregroundMuted }}>⌄</Text>
    </Pressable>
    <Modal visible={open} transparent animationType="none" onRequestClose={() => setOpen(false)}>
      <Pressable accessibilityLabel="Dismiss destination picker" onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", padding: 16, justifyContent: "center", alignItems: "center" }}>
        <Pressable onPress={event => event.stopPropagation()} style={{ width: "100%", maxWidth: 440, maxHeight: "85%", backgroundColor: theme.colors.surface1, borderRadius: 12, padding: 16 }}>
          <Text accessibilityRole="header" style={{ color: theme.colors.foreground, fontSize: 20, fontWeight: "600", paddingBottom: 16 }}>Choose a Tools destination</Text>
          <ScrollView>{DESTINATION_GROUPS.map(group => <View key={group.title} style={{ marginBottom: 16 }}>
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, padding: 8 }}>{group.title}</Text>
            {group.ids.map(id => <Pressable key={id} ref={id === TAB_IDS[0] ? first : undefined} accessibilityRole="button" accessibilityLabel={TAB_LABELS[id]} {...({ "aria-current": id === active ? "page" : undefined } as object)} onPress={() => { setOpen(false); onSelect(id); }} style={{ minHeight: 44, padding: 12, borderRadius: 8, backgroundColor: id === active ? theme.colors.surface2 : "transparent" }}><Text style={{ color: id === active ? theme.colors.accent : theme.colors.foreground, fontWeight: id === active ? "600" : "400" }}>{TAB_LABELS[id]}{id === active ? " ✓" : ""}</Text></Pressable>)}
          </View>)}</ScrollView>
          <Pressable accessibilityRole="button" onPress={() => setOpen(false)} style={{ minHeight: 44, padding: 12 }}><Text style={{ color: theme.colors.accent }}>Cancel</Text></Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  </View>;
}
