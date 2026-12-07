import React from "react";
import { ScrollView, Text } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";

/** The native app owns global sidebar preferences; do not simulate its controls. */
export function PaseoEnhancements({ theme }: { theme: PluginTheme }) {
  return <ScrollView contentContainerStyle={{ padding: 24, gap: 16, width: "100%", maxWidth: 760 }}>
    <Text accessibilityRole="header" style={{ color: theme.colors.foreground, fontSize: 24, fontWeight: "700" }}>Paseo Enhancements</Text>
    <Text style={{ color: theme.colors.foreground, fontSize: 18, fontWeight: "600" }}>Paseo sidebar</Text>
    <Text style={{ color: theme.colors.foreground, lineHeight: 22 }}>In Settings → Sidebar, keep Search and Tools visible. Hide New workspace, History and Schedules to shorten the header on this device.</Text>
    <Text style={{ color: theme.colors.foreground, lineHeight: 22 }}>Select Search to open the Command Center. Search for a hidden action by name, or type “Tools” to find plugin shortcuts.</Text>
    <Text style={{ color: theme.colors.foreground, lineHeight: 22 }}>For a collapsible project and chat tree, choose Nested chats and workspaces under Settings → Sidebar → Sidebar view on clients that offer sidebar views.</Text>
    <Text style={{ color: theme.colors.foregroundMuted, lineHeight: 22 }}>Tools destinations are grouped in the desktop rail. On smaller screens, use the Tools destination picker.</Text>
  </ScrollView>;
}
