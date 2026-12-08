import { useEffect, type ComponentType } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { type AgentRef, type PluginClientContext, type PluginScreenProps, type PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { AssistantSidebar } from "./client/sidebar";
import { connectAssistantHost } from "./client/data";
import { messages } from "./client/strings";
import { UiMetrics } from "./client/ui";
import { installReviews } from "./client/reviews";
export { ApprovalSettings } from "./client/approval-settings";
import { ApprovalSettings } from "./client/approval-settings";
import { REVIEW_KIND, reviewRow, scheduledResult, SCHEDULE_RESULT_KIND } from "./shared/bots";
import { ScheduledResult } from "./client/schedule-result";
import { BOT_DELEGATION_ATTACHMENT, botDelegationSearch, DELEGATION_STARTED_KIND, delegationStarted } from "./shared/delegation";
import { CompactDelegationComposer, DelegationComposerItem, DelegationStarted } from "./client/delegation";
import { delegationTimeline } from "./client/delegation-timeline";

function OpenChat({ navigation, params }: PluginScreenProps) {
  // Paseo 0.17 exposes native Agent navigation to screens, but not to sidebar items.
  const { agentId, serverId } = params;
  useEffect(() => {
    if (navigation && agentId && serverId) navigation.openAgent({ agentId, serverId });
  }, [navigation, agentId, serverId]);
  return null;
}

type ShelfProps = Pick<PluginSidebarItemProps, "theme" | "layout"> & { openAgent(ref: AgentRef): void };
export default function contribute(client: PluginClientContext, publishShelf?: (shelf: ComponentType<ShelfProps> | null) => void) {
  const { cache, ready, disconnect } = connectAssistantHost(client);
  let disposed = false;
  const reviews = installReviews(client, cache);
  const header = !publishShelf && typeof client.addSidebarHeaderItem === "function" && client.addSidebarHeaderItem({
    id: "paseo-bot", title: "Paseo bot", Component: function BotHeader(props) {
      const reviewScopes = reviews.useScopes() ?? undefined;
      return <QueryClientProvider client={cache}><UiMetrics compact={props.layout.compact}>
        {(props.layout.compact || props.layout.platform !== "web") && <CompactDelegationComposer />}
        <AssistantSidebar nativeHeader {...props} reviewScopes={reviewScopes} />
      </UiMetrics></QueryClientProvider>;
    },
  });
  if (publishShelf) {
    void ready?.then(host => {
      if (!host || disposed) return;
      publishShelf(function BotsInChats({ theme, layout, openAgent }) {
        const reviewScopes = reviews.useScopes() ?? undefined;
        return <QueryClientProvider client={cache}><UiMetrics compact={layout.compact}>
          {(layout.compact || layout.platform !== "web") && <CompactDelegationComposer />}
          <AssistantSidebar navigateAgent={openAgent} theme={theme} layout={layout} host={host}
            openScreen={input => client.openScreen(input)} reviewScopes={reviewScopes} />
        </UiMetrics></QueryClientProvider>;
      });
    });
  }
  const removePage = client.addScreen({
    id: "bots", title: "Paseo bot",
    Component: function BotsPage(props) {
      const reviewScopes = reviews.useScopes() ?? undefined;
      return <QueryClientProvider client={cache}><UiMetrics compact={props.layout.compact}>
        <AssistantSidebar key={props.host.id} openOnMount {...props} openScreen={input => client.openScreen(input)} reviewScopes={reviewScopes} />
      </UiMetrics></QueryClientProvider>;
    },
  });
  const removeShortcut = client.addCommandCenterItem({
    id: "open-bots", title: "Open Paseo bot", icon: "Bot", context: "global", keywords: ["assistant", "schedules"],
    onSelect() { client.openScreen({ screenId: "bots" }); },
  });
  const removeSettings = client.addSettingsScreen({
    id: "approvals", title: messages.message("approvals"), icon: "ClipboardCheck", Component: ApprovalSettings,
  });
  const removeNavigation = client.addScreen({ id: "open-chat", title: "Paseo bot", Component: OpenChat });
  const removeResult = client.addTimelineRenderer({
    kind: SCHEDULE_RESULT_KIND, version: 1, schema: scheduledResult,
    Component: (props) => <QueryClientProvider client={cache}><ScheduledResult {...props} openScreen={client.openScreen} /></QueryClientProvider>,
  });
  const removeReview = client.addTimelineRenderer({
    kind: REVIEW_KIND, version: 1, schema: reviewRow, Component: reviews.Timeline,
  });
  const removeDelegationSource = client.addAttachmentSource?.({
    id: BOT_DELEGATION_ATTACHMENT, title: messages.message("delegationSourceTitle"), icon: "Bot",
    pickerTitle: messages.message("delegationAdd"), searchPlaceholder: messages.message("delegationSearch"),
    search: botDelegationSearch,
  });
  const removeDelegation = client.addComposerItem?.({ id: "bot-delegation", Component: DelegationComposerItem });
  const removeDelegationStarted = client.addTimelineRenderer({
    kind: DELEGATION_STARTED_KIND, version: 1, schema: delegationStarted,
    Component: (props) => <DelegationStarted {...props} openRun={(agentId) => {
      client.openScreen({ screenId: "open-chat", params: { agentId, serverId: props.host.id } });
    }} />,
  });
  const removeDelegationTimeline = client.addTimelineTransformer?.(delegationTimeline);
  return () => { disposed = true; if (header) header(); removeShortcut(); removePage(); removeDelegationTimeline?.(); removeDelegationStarted(); removeDelegation?.(); removeDelegationSource?.(); reviews.dispose(); removeReview(); removeSettings(); removeNavigation(); removeResult(); disconnect(); };
}
