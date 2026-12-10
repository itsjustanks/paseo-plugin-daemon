import { SkillMatchingSettings } from "./request-matching";
import { useQuery } from "@tanstack/react-query";
import { useRpc, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsCard, SettingsSection } from "@getpaseo/plugin/client/ui";
import { ScrollView, Text, View } from "react-native";
import { botOwnership } from "../shared/bot-ownership";
import { SETTINGS_ROUTES, isSettingsRoute, type SettingsRoute } from "../shared/settings-routes";
import type { Fold, TabId } from "../shared/tabs";
import { AgentControlsSettings } from "./agent-controls";
import { ComposerPredictionsSettings } from "./composer-predictions-settings";
import { HealthSettingsScreen, InjectionSettingsScreen } from "./connectors/settings";
import { Button, SPACE } from "./kit";
import { MemoriesSettingsScreen } from "./memories/settings";
import { PageHeading } from "./page-heading";
import { ProjectRow } from "./project-row";
import { PageLayout } from "./page-layout";
import { HostsSettings } from "./settings";
import { SetupGuideAction } from "./setup-guide";

const sections: ReadonlyArray<{ label: string; routes: readonly SettingsRoute[] }> = [
  { label: "Chats", routes: ["composer-predictions", "agent-controls", "chat-sidebar", "bot-approvals"] },
  { label: "Host", routes: ["host-workspace", "host-processes", "disk-preferences", "worker-preferences"] },
  { label: "Knowledge and connections", routes: ["skill-matching", "skills-preferences", "connector-injection", "connector-health"] },
];

const settingIcons: Record<SettingsRoute, string> = {
  "skill-matching": "Sparkles",
  "agent-controls": "SlidersHorizontal", "composer-predictions": "Sparkles", "chat-sidebar": "PanelLeft", "host-workspace": "Server",
  "host-processes": "Activity", "disk-preferences": "HardDrive", "worker-preferences": "Network",
  "skills-preferences": "Brain", "connector-injection": "Plug", "connector-health": "HeartPulse",
  "bot-approvals": "ClipboardCheck",
};

function BotApprovals(props: PluginSurfaceProps) {
  const rpc = useRpc(botOwnership);
  const owner = useQuery({ queryKey: ["daemon-link", props.host.id, "bot-owner"], queryFn: () => rpc({}) });
  if (owner.isPending) return <Text style={{ color: props.theme.colors.foreground }}>Loading assistant settings…</Text>;
  if (owner.isError) return <Button theme={props.theme} label="Retry assistant settings" onPress={() => void owner.refetch()} />;
  if (owner.data?.owner !== "superpowers") return <Text style={{ color: props.theme.colors.foreground }}>
    {owner.data?.owner === "standalone" ? "This host manages assistant approvals in the standalone Bots plugin." : "Assistant approvals are unavailable on this host."}
  </Text>;
  const { ApprovalSettings } = require("@superpowers/bots/client");
  return <ApprovalSettings {...props} />;
}

type Props = PluginSurfaceProps & { selected: Fold | null; go(tab: TabId, fold?: Fold): void };

export function ToolsSettings({ selected, go, ...props }: Props) {
  const route = isSettingsRoute(selected) ? selected : null;
  const hostCategory = { "host-workspace": "workspace", "host-processes": "monitor", "disk-preferences": "storage",
    "worker-preferences": "machines", "chat-sidebar": "sidebar" } as const;
  const theme = props.theme;
  const hostEditor = route && Object.hasOwn(hostCategory, route) ? hostCategory[route as keyof typeof hostCategory] : null;
  return <PageLayout compact={props.layout.compact}>
    <PageHeading title={route ? SETTINGS_ROUTES[route] : "Settings"} compact={props.layout.compact}
      colors={{ fg: theme.colors.foreground, muted: theme.colors.foregroundMuted, border: theme.colors.border }}
      caption={props.host.label} action={route ? <Button theme={theme} label="All settings" icon="ArrowLeft" onPress={() => go("settings")} /> : <SetupGuideAction theme={theme} />} />
    <ScrollView key={route ?? "index"} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: SPACE.md, paddingBottom: SPACE.section }}>
      {!route && sections.map(section => <SettingsSection key={section.label} title={section.label}><SettingsCard><View testID="settings-navigation-list" style={{ paddingHorizontal: SPACE.row }}>
        {section.routes.map(id => <ProjectRow key={id} title={SETTINGS_ROUTES[id]} icon={settingIcons[id]} theme={theme} press={() => go("settings", id)} />)}
        {section.label === "Knowledge and connections" && <>
          <ProjectRow title="Agent instructions" icon="NotebookPen" theme={theme} press={() => go("instructions")} />
          <ProjectRow title="ZeroSub provider accounts" icon="Users" theme={theme} press={() => go("zerosub")} />
        </>}
      </View></SettingsCard></SettingsSection>)}
      {hostEditor && <HostsSettings {...props} category={hostEditor} openModal={() => go("connections", "sandboxes")} />}
      {route === "skill-matching" && <SkillMatchingSettings {...props} />}
      {route === "agent-controls" && <AgentControlsSettings {...props} />}
      {route === "composer-predictions" && <ComposerPredictionsSettings {...props} />}
      {route === "bot-approvals" && <BotApprovals {...props} />}
      {route === "skills-preferences" && <MemoriesSettingsScreen {...props} />}
      {route === "connector-injection" && <InjectionSettingsScreen {...props} />}
      {route === "connector-health" && <HealthSettingsScreen {...props} />}
    </ScrollView>
  </PageLayout>;
}
