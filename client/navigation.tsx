import React, { useState } from "react";
import { Pressable, ScrollView, Text, View, type LayoutChangeEvent } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { TAB_IDS, TAB_LABELS, type TabId } from "../shared/tabs";
import { HostIcon, TYPE, SPACE, RADIUS } from "./kit";


type Theme = PluginTheme;

/** Task-focused destinations. Legacy links follow the moved sections in shared/tabs.ts. */
export const TAB_ICONS: Record<TabId, string> = {
  overview: "LayoutDashboard", host: "Server", usage: "Flame", processes: "Cpu", workspaces: "FolderTree", connections: "Network",
  connectors: "Plug", skills: "Sparkles", memories: "Brain", help: "CircleHelp", enhancements: "PanelLeft",
};
export { TAB_IDS, type TabId };

/** About what one tab needs with its label (icon, name, padding); used to decide when navigation needs to scroll. */
const LABELLED_TAB_WIDTH = 120;

/** Keep labels readable; narrow navigation scrolls horizontally when needed. */
export function TabBar({ theme, compact, tabs, active, onSelect, vertical = false }: { theme: Theme; compact: boolean; vertical?: boolean; tabs: readonly TabId[]; active: TabId; onSelect: (id: TabId) => void }) {
  const [width, setWidth] = useState<number | null>(null);
  const tight = !vertical && (compact || (width !== null && width < tabs.length * LABELLED_TAB_WIDTH));
  const onLayout = (event: LayoutChangeEvent) => {
    const next = Math.round(event.nativeEvent.layout.width);
    if (next !== width) setWidth(next);
  };
  const items = tabs.map((id) => {
    const label = TAB_LABELS[id];
    const selected = id === active;
    const color = selected ? theme.colors.accent : theme.colors.foregroundMuted;
    return (
      <Pressable
        key={id}
        accessibilityRole="tab"
        accessibilityLabel={label}
        accessibilityState={{ selected }}
        {...({ "aria-selected": selected } as object)}
        onPress={() => onSelect(id)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: vertical ? "flex-start" : "center",
          ...(vertical ? {} : { minWidth: 88 }),
          gap: SPACE.xs,
          paddingHorizontal: tight ? SPACE.sm : SPACE.row,
          paddingVertical: vertical ? SPACE.sm : SPACE.row,
          minHeight: 44,
          marginBottom: vertical ? 0 : -1,
          borderBottomWidth: vertical ? 0 : 2,
          borderRadius: vertical ? RADIUS.control : 0,
          backgroundColor: vertical && selected ? theme.colors.surface2 : "transparent",
          ...(vertical ? { borderLeftWidth: 2, borderLeftColor: selected ? theme.colors.accent : "transparent" } : {}),
          borderColor: selected ? theme.colors.accent : "transparent",
          ...(tight ? { flexShrink: 0 } : {}),
        }}
      >
        {HostIcon && !tight ? <HostIcon name={TAB_ICONS[id]} size={16} color={color} /> : null}
        <Text numberOfLines={vertical ? undefined : 1} style={{ ...TYPE.secondary, flexShrink: 1, color: selected ? theme.colors.accent : theme.colors.foreground, fontWeight: selected ? "600" : "400" }}>{label}</Text>
      </Pressable>
    );
  });
  if (vertical) return <View accessibilityRole="tablist" accessibilityLabel="Tools navigation" style={{ gap: SPACE.hair }}>{items}</View>;
  const bar = { flexDirection: "row" as const, borderBottomWidth: 1, borderColor: theme.colors.border, marginTop: 0, marginBottom: 0 };
  if (tight) {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator accessibilityRole="tablist" accessibilityLabel="Tools navigation" onLayout={onLayout} style={{ ...bar, flexGrow: 0 }}>
        {items}
      </ScrollView>
    );
  }
  return <View accessibilityRole="tablist" accessibilityLabel="Tools navigation" onLayout={onLayout} style={bar}>{items}</View>;
}

export const PROCESS_PIVOTS = [
  { id: "all", label: "All processes" },
  { id: "jobs", label: "Heavy jobs" },
  { id: "browsers", label: "Browsers" },
  { id: "housekeeping", label: "Housekeeping" },
] as const;
export type ProcessPivot = typeof PROCESS_PIVOTS[number]["id"];

/** Keep every destination named, including in a narrow workspace panel. */
export function ProcessPivotBar({ theme, active, onSelect }: { theme: Theme; active: ProcessPivot; onSelect(id: ProcessPivot): void }) {
  return <View accessibilityRole="tablist" accessibilityLabel="Process views" style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE.xs, marginBottom: SPACE.row }}>
    {PROCESS_PIVOTS.map(({ id, label }) => <Pressable key={id} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: active === id }} onPress={() => onSelect(id)}
      style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: SPACE.row, paddingVertical: SPACE.sm, borderRadius: RADIUS.control, borderWidth: 1, borderColor: active === id ? theme.colors.accent : theme.colors.border, backgroundColor: active === id ? theme.colors.surface2 : theme.colors.surface1 }}>
      <Text style={{ ...TYPE.secondary, color: active === id ? theme.colors.accent : theme.colors.foreground, fontWeight: active === id ? "600" : "400" }}>{label}</Text>
    </Pressable>)}
  </View>;
}
