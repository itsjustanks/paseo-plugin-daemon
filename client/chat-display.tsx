import { Text } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import type { SidebarDisplay } from "../shared/chat-sidebar-preferences";

/** Optional session labels are supplied by public collection descriptors, never guessed. */
export type DisplayItem = {
  workspaceName: string; branch?: string; project: { name: string };
  workspace: { hostId: string }; provider?: string; model?: string;
};
export function sidebarRowDetails(item: DisplayItem, display: SidebarDisplay, workspace: boolean) {
  return [
    !workspace && display.showWorkspace && item.workspaceName,
    display.showBranch && item.branch,
    display.showProject && item.project.name,
    display.showHost && item.workspace.hostId,
    !workspace && display.showProvider && item.provider,
    !workspace && display.showModel && item.model,
  ].filter((value): value is string => typeof value === "string" && !!value).join(" · ");
}

/** Inline in child rows: never adds a second line or reduces a tap target. */
export function ChatDisplayDetails({ text, theme }: { text: string; theme: PluginTheme }) {
  return text ? <Text numberOfLines={1} ellipsizeMode="tail" style={{ maxWidth: "40%", flexShrink: 1, minWidth: 0, fontSize: 11, color: theme.colors.foregroundMuted }}>{text}</Text> : null;
}
export function sidebarRowHeight(display: SidebarDisplay, child: boolean) {
  return child ? display.density === "comfortable" ? 48 : 44 : display.density === "comfortable" ? 64 : 52;
}
