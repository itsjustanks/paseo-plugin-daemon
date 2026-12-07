import React, { useEffect, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { TAB_IDS, TAB_LABELS, type TabId } from "../shared/tabs";
import { DEFAULT_TUCKED, setTucked, useTucked } from "./sidebar-preferences";

export function SidebarSettings({ theme }: { theme: PluginTheme }) {
  const tucked = useTucked();
  return <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
    <Text accessibilityRole="header" style={{ color: theme.colors.foreground, fontSize: 24, fontWeight: "700" }}>Paseo Enhancements</Text>
    <Text style={{ color: theme.colors.foregroundMuted }}>Tools sidebar</Text>
    <Text style={{ color: theme.colors.foreground }}>Keep frequent destinations visible and tuck the rest into ••• More. The selected destination stays visible. These controls apply to Tools navigation; Paseo’s global sidebar remains managed by Paseo.</Text>
    <Text style={{ color: theme.colors.foregroundMuted }}>Preferences are saved in this browser. Native clients and clients without browser storage keep them for this session.</Text>
    {TAB_IDS.map(id => <Pressable key={id} accessibilityRole="switch" accessibilityLabel={`Keep ${TAB_LABELS[id]} visible`} accessibilityState={{ checked: !tucked.includes(id) }} {...({ "aria-checked": !tucked.includes(id) } as object)} onPress={() => setTucked(tucked.includes(id) ? tucked.filter(item => item !== id) : [...tucked, id])} style={{ padding: 12, minHeight: 48, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
      <Text style={{ color: theme.colors.foreground, flex: 1 }}>{TAB_LABELS[id]}</Text><Text style={{ color: theme.colors.accent }}>{tucked.includes(id) ? "In More" : "Visible"}</Text>
    </Pressable>)}
    <Pressable accessibilityRole="button" onPress={() => setTucked(DEFAULT_TUCKED)} style={{ padding: 12, minHeight: 44 }}><Text style={{ color: theme.colors.accent }}>Restore defaults</Text></Pressable>
  </ScrollView>;
}

export function SidebarNavigation({ theme, active, onSelect, vertical }: { theme: PluginTheme; active: TabId; onSelect(id: TabId): void; vertical: boolean }) {
  const tucked = useTucked();
  const [open, setOpen] = useState(false);
  const trigger = useRef<View>(null);
  const first = useRef<View>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open || wasOpen.current) {
      const timer = setTimeout(() => ((open ? first : trigger).current as (View & { focus?(): void }) | null)?.focus?.(), 0);
      wasOpen.current = open;
      return () => clearTimeout(timer);
    }
  }, [open]);
  const close = () => { setOpen(false); };
  const visible = TAB_IDS.filter(id => !tucked.includes(id) || id === active);
  const item = (id: TabId, index: number) => <Pressable key={id} ref={open && index === 0 ? first : undefined} accessibilityRole="button" accessibilityLabel={TAB_LABELS[id]} {...({ "aria-selected": id === active } as object)} accessibilityState={{ selected: id === active }} onPress={() => { close(); onSelect(id); }} style={{ minHeight: 44, padding: 12, borderRadius: 8, backgroundColor: id === active ? theme.colors.surface2 : "transparent", justifyContent: "center" }}>
    <Text style={{ color: id === active ? theme.colors.accent : theme.colors.foreground, fontWeight: id === active ? "700" : "400" }}>{TAB_LABELS[id]}</Text>
  </Pressable>;
  return <View accessibilityLabel="Tools navigation" style={{ flexDirection: vertical ? "column" : "row", flexWrap: "wrap", gap: 4, padding: 8, borderBottomWidth: vertical ? 0 : 1, borderColor: theme.colors.border }}>
    {visible.map((id, index) => item(id, index + 1))}
    <Pressable ref={trigger} accessibilityRole="button" accessibilityLabel="More Tools destinations" accessibilityState={{ expanded: open }} {...({ "aria-expanded": open, "aria-haspopup": "dialog" } as object)} onPress={() => setOpen(true)} style={{ minHeight: 44, padding: 12, justifyContent: "center" }}><Text style={{ color: theme.colors.foreground }}>••• More</Text></Pressable>
    <Modal visible={open} transparent animationType="none" onRequestClose={close} onDismiss={() => (trigger.current as View & { focus?(): void })?.focus?.()}>
      <Pressable accessibilityLabel="Dismiss More destinations" onPress={close} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", padding: 16, justifyContent: "center", alignItems: "center" }}>
        <Pressable accessibilityRole="none" onPress={event => event.stopPropagation()} style={{ width: "100%", maxWidth: 420, maxHeight: "85%", backgroundColor: theme.colors.surface1, borderRadius: 12, padding: 12 }}>
          <Text accessibilityRole="header" style={{ color: theme.colors.foreground, fontSize: 20, padding: 12 }}>More destinations</Text>
          <ScrollView>{TAB_IDS.filter(id => tucked.includes(id)).map(item)}{!tucked.length && <Text style={{ color: theme.colors.foregroundMuted, padding: 12 }}>All destinations are visible.</Text>}</ScrollView>
          <Pressable accessibilityRole="button" onPress={close} style={{ minHeight: 44, padding: 12 }}><Text style={{ color: theme.colors.accent }}>Close</Text></Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  </View>;
}
