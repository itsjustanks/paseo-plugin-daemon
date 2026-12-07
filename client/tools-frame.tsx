import React, { useState, type ReactNode } from "react";
import { ScrollView, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { PAGE_CONTENT_WIDTH, SPACE } from "./kit";
import { type TabId } from "./navigation";
import { ToolsNavigation } from "./tools-navigation";
import { PaseoEnhancements } from "./paseo-enhancements";

type Mode = "rail" | "bar";

export function navigationMode(width: number, previous: Mode | null): Mode | null {
  if (width <= 0) return previous;
  if (previous === "rail" && width >= 900) return "rail";
  if (previous === "bar" && width < 940) return "bar";
  return width >= 920 ? "rail" : "bar";
}

export function ToolsFrame({ theme, compact, tab, go, children, SidebarHeaderPreferences }: {
  theme: PluginTheme; compact: boolean; tab: TabId; go(id: TabId): void; children: ReactNode; SidebarHeaderPreferences?: React.ComponentType;
}) {
  const [mode, setMode] = useState<Mode | null>(null);
  const ready = compact || mode !== null;
  const rail = !compact && mode === "rail";
  const nav = <ToolsNavigation theme={theme} rail={rail} active={tab} onSelect={go} />;
  return <View testID="tools-frame" onLayout={event => {
    const width = event.nativeEvent.layout.width;
    setMode(previous => navigationMode(width, previous));
  }} style={{ flex: 1, minHeight: 0, minWidth: 0, flexDirection: rail ? "row" : "column", backgroundColor: theme.colors.surface0 }}>
    {ready && (rail ? <ScrollView accessibilityLabel="Tools sidebar" style={{ width: 216, flexGrow: 0, flexShrink: 0, borderRightWidth: 1, borderColor: theme.colors.border }}
      contentContainerStyle={{ padding: SPACE.md }}>{nav}</ScrollView> : nav)}
    {ready && <View style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
      <View testID="tools-page" style={{ flex: 1, alignSelf: "center", width: "100%", maxWidth: PAGE_CONTENT_WIDTH + SPACE.section * 2, minHeight: 0 }}>{tab === "enhancements" ? <PaseoEnhancements theme={theme} SidebarHeaderPreferences={SidebarHeaderPreferences} /> : children}</View>
    </View>}
  </View>;
}

type ScreenProps = import("@getpaseo/plugin/client").PluginSurfaceProps & { params?: Record<string, string> };
export type FrameScreen = (tab: TabId, Screen: React.ComponentType<ScreenProps>) => (props: ScreenProps) => React.JSX.Element;

/** Native feature links and commands keep the same navigation as the main Tools screen. */
export function frameScreens(go: (id: TabId) => void): FrameScreen {
  return (tab, Screen) => function FeatureScreen(props) {
    return <ToolsFrame theme={props.theme} compact={props.layout.compact} tab={tab} go={id => { if (id !== tab) go(id); }} SidebarHeaderPreferences={(props as ScreenProps & { SidebarHeaderPreferences?: React.ComponentType }).SidebarHeaderPreferences}>
      <Screen {...props} />
    </ToolsFrame>;
  };
}
