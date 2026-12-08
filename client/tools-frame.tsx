import React, { useState, type ReactNode } from "react";
import { ScrollView, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { PAGE_CONTENT_WIDTH, SPACE } from "./kit";
import { type TabId } from "./navigation";
import { ToolsNavigation } from "./tools-navigation";
import { CataloguePage } from "./catalogue-page";
import { ZeroSub } from "./zerosub";
import { PaseoEnhancements, RecommendedPlugins } from "./paseo-enhancements";

type Mode = "rail" | "bar";
// Native screen pushes can remount the component at the same pane width.
let lastScreen: { hostId: string; mode: Mode } | undefined;

export function navigationMode(width: number, previous: Mode | null): Mode | null {
  if (width <= 0) return previous;
  if (previous === "rail" && width >= 900) return "rail";
  if (previous === "bar" && width < 940) return "bar";
  return width >= 920 ? "rail" : "bar";
}

export function ToolsFrame({ theme, compact, hostId = "", hostLabel, workspacePanel = false, tab, go, children }: {
  theme: PluginTheme; compact: boolean; hostId?: string; hostLabel?: string; workspacePanel?: boolean; tab: TabId; go(id: TabId): void; children: ReactNode;
}) {
  const [mode, setMode] = useState<Mode | null>(() => !workspacePanel && lastScreen?.hostId === hostId ? lastScreen.mode : null);
  // Paseo can mount a new screen before sending its first layout event.
  const rail = !compact && mode !== "bar";
  const nav = <ToolsNavigation theme={theme} rail={rail} active={tab} onSelect={go} />;
  const pageProps = { theme, compact, hostId, hostLabel };
  const page = tab === "enhancements" ? <PaseoEnhancements {...pageProps} browse={() => go("recommended")} />
    : tab === "env-catalog" ? <CataloguePage {...pageProps} />
    : tab === "recommended" ? <RecommendedPlugins key={hostId} {...pageProps} />
    : tab === "zerosub" ? <ZeroSub key={hostId} {...pageProps} browse={() => go("recommended")} />
    : children;
  return <View testID="tools-frame" onLayout={event => {
    const width = event.nativeEvent.layout.width;
    const next = navigationMode(width, mode);
    if (next && !compact && !workspacePanel) lastScreen = { hostId, mode: next };
    setMode(next);
  }} style={{ flex: 1, minHeight: 0, minWidth: 0, flexDirection: rail ? "row" : "column", backgroundColor: theme.colors.surface0 }}>
    {rail ? <ScrollView accessibilityLabel="Tools sidebar" style={{ width: 208, flexGrow: 0, flexShrink: 0, borderRightWidth: 1, borderColor: theme.colors.border }}
      contentContainerStyle={{ paddingHorizontal: SPACE.sm, paddingVertical: SPACE.md }}>{nav}</ScrollView> : nav}
    <View style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
      <View testID="tools-page" style={{ flex: 1, alignSelf: "center", width: "100%", maxWidth: PAGE_CONTENT_WIDTH + SPACE.section * 2, minHeight: 0 }}>{page}</View>
    </View>
  </View>;
}

type ScreenProps = import("@getpaseo/plugin/client").PluginSurfaceProps & { params?: Record<string, string> };
export type FrameScreen = (tab: TabId, Screen: React.ComponentType<ScreenProps>) => (props: ScreenProps) => React.JSX.Element;

/** Native feature links and commands keep the same navigation as the main Tools screen. */
export function frameScreens(go: (id: TabId) => void): FrameScreen {
  return (tab, Screen) => function FeatureScreen(props) {
    return <ToolsFrame theme={props.theme} compact={props.layout.compact} hostId={props.host.id} hostLabel={props.host.label} tab={tab} go={id => { if (id !== tab) go(id); }}>
      <Screen {...props} />
    </ToolsFrame>;
  };
}
