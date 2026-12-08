import { useState, type ReactNode } from "react";
import { ScrollView, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { PAGE_CONTENT_WIDTH, SPACE } from "./kit";
type Mode = "rail" | "bar";
// Native screen pushes can remount the component at the same pane width.
const lastScreens = new Map<string, { hostId: string; mode: Mode }>();

export function navigationMode(width: number, previous: Mode | null): Mode | null {
  if (width <= 0) return previous;
  if (previous === "rail" && width >= 900) return "rail";
  if (previous === "bar" && width < 940) return "bar";
  return width >= 920 ? "rail" : "bar";
}

type DestinationFrameProps = {
  id: string;
  title: string;
  theme: PluginTheme;
  compact: boolean;
  hostId?: string;
  workspacePanel?: boolean;
  navigation(rail: boolean): ReactNode;
  children: ReactNode;
};

export function DestinationFrame({
  id, title, theme, compact, hostId = "", workspacePanel = false, navigation, children,
}: DestinationFrameProps) {
  const lastScreen = lastScreens.get(id);
  const [mode, setMode] = useState<Mode | null>(() =>
    !workspacePanel && lastScreen?.hostId === hostId ? lastScreen.mode : null);
  const rail = !compact && mode !== "bar";
  const nav = navigation(rail);
  return <View testID={`${id}-frame`} onLayout={event => {
    const width = event.nativeEvent.layout.width;
    const next = navigationMode(width, mode);
    if (next && !compact && !workspacePanel) lastScreens.set(id, { hostId, mode: next });
    setMode(next);
  }} style={{ flex: 1, minHeight: 0, minWidth: 0, flexDirection: rail ? "row" : "column", backgroundColor: theme.colors.surface0 }}>
    {rail ? <ScrollView accessibilityLabel={`${title} sidebar`} style={{ width: 208, flexGrow: 0, flexShrink: 0, borderRightWidth: 1, borderColor: theme.colors.border }}
      contentContainerStyle={{ paddingHorizontal: SPACE.sm, paddingVertical: SPACE.md }}>{nav}</ScrollView> : nav}
    <View style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
      <View testID={`${id}-page`} style={{ flex: 1, alignSelf: "center", width: "100%", maxWidth: PAGE_CONTENT_WIDTH + SPACE.section * 2, minHeight: 0 }}>{children}</View>
    </View>
  </View>;
}
