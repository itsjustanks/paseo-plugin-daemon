import { tabActivation } from "./tab-activation";
import React, { useState } from "react";
import { Pressable, ScrollView, Text, View, type LayoutChangeEvent } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { TAB_IDS, TAB_LABELS, type TabId } from "../shared/tabs";
import { SectionTabs } from "./section-tabs";
import { HostIcon, TYPE, SPACE, RADIUS } from "./kit";


type Theme = PluginTheme;

/** Task-focused destinations. Legacy links follow the moved sections in shared/tabs.ts. */
export const TAB_ICONS: Record<TabId, string> = {
  overview: "LayoutDashboard", host: "Server", usage: "Flame", processes: "Cpu", workspaces: "HardDrive", connections: "Network",
  connectors: "Plug", "env-catalog": "KeyRound", skills: "Sparkles", memories: "Brain", instructions: "NotebookPen", help: "CircleHelp", enhancements: "PanelLeft", recommended: "Puzzle", zerosub: "Users", settings: "Settings",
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
    const color = selected ? theme.colors.foreground : theme.colors.foregroundMuted;
    return (
      <Pressable
        key={id}
        accessibilityRole="tab"
        accessibilityLabel={label}
        accessibilityState={{ selected }}
        {...({ "aria-selected": selected } as object)}
        {...tabActivation(() => onSelect(id))}
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: vertical ? "flex-start" : "center",
          ...(vertical ? {} : { minWidth: 88 }),
          gap: vertical ? 10 : SPACE.xs,
          paddingHorizontal: tight ? SPACE.sm : SPACE.row,
          paddingVertical: vertical ? SPACE.xs : SPACE.row,
          minHeight: vertical ? 34 : 44,
          marginBottom: vertical ? 0 : -1,
          borderBottomWidth: vertical ? 0 : 2,
          borderRadius: vertical ? RADIUS.control : 0,
          backgroundColor: vertical && selected ? theme.colors.surface2 : "transparent",
          borderColor: selected ? theme.colors.accent : "transparent",
          ...(tight ? { flexShrink: 0 } : {}),
        }}
      >
        {HostIcon && !tight ? <View style={{ width: 20, alignItems: "center" }}><HostIcon name={TAB_ICONS[id]} size={16} color={color} /></View> : null}
        <Text numberOfLines={vertical ? undefined : 1} style={{ ...TYPE.secondary, flexShrink: 1, color: theme.colors.foreground, fontWeight: selected ? "600" : "400" }}>{label}</Text>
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
  { id: "all", label: "All processes", icon: "List" },
  { id: "jobs", label: "Heavy jobs", icon: "Cpu" },
  { id: "housekeeping", label: "Housekeeping", icon: "Clock" },
] as const;
export type ProcessPivot = typeof PROCESS_PIVOTS[number]["id"];

/** Keep every destination named, including in a narrow workspace panel. */
export function ProcessPivotBar({ theme, compact, active, onSelect }: { theme: Theme; compact: boolean; active: ProcessPivot; onSelect(id: ProcessPivot): void }) {
  const c = theme.colors;
  return <View style={{ marginBottom: SPACE.row }}>
    <SectionTabs name="Process views" tabs={PROCESS_PIVOTS} active={active} onSelect={onSelect} compact={compact}
      colors={{ fg: c.foreground, muted: c.foregroundMuted, accent: c.accent, surface2: c.surface2 }} />
  </View>;
}
