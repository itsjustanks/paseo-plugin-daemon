import React from "react";
import type { PluginTheme } from "@getpaseo/plugin";
import { Pressable, Text, View } from "react-native";
import { TAB_IDS, TAB_LABELS, type Fold, type TabId } from "../shared/tabs";
import { Checks, type SetupCheck } from "./guide";
import { Accordion, AccordionItem, HostIcon, IconBadge, RADIUS, SectionTitle, SPACE, TYPE } from "./kit";
import { TAB_ICONS } from "./navigation";
import { Transfers } from "./transfers";

const FEATURES: Record<Exclude<TabId, "overview">, string> = {
  host: "Check memory, disk space and watched services. Review problems on this computer.",
  usage: "Compare reported costs across chats, or open a chat for individual turns.",
  processes: "Find CPU and memory usage by process, review heavy jobs and inspect browser sessions.",
  workspaces: "Find a project by name or folder, see its workspace skills and open a chat.",
  connections: "Connect computers, manage agent access and set up private links or SSH recovery.",
  connectors: "Browse the MCP gallery, sign in and choose which projects can use each server.",
  skills: "Browse and install agent skills. See where they are available and how often they run.",
  memories: "Review and edit the instructions your agents load for an account or project.",
  enhancements: "Learn about Paseo’s native sidebar settings and current extension limits.",
  help: "Find setup guides, troubleshooting steps and answers about permissions.",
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
      <AccordionItem key={fold.id === "setup" ? fold.asked : "setup"} theme={theme} compact={compact} icon="ListChecks"
        title="Setup checks" summary={summary} open={fold.id === "setup"}>
        <Checks theme={theme} checks={checks} />
      </AccordionItem>
      <AccordionItem key={fold.id === "sync" ? fold.asked : "sync"} theme={theme} compact={compact} icon="FolderSync"
        title="Copy a project" summary="Preview a Git project from a paired computer before copying it here." open={fold.id === "sync"}>
        <Transfers hostId={hostId} openPairing={openPairing} />
      </AccordionItem>
    </Accordion>
    <View style={{ gap: SPACE.row }}>
      <SectionTitle theme={theme}>Explore Tools</SectionTitle>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE.sm }}>
        {TAB_IDS.filter(id => id !== "overview").map(id => (
          <Pressable key={id} accessibilityRole="button" accessibilityLabel={TAB_LABELS[id]} accessibilityHint={FEATURES[id]}
            onPress={() => id === "workspaces" ? go(id, "tree") : go(id)} style={({ pressed }) => ({
              flexBasis: compact ? "100%" : "45%", flexGrow: 1, minWidth: 0, flexDirection: "row", alignItems: "flex-start",
              gap: SPACE.row, padding: SPACE.md, borderRadius: RADIUS.control, borderWidth: 1,
              borderColor: theme.colors.border, backgroundColor: pressed ? theme.colors.surface2 : theme.colors.surface1,
            })}>
            <IconBadge theme={theme} name={TAB_ICONS[id]} />
            <View style={{ flex: 1, minWidth: 0, gap: SPACE.xs }}>
              <Text style={{ ...TYPE.item, color: theme.colors.foreground }}>{TAB_LABELS[id]}</Text>
              <Text style={{ ...TYPE.secondary, color: theme.colors.foregroundMuted }}>{FEATURES[id]}</Text>
            </View>
            {HostIcon ? <HostIcon name="ChevronRight" size={16} color={theme.colors.foregroundMuted} /> : null}
          </Pressable>
        ))}
      </View>
    </View>
  </View>;
}
