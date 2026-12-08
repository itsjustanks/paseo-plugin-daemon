import React from "react";
import type { PluginTheme } from "@getpaseo/plugin";
import { Pressable, Text, View } from "react-native";
import { TAB_LABELS, type Fold, type TabId } from "../shared/tabs";
import { Checks, type SetupCheck } from "./guide";
import { Accordion, AccordionItem, HostIcon, RADIUS, SPACE, TYPE } from "./kit";
import { DESTINATION_GROUPS } from "./tools-navigation";
import { TAB_ICONS } from "./navigation";
import { Transfers } from "./transfers";

const FEATURES: Record<Exclude<TabId, "overview">, string> = {
  settings: "Chat, host and connector preferences",
  host: "Memory, disk and service health",
  usage: "Chat costs and token usage",
  processes: "CPU, memory and running apps",
  workspaces: "Projects, worktrees and chats",
  connections: "Paired computers and private links",
  "env-catalog": "Encrypted credentials and access history",
  connectors: "MCP servers, accounts and project access",
  skills: "Install skills and review where they run",
  instructions: "Default prompt, appended instructions and agent profiles",
  memories: "Account and project instructions",
  enhancements: "Sidebar views and navigation",
  recommended: "Browse and install plugins for this host",
  zerosub: "Provider accounts and switching preferences",
  help: "Setup guides and troubleshooting",
};

export function ToolsOverview({ theme, compact, hostId, checks, go, fold, openPairing }: {
  theme: PluginTheme; compact: boolean; hostId: string; checks: readonly SetupCheck[];
  go(tab: TabId, fold?: Fold): void; fold: { id: Fold | null; asked: number }; openPairing(): void;
}) {
  const summary = (["ready", "pending", "error", "optional"] as const).map(state => {
    const count = checks.filter(check => check.state === state).length;
    return count ? count + " " + (state === "error" ? (count === 1 ? "needs attention" : "need attention") : state) : null;
  }).filter(Boolean).join(" · ");
  return <View style={{ gap: SPACE.section }}>
    <Accordion theme={theme}>
      <AccordionItem theme={theme} compact={compact} icon="Users" title="Share a chat" summary="Guest access and prompt approvals">
        <Text style={{ ...TYPE.body, color: theme.colors.foreground }}>Open the chat and enter /guest, or choose Share this chat with a guest in Command Center. Set a PIN, publish the replies you want to share and review each proposed prompt before it runs.</Text>
      </AccordionItem>
      <AccordionItem key={fold.id === "setup" ? fold.asked : "setup"} theme={theme} compact={compact} icon="ListChecks"
        title="Setup checks" summary={summary} open={fold.id === "setup"}>
        <Checks theme={theme} checks={checks} />
      </AccordionItem>
      <AccordionItem key={fold.id === "sync" ? fold.asked : "sync"} theme={theme} compact={compact} icon="FolderSync"
        title="Copy a project" summary="Preview a Git project from a paired computer before copying it here." open={fold.id === "sync"}>
        <Transfers hostId={hostId} openPairing={openPairing} />
      </AccordionItem>
    </Accordion>
    <View style={{ flexDirection: compact ? "column" : "row", flexWrap: "wrap", gap: SPACE.section }}>
      {DESTINATION_GROUPS.map(group => <View key={group.title} style={{
        minWidth: 0, gap: SPACE.sm, ...(compact ? {} : { flexBasis: "44%", flexGrow: 1 }),
      }}>
        <Text accessibilityRole="header" style={{ ...TYPE.section, color: theme.colors.foreground }}>{group.title}</Text>
        <View style={{ backgroundColor: theme.colors.surface1, borderWidth: 1, borderColor: theme.colors.border, borderRadius: RADIUS.card, overflow: "hidden" }}>
          {group.ids.filter(id => id !== "overview").map((id, index) => {
            return <Pressable key={id} accessibilityRole="button" accessibilityLabel={TAB_LABELS[id]} accessibilityHint={FEATURES[id]}
              onPress={() => id === "workspaces" ? go(id, "tree") : go(id)}
              style={({ pressed }) => ({
                flexDirection: "row", alignItems: "center", minHeight: 60, gap: SPACE.row,
                paddingHorizontal: SPACE.md, paddingVertical: SPACE.row,
                borderTopWidth: index ? 1 : 0, borderColor: theme.colors.border,
                backgroundColor: pressed ? theme.colors.surface2 : theme.colors.surface1,
              })}>
              {HostIcon && <HostIcon name={TAB_ICONS[id]} size={18} color={theme.colors.foregroundMuted} />}
              <View style={{ flex: 1, minWidth: 0, gap: SPACE.hair }}>
                <Text style={{ ...TYPE.item, color: theme.colors.foreground }}>{TAB_LABELS[id]}</Text>
                <Text style={{ ...TYPE.secondary, color: theme.colors.foregroundMuted }}>{FEATURES[id]}</Text>
              </View>
              {HostIcon && <HostIcon name="ChevronRight" size={16} color={theme.colors.foregroundMuted} />}
            </Pressable>;
          })}
        </View>
      </View>)}
    </View>
  </View>;
}
