import { useEffect, useRef, useState, type ReactElement } from "react";
import { useAgent, useComposers, useHosts, type AgentRef, type PluginComposer, type PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { Icon, Modal, SidebarSeparator } from "@getpaseo/plugin/client/ui";
import { ActivityIndicator, Animated, Easing, Platform, Pressable, Text, View } from "react-native";
import { BOT_HOST_METADATA_KEY, BOT_METADATA_KEY, type Bot, type ReviewScope } from "../shared/bots";
import { useAssistantChanges, useAssistantData, useAssistantList, type AssistantData } from "./data";
import { AssistantSettings } from "./settings";
import { SIDEBAR_AVATAR } from "../shared/sidebar-avatar";
import { ModalDismiss, Muted, Portrait, row, useUiMetrics, type Theme } from "./ui";

function SidebarAction({ theme, label, icon, onPress, visible = true, fullTarget = false }: {
  theme: Theme; label: string; icon: string; onPress(): void; visible?: boolean; fullTarget?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const shown = visible || focused;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      pointerEvents={shown ? "auto" : "none"} hitSlop={fullTarget ? 0 : 8} style={({ pressed }) => ({
        width: fullTarget ? 44 : 28, height: fullTarget ? 44 : 28, alignItems: "center", justifyContent: "center", borderRadius: 8,
        opacity: shown ? 1 : 0,
        backgroundColor: pressed || focused ? theme.colors.surface2 : "transparent",
        borderWidth: 1, borderColor: focused ? theme.colors.accent : "transparent",
      })}>
      <Icon name={icon} size={14} color={theme.colors.foregroundMuted} />
    </Pressable>
  );
}

function RunningRing({ color }: { color: string }) {
  const [rotation] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const spin = Animated.loop(Animated.timing(rotation, {
      toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: Platform.OS !== "web", isInteraction: false,
    }));
    spin.start();
    return () => spin.stop();
  }, [rotation]);
  const circle = { position: "absolute" as const, width: 12, height: 12, borderRadius: 6, borderWidth: 1.5 };
  return <>
    <View testID="paseo-bot-status-running-ring" style={{ ...circle, borderColor: color, opacity: 0.3 }} />
    <Animated.View style={{ ...circle, borderColor: "transparent", borderTopColor: color, opacity: 0.9,
      transform: [{ rotate: rotation.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }} />
  </>;
}

type NativeBotState = { status?: string; nativeAttention?: boolean; attentionReason?: string | null; backgroundWork?: number; lastActivityAt?: string | null; updatedAt?: string | null };
type BotStatusProps = { bot: Bot; theme: Theme; t: AssistantData["t"]; backdrop: string; pendingReview: boolean };

/** Use native chat activity only. Missing, malformed and future dates have no display. */
export function assistantActivity(value: unknown, now = Date.now()) {
  if (typeof value !== "string" || !value.trim()) return null;
  const time = Date.parse(value);
  if (!Number.isFinite(time) || time <= 0 || time > now) return null;
  const date = new Date(time), today = new Date(now);
  const label = date.toDateString() === today.toDateString()
    ? date.toLocaleTimeString(undefined, {hour:"numeric",minute:"2-digit"})
    : date.toLocaleDateString(undefined, {month:"short",day:"numeric",...(date.getFullYear() !== today.getFullYear() ? {year:"numeric"} : {})});
  return {label, full:date.toLocaleString()};
}

function BotChatActivity({ agentId, hostId, children }: {
  agentId: string; hostId: string; children(state: NativeBotState | null): ReactElement;
}) {
  const state = useAgent({kind:"agent",id:agentId,hostId,key:JSON.stringify([hostId,agentId])}, agent => ({
    status:agent.status,nativeAttention:!agent.background && agent.requiresAttention,
    attentionReason:agent.attentionReason,backgroundWork:agent.backgroundWork?.count ?? 0,
    lastActivityAt:agent.lastActivityAt,updatedAt:agent.updatedAt,
  }));
  return children(state ?? null);
}

function BotStatus({ bot, theme, t, backdrop, pendingReview, state }: BotStatusProps & {state?: NativeBotState | null}) {
  const waiting = !bot.offline && (pendingReview || Boolean(bot.waiting) || state?.attentionReason === "permission");
  const running = !bot.offline && (bot.running || state?.status === "running" || Boolean(state?.backgroundWork));
  const failed = bot.unread?.failed || (state?.nativeAttention && state.attentionReason === "error");
  const finished = bot.unread || (state?.nativeAttention && state.attentionReason === "finished");
  const badge = waiting ? "pending" : bot.unread?.permission ? "permission" : failed ? "failed" : running ? "running" : finished ? "finished" : null;
  const color = { pending: theme.colors.statusWarning, permission: theme.colors.statusWarning, failed: theme.colors.statusDanger,
    running: theme.colors.accent, finished: theme.colors.statusSuccess };
  const labels = { pending: "botPendingReview", permission: "botPermissionUnread",
    failed: "botFailed", running: "botRunning", finished: "botFinished" } as const;
  const size = badge === "pending" || badge === "running" ? 14 : 8;
  if (!badge) return null;
  return <View style={{ width: 16, height: 16 }}>
    {badge && <View testID={"paseo-bot-status-" + badge} accessible
      accessibilityLabel={t(labels[badge])}
      accessibilityRole={badge === "running" ? "progressbar" : undefined}
      pointerEvents="none" style={{
        position: "absolute", right: 5 - size / 2, bottom: 6 - size / 2, width: size, height: size, borderRadius: size / 2,
        alignItems: "center", justifyContent: "center",
        backgroundColor: backdrop,
      }}>
      {badge === "running" && <RunningRing color={color.running} />}
      {badge === "pending"
        ? <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: color.pending,
          alignItems: "center", justifyContent: "center", gap: 1 }}>
          <View style={{ width: 1.5, height: 4, borderRadius: 1, backgroundColor: backdrop }} />
          <View style={{ width: 1.5, height: 1.5, borderRadius: 1, backgroundColor: backdrop }} />
        </View>
        : <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color[badge] }} />}
    </View>}
  </View>;
}

