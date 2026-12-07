import React from "react";
import { ScrollView, Text } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";

/** The native app owns global sidebar preferences; do not simulate its controls. */
export function PaseoEnhancements({ theme, SidebarHeaderPreferences }: { theme: PluginTheme; SidebarHeaderPreferences?: React.ComponentType }) {
  return <ScrollView contentContainerStyle={{ padding: 24, gap: 16, width: "100%", maxWidth: 760 }}>
    <Text accessibilityRole="header" style={{ color: theme.colors.foreground, fontSize: 24, fontWeight: "700" }}>Paseo Enhancements</Text>
    <Text style={{ color: theme.colors.foreground, fontSize: 18, fontWeight: "600" }}>Paseo sidebar</Text>
    {SidebarHeaderPreferences ? <SidebarHeaderPreferences /> : <>
    <Text style={{ color: theme.colors.foreground, lineHeight: 22 }}>To choose which native and plugin destinations appear in Paseo’s sidebar, open Settings → Sidebar in Paseo. Those settings are managed by the app.</Text>
    <Text style={{ color: theme.colors.foreground, lineHeight: 22 }}>A header More menu beside New Workspace and History is not available through the supported plugin API. Tools cannot list, activate or tuck all existing sidebar destinations. This feature needs a Paseo app extension.</Text>
    </>}
    <Text style={{ color: theme.colors.foregroundMuted, lineHeight: 22 }}>Tools destinations are grouped in the desktop rail. On smaller screens, use the Tools destination picker.</Text>
  </ScrollView>;
}
