import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useAgent, useComposers, useHosts, type AgentRef, type PluginComposer, type PluginSidebarItemProps } from "@getpaseo/plugin/client";
import { Icon, Modal } from "@getpaseo/plugin/client/ui";
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { BOT_HOST_METADATA_KEY, BOT_METADATA_KEY, type Bot, type ReviewScope } from "../shared/bots";
import { useAssistantChanges, useAssistantData, useAssistantList, type AssistantData } from "./data";
import { AssistantSettings } from "./settings";
import { ModalDismiss, Muted, Portrait, Status, row, useUiMetrics, type Theme } from "./ui";

const BOT_COLUMN_GAP = 6;
const MIN_BOT_TILE_WIDTH = 80;

type BotTile = { key: string; bot: Bot; entering: boolean; leaving: boolean };

function useBotTiles(bots: Bot[] | undefined, hostId: string) {
  const visibleTiles = () => bots?.map((bot) => ({
    key: `${bot.hostId ?? hostId}:${bot.id}`, bot, entering: false, leaving: false,
  })) ?? [];
  const [state, setState] = useState(() => ({ bots, tiles: visibleTiles() }));
  if (bots !== state.bots) {
    const tiles = visibleTiles();
    if (state.bots && bots) {
      const nextKeys = new Set(tiles.map(({ key }) => key));
      const previousKeys = new Set(state.tiles.map(({ key }) => key));
      for (const tile of tiles) tile.entering = !previousKeys.has(tile.key);
      state.tiles.forEach((tile, index) => {
        if (!nextKeys.has(tile.key)) tiles.splice(index, 0, { ...tile, leaving: true });
      });
    }
    setState({ bots, tiles });
  }
  const removeTile = useCallback((key: string) => {
    setState((previous) => ({ ...previous, tiles: previous.tiles.filter((tile) => tile.key !== key || !tile.leaving) }));
  }, []);
  return { tiles: state.tiles, removeTile };
}

function AnimatedBotTile({ tile, width, reduceMotion, onExited, children }: {
  tile: BotTile; width: number | "100%"; reduceMotion: boolean; onExited(key: string): void; children: ReactNode;
}) {
  const { key, entering, leaving } = tile;
  const [progress] = useState(() => new Animated.Value(entering && !reduceMotion ? 0 : 1));
  useEffect(() => {
    const toValue = leaving ? 0 : 1;
    if (reduceMotion) {
      progress.setValue(toValue);
      if (leaving) onExited(key);
      return;
    }
    const transition = Animated.timing(progress, { toValue, duration: 160, easing: Easing.out(Easing.quad),
      useNativeDriver: Platform.OS !== "web", isInteraction: false });
    transition.start(({ finished }) => { if (finished && leaving) onExited(key); });
    return () => transition.stop();
  }, [progress, leaving, key, onExited, reduceMotion]);
  return <Animated.View pointerEvents={leaving ? "none" : "auto"} accessibilityElementsHidden={leaving}
    importantForAccessibility={leaving ? "no-hide-descendants" : "auto"} aria-hidden={leaving}
    style={{ width, opacity: progress, transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }}>
    {children}
  </Animated.View>;
}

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
        backgroundColor: pressed ? theme.colors.surface2 : "transparent",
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