function AcknowledgeBotResult({ botId, agentId, resultId, hostId, focused, call }: {
  botId: string; agentId: string; resultId: string; hostId?: string; focused: PluginComposer; call: AssistantData["call"];
}) {
  const [composer] = useComposers({ agentId });
  const viewed = composer === focused;
  useEffect(() => {
    if (viewed) void call({ op: "viewed", id: botId, agentId, resultId, hostId }).catch(() => {});
  }, [viewed, call, botId, agentId, resultId, hostId]);
  return null;
}

export function AssistantSidebar({ theme, host, layout, openScreen, reviewScopes, nativeHeader = false, openOnMount = false, navigateAgent }: Pick<PluginSidebarItemProps, "host" | "layout" | "theme" | "openScreen"> & {
  nativeHeader?: boolean; openOnMount?: boolean;
  navigateAgent?(ref: AgentRef): void;
  reviewScopes?: ReadonlyMap<string, Pick<ReviewScope, "draftIds"> & Partial<Pick<ReviewScope, "botId">>>;
}) {
  const data = useAssistantData();
  const live = useAssistantChanges();
  const hosts = useHosts();
  const { t } = data;
  const { fontFamily, target, inset } = useUiMetrics();
  const [focusedComposer] = useComposers({ focused: true });
  const activeBotId = focusedComposer?.agent.metadata[BOT_METADATA_KEY];
  const activeHostId = focusedComposer?.agent.metadata[BOT_HOST_METADATA_KEY] ?? host.id;
  const latestOpen = useRef(0);
  const childDismiss = useRef<(() => void) | null>(null);
  const [settings, setSettings] = useState<{ id: string; hostId?: string; title: string } | null>(null);
  const botList = useAssistantList(data, host.id, hosts);
  const hostStatuses = JSON.stringify(hosts.map(({ serverId, status }) => [serverId, status]));
  const lastHostStatuses = useRef(hostStatuses);
  const { refetch } = botList;
  useEffect(() => {
    if (hostStatuses === lastHostStatuses.current) return;
    lastHostStatuses.current = hostStatuses;
    void refetch();
  }, [hostStatuses, refetch]);
  const rank = (bot: Bot) => (bot.primary || bot.id === "primary" ? 2 : 0) + (bot.agentId ? 1 : 0);
  const bot = [...(botList.data?.bots ?? [])].sort((a, b) =>
    rank(b) - rank(a) || (a.hostId ?? host.id).localeCompare(b.hostId ?? host.id) || a.id.localeCompare(b.id))[0];
  const ownerId = bot?.hostId ?? host.id;
  const owner = hosts.find(peer => peer.serverId === ownerId);
  const offline = Boolean(bot?.offline || (owner && owner.status !== "online"));
  const activeBot = bot?.id === activeBotId && ownerId === activeHostId ? bot : undefined;
  const unreadAgentId = activeBot?.unread?.agentId ?? activeBot?.agentId;
  const settingsBot = settings && bot?.id === settings.id && ownerId === settings.hostId ? bot : undefined;
  const settingsHostLabel = owner?.label ?? bot?.hostLabel;
  const pendingReviewBots = new Set<string>();
  if (reviewScopes) {
    for (const [agentId, scope] of reviewScopes) {
      if (!scope.draftIds.length) continue;
      if (scope.botId) pendingReviewBots.add(scope.botId);
      if (bot && ownerId === host.id && bot.agentId === agentId) pendingReviewBots.add(bot.id);
    }
  }
  function openAgent(ref: AgentRef) {
    if (navigateAgent) { navigateAgent(ref); return; }
    openScreen({ screenId: "open-chat", params: { agentId: ref.id, serverId: ref.hostId } });
  }

  const opening = useRef(false);
  const openedAlias = useRef(false);
  useEffect(() => () => { latestOpen.current++; }, [ownerId, bot?.id]);
  async function open() {
    if (opening.current) return;
    if (!bot || offline) { data.setError(offline ? t("offline") : ""); await refetch(); return; }
    opening.current = true;
    const request = ++latestOpen.current;
    data.setError("");
    try {
      const { agent } = await data.call({ op: "open", id: bot.id, hostId: ownerId });
      if (!agent) throw Error("BOT_AGENT_UNAVAILABLE");
      if (request === latestOpen.current) openAgent(agent);
      if (agent.id !== bot.agentId) void refetch();
    } catch (error) { if (request === latestOpen.current) data.setError(data.label(error)); }
    finally { opening.current = false; }
  }
  useEffect(() => {
    if (!openOnMount || !bot || offline || openedAlias.current) return;
    openedAlias.current = true;
    void open();
  }, [openOnMount, bot?.id, ownerId, offline]);
  const label = bot?.name?.trim() || "Paseo bot";
  const shelfColor = activeBot ? theme.colors.surface2 : nativeHeader ? theme.colors.surface0 : theme.colors.surface1;
  function renderRow(state: NativeBotState | null) {
    const lastActivity = assistantActivity(state?.lastActivityAt);
    const activity = lastActivity ?? assistantActivity(state?.updatedAt);
    const activityLabel = lastActivity ? (offline ? "Last known activity" : "Last activity") : "Last updated";
    const timestamp = activity && <Text numberOfLines={1} ellipsizeMode="tail" accessibilityLabel={`${activityLabel}: ${activity.full}`}
      style={{fontFamily,fontSize:11,lineHeight:16,color:theme.colors.foregroundMuted}}>
      {nativeHeader && lastActivity ? activity.label : `${activityLabel} ${activity.label}`}
    </Text>;
    const status = bot && <BotStatus bot={{...bot,offline}} state={state} t={t} theme={theme}
      backdrop={shelfColor} pendingReview={ownerId === host.id && pendingReviewBots.has(bot.id)} />;
    const settingsAction = bot && !offline && <SidebarAction fullTarget theme={theme} label={label + " · " + t("settings")} icon="Settings2"
      onPress={() => setSettings({ id: bot.id, hostId: ownerId, title: t("settings") })} />;
    // SidebarRow's label can wrap onto multiple lines or grow past its trailing controls.
    // Keep the complete accessible name on the button and ellipsize only its visible text.
    return <View style={{ ...row, gap: 0, minWidth: 0, maxWidth: "100%",
      marginHorizontal: nativeHeader ? 0 : 4, marginTop: nativeHeader ? 0 : 8, marginBottom: nativeHeader ? 0 : 6,
      paddingRight: SIDEBAR_AVATAR.inset, borderRadius: 9, backgroundColor: shelfColor }}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: Boolean(activeBot) }}
        aria-selected={Boolean(activeBot)} onPress={() => void open()}
        style={({ pressed }) => ({ ...row, flex: 1, minWidth: 0, overflow: "hidden", borderRadius: 8,
          backgroundColor: pressed ? theme.colors.surface2 : "transparent",
          minHeight: Math.max(nativeHeader ? 44 : 56, target), paddingVertical: nativeHeader ? 3 : 8,
          paddingHorizontal: SIDEBAR_AVATAR.inset, gap: SIDEBAR_AVATAR.gap })}>
        {bot ? <Portrait bot={bot} size={SIDEBAR_AVATAR.size} avatar={{ surface: shelfColor, foreground: theme.colors.foreground }} testID="assistant-avatar" />
          : <Icon name="Bot" color={theme.colors.foregroundMuted} size={SIDEBAR_AVATAR.size} />}
        <View style={{ flex: 1, minWidth: 0, overflow: "hidden", gap: nativeHeader ? 0 : 2 }}>
          <Text numberOfLines={1} ellipsizeMode="tail" style={{color:theme.colors.foreground,fontSize:14,lineHeight:20,fontWeight:"600",fontFamily}}>{label}</Text>
          {timestamp}
        </View>
      </Pressable>
      {status}
      {settingsAction}
    </View>;
  }
  return <>
    {!settings && focusedComposer && activeBot && unreadAgentId && activeBot.unread &&
      <AcknowledgeBotResult botId={activeBot.id} agentId={unreadAgentId} resultId={activeBot.unread.id}
        hostId={activeBot.hostId} focused={focusedComposer} call={data.call} />}
    {nativeHeader && <View testID="assistant-header-divider" accessible={false} pointerEvents="none"
      style={{ paddingTop: 8, alignSelf: "stretch" }}>
      <SidebarSeparator />
    </View>}
    <View testID="assistant-entry">
      {bot?.agentId?.trim() ? <BotChatActivity agentId={bot.agentId} hostId={ownerId}>{renderRow}</BotChatActivity> : renderRow(null)}
      {botList.isPending && !botList.data && <ActivityIndicator accessibilityRole="progressbar" accessibilityLabel={t("loading")} size={14} />}
      {(data.error || offline || (!bot && !botList.isPending)) && <Muted theme={theme}>{data.error ||
        (offline ? t("offline") : botList.isError ? "Assistant unavailable. Tap Paseo bot to retry." : "Connect the host that owns your assistant.")}</Muted>}
    </View>
    {settings && <Modal open title={settingsBot ? [settingsBot.name, settingsHostLabel].filter(Boolean).join(" · ") : settings.title}
      icon={settingsBot ? <Portrait bot={settingsBot} size={24} /> : undefined}
      onOpenChange={(open) => {
        if (open) return;
        if (childDismiss.current) childDismiss.current();
        else setSettings(null);
      }}>
      <Modal.Content contentContainerStyle={{ paddingHorizontal: inset, paddingVertical: 20 }}>
        <ModalDismiss.Provider value={childDismiss}>
          <AssistantSettings key={settings.id} id={settings.id} live={live} theme={theme}
            hostId={settings.hostId}
            onClose={() => setSettings(null)} />
        </ModalDismiss.Provider>
      </Modal.Content>
    </Modal>}
  </>;
}