function BotPortrait({ bot, hostId, theme, t, backdrop, pendingReview }: {
  bot: Bot; hostId: string; theme: Theme; t: AssistantData["t"]; backdrop: string; pendingReview: boolean;
}) {
  const agentId = bot.agentId ?? "";
  const state = useAgent({ kind: "agent", id: agentId, hostId, key: JSON.stringify([hostId, agentId]) }, (agent) => ({
    status: agent.status, nativeAttention: !agent.background && agent.requiresAttention,
    attentionReason: agent.attentionReason, backgroundWork: agent.backgroundWork?.count ?? 0,
  }));
  const waiting = !bot.offline && (pendingReview || Boolean(bot.waiting) || state?.attentionReason === "permission");
  const running = !bot.offline && (bot.running || state?.status === "running" || state?.status === "initializing" || Boolean(state?.backgroundWork));
  const failed = bot.unread?.failed || (state?.nativeAttention && state.attentionReason === "error");
  const finished = bot.unread || (state?.nativeAttention && state.attentionReason === "finished");
  const badge = waiting ? "pending" : bot.unread?.permission ? "permission" : failed ? "failed" : running ? "running" : finished ? "finished" : null;
  const color = { pending: theme.colors.statusWarning, permission: theme.colors.statusWarning, failed: theme.colors.statusDanger,
    running: theme.colors.accent, finished: theme.colors.statusSuccess };
  const labels = { pending: "botPendingReview", permission: "botPermissionUnread",
    failed: "botFailed", running: "botRunning", finished: "botFinished" } as const;
  const size = badge === "pending" || badge === "running" ? 14 : 8;
  return <View>
    <Portrait bot={bot} size={30} />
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

function NavigationTile({ theme, label, active, icon, onPress, settingsLabel, onSettings, touchLayout, unavailable, leaving, accessibilityLabel }: {
  theme: Theme; label: string; active: boolean; icon(backdrop: string): ReactNode; onPress(): void;
  settingsLabel: string; onSettings(): void; touchLayout: boolean; unavailable: boolean; leaving: boolean; accessibilityLabel?: string;
}) {
  const [hovered, setHovered] = useState(false);
  const { fontFamily, fontSize, target } = useUiMetrics();
  const backgroundColor = active || hovered ? theme.colors.surface1 : "transparent";
  const disabled = unavailable || leaving;
  return <View onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}
    style={{ borderRadius: 8, backgroundColor, opacity: unavailable ? 0.45 : 1 }}>
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} aria-selected={active}
      disabled={disabled} onPress={onPress} style={({ pressed }) => ({
        minHeight: Math.max(target, 50), borderRadius: 8, borderWidth: 1,
        borderColor: active ? theme.colors.border : "transparent", paddingHorizontal: 4, paddingVertical: 2,
        alignItems: "center", justifyContent: "center",
        backgroundColor: pressed ? theme.colors.surface2 : "transparent",
      })}>
      {icon(backgroundColor === "transparent" ? theme.colors.surface0 : backgroundColor)}
      <Text numberOfLines={1} style={{ alignSelf: "stretch", textAlign: "center", color: theme.colors.foreground, fontFamily,
        fontSize: Math.max(12, Math.round(fontSize * 12 / 14)),
        fontWeight: active ? "600" : "400" }}>{label}</Text>
    </Pressable>
    {!disabled && <View pointerEvents="box-none" style={{ position: "absolute", top: 0, right: 0 }}>
      <SidebarAction {...{ theme }} label={settingsLabel} icon="Settings2" onPress={onSettings}
        visible={touchLayout || hovered} />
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

export function AssistantSidebar({ theme, host, layout, openScreen, reviewScopes, shelf = false, navigateAgent }: Pick<PluginSidebarItemProps, "host" | "layout" | "theme" | "openScreen"> & {
  shelf?: boolean;
  navigateAgent?(ref: AgentRef): void;
  reviewScopes?: ReadonlyMap<string, Pick<ReviewScope, "draftIds"> & Partial<Pick<ReviewScope, "botId">>>;
}) {
  const data = useAssistantData();
  const live = useAssistantChanges();
  const hosts = useHosts();
  const { t } = data;
  const { fontFamily, fontSize, target, inset } = useUiMetrics();
  const [focusedComposer] = useComposers({ focused: true });
  const activeBotId = focusedComposer?.agent.metadata[BOT_METADATA_KEY];
  const activeHostId = focusedComposer?.agent.metadata[BOT_HOST_METADATA_KEY] ?? host.id;
  const latestOpen = useRef(0);
  const childDismiss = useRef<(() => void) | null>(null);
  const [settings, setSettings] = useState<{ id?: string; hostId?: string; title: string } | null>(null);
  const [expanded, setExpanded] = useState(true);
  const [gridWidth, setGridWidth] = useState(0);
  const browser = globalThis as { matchMedia?: (query: string) => { matches: boolean } };
  const [reduceMotion, setReduceMotion] = useState(() => browser.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  useEffect(() => {
    let mounted = true;
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => { if (mounted) setReduceMotion(enabled); });
    return () => { mounted = false; subscription.remove(); };
  }, []);
  const botList = useAssistantList(data, host.id, hosts);
  const hostStatuses = JSON.stringify(hosts.map(({ serverId, status }) => [serverId, status]));
  const lastHostStatuses = useRef(hostStatuses);
  const { refetch } = botList;
  useEffect(() => {
    if (hostStatuses === lastHostStatuses.current) return;
    lastHostStatuses.current = hostStatuses;
    void refetch();
  }, [hostStatuses, refetch]);
  const bots = botList.data?.bots ?? [];
  const { tiles, removeTile } = useBotTiles(botList.data?.bots, host.id);
  const reachable = new Set(botList.data?.reachableHostIds ?? [host.id]);
  const registered = new Set(botList.data?.registeredHostIds ?? [host.id]);
  const settingsBot = settings?.id ? bots.find((bot) => bot.id === settings.id && bot.hostId === settings.hostId) : undefined;
  const settingsHostLabel = settingsBot && (hosts.find(({ serverId }) => serverId === settingsBot.hostId)?.label || settingsBot.hostLabel);
  const { width } = useWindowDimensions();
  const touchLayout = layout.compact || width < 500 || layout.platform !== "web" ||
    browser.matchMedia?.("(hover: none) and (pointer: coarse)").matches === true;
  const columns = Math.max(1, Math.floor((gridWidth + BOT_COLUMN_GAP) / (MIN_BOT_TILE_WIDTH + BOT_COLUMN_GAP)));
  const tileWidth = gridWidth ? Math.floor((gridWidth - (columns - 1) * BOT_COLUMN_GAP) / columns) : "100%";
  const activeBot = bots.find((bot) => bot.id === activeBotId && (bot.hostId ?? host.id) === activeHostId);
  const unreadAgentId = activeBot?.unread?.agentId ?? activeBot?.agentId;
  const pendingReviewBots = new Set<string>();
  if (reviewScopes) {
    for (const [agentId, scope] of reviewScopes) {
      if (!scope.draftIds.length) continue;
      if (scope.botId) pendingReviewBots.add(scope.botId);
      const owner = bots.find((bot) => (bot.hostId ?? host.id) === host.id && bot.agentId === agentId);
      if (owner) pendingReviewBots.add(owner.id);
    }
  }
  function openAgent(ref: AgentRef) {
    if (navigateAgent) { navigateAgent(ref); return; }
    openScreen({ screenId: "open-chat", params: { agentId: ref.id, serverId: ref.hostId } });
  }

  const ShelfScroll = shelf ? ScrollView : View;
  return <>
    {!settings && focusedComposer && activeBot && unreadAgentId && activeBot.unread &&
      <AcknowledgeBotResult botId={activeBot.id} agentId={unreadAgentId} resultId={activeBot.unread.id}
        hostId={activeBot.hostId} focused={focusedComposer} call={data.call} />}
    <View testID={shelf ? "bots-before-chat-groups" : undefined} style={{ paddingBottom: shelf ? 2 : 8, borderBottomWidth: shelf ? 1 : 0, borderColor: theme.colors.border }}>
      <View style={{ ...row, justifyContent: "space-between", marginHorizontal: 8,
        minHeight: Math.max(36, target), paddingLeft: 8, paddingRight: 4, marginBottom: 4 }}>
        {shelf ? <>
          <Pressable accessibilityRole="button" accessibilityLabel="Bots" accessibilityState={{ expanded }}
            onPress={() => setExpanded(value => !value)} style={{ ...row, flex: 1, minHeight: 44 }}>
            <Text style={{ flex: 1, fontFamily, fontSize, color: theme.colors.foreground, fontWeight: "600" }}>{t("assistants")}</Text>
            <Icon name={expanded ? "ChevronDown" : "ChevronRight"} size={14} color={theme.colors.foregroundMuted} />
          </Pressable>
          <SidebarAction fullTarget theme={theme} label="Manage bots" icon="Settings2" onPress={() => openScreen({ screenId: "bots" })} />
        </> : <Text style={{ flex: 1, color: theme.colors.foregroundMuted, fontFamily, fontSize }}>{t("assistants")}</Text>}
        <SidebarAction fullTarget={shelf} {...{ theme }} label={t("add")} icon="Plus"
          onPress={() => setSettings({ title: t("add") })} />
      </View>
      {!!data.error && <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
        <Status {...{ theme }} text={data.error} />
      </View>}
      {(!shelf || expanded) && !botList.data && <View accessibilityRole="progressbar" accessibilityLabel={t("loading")}
        style={{ ...row, paddingHorizontal: 16, minHeight: target }}>
        <ActivityIndicator size={14} color={theme.colors.foregroundMuted} />
        <Muted theme={theme}>{t("loading")}</Muted>
      </View>}
      {(!shelf || expanded) && <ShelfScroll {...(shelf ? { horizontal: true, keyboardShouldPersistTaps: "handled" as const, showsHorizontalScrollIndicator: false } : {})}><View testID="paseo-bots-grid" onLayout={({ nativeEvent }) => setGridWidth(nativeEvent.layout.width)}
        style={{ marginHorizontal: 8, flexDirection: "row", flexWrap: shelf ? "nowrap" : "wrap", columnGap: BOT_COLUMN_GAP, rowGap: 4 }}>
        {tiles.map((tile) => {
          const { bot } = tile;
          const appHost = hosts.find(({ serverId }) => serverId === bot.hostId);
          const unavailable = bot.offline || (appHost && appHost.status !== "online");
          return <AnimatedBotTile key={tile.key} {...{ tile, reduceMotion }} width={shelf ? 80 : tileWidth} onExited={removeTile}>
          <NavigationTile {...{ theme }} label={bot.name} leaving={tile.leaving} unavailable={Boolean(unavailable)}
            accessibilityLabel={unavailable ? bot.name + " · " + t("offline") : undefined}
            icon={(backdrop) => <BotPortrait {...{ bot, theme, t, backdrop }} hostId={bot.hostId ?? host.id}
              pendingReview={(bot.hostId ?? host.id) === host.id && pendingReviewBots.has(bot.id)} />}
            active={bot === activeBot}
            onPress={() => {
              const request = ++latestOpen.current;
              data.setError("");
              void data.call({ op: "open", id: bot.id, hostId: bot.hostId }).then(({ agent }) => {
                if (!agent || request !== latestOpen.current) return;
                openAgent(agent);
                if (agent.id !== bot.agentId) void botList.refetch();
              }).catch((error) => {
                if (request === latestOpen.current) data.setError(data.label(error));
              });
            }}
            settingsLabel={bot.name + " · " + t("settings")}
            onSettings={() => setSettings({ id: bot.id, hostId: bot.hostId, title: t("settings") })}
            touchLayout={touchLayout} />
          </AnimatedBotTile>;
        })}
      </View></ShelfScroll>}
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
          <AssistantSettings key={settings.id ?? "new"} id={settings.id} live={live} theme={theme}
            hostId={settings.hostId} hosts={hosts} reachableHostIds={reachable} registeredHostIds={registered}
            currentHostId={host.id} currentHostLabel={host.label}
            onClose={() => setSettings(null)} />
        </ModalDismiss.Provider>
      </Modal.Content>
    </Modal>}
  </>;
}
