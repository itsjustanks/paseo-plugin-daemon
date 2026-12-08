import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Platform, View, useWindowDimensions } from "react-native";
import { type PluginClientContext, type PluginButtonRegistration, type PluginTimelineItemProps, useTranslation } from "@getpaseo/plugin/client";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { reviewChanges, reviewRpc, type Profile, type ReviewDraft, type ReviewRow, type ReviewScope } from "../shared/bots";
import { EventConnectionButton, EventNotice } from "./event-tasks";
import { BotProfileFields } from "./bot-profile-fields";
import type { ColorValidation } from "./color-picker";
import { assistantErrorKey, useAssistantData } from "./data";
import { agentConfigErrorField, changedAgentConfigError } from "./review-content";
import { ReviewDialog } from "./review-dialog";
import { DialogReviewContent, ReviewPanel, reviewLabels, reviewObjectName, usesReviewDialog } from "./review-panel";
import { messages } from "./strings";
import { ActionBar, Button, ModalLoading, Status, ModalText, UiMetrics, useFloatingMessage, wrapRow, type Theme } from "./ui";
import { focusFirstControl, observeChatViewport, reviewChangeControl, reviewFocus, reviewKeyboardNavigation } from "./web";

type Resolve = "confirm" | "discard" | "retry";
type RowProps = PluginTimelineItemProps<ReviewRow>;
const rowLabels = {
  pending: "reviewExpired", confirmed: "reviewConfirmed", queued: "reviewQueued", discarded: "reviewDiscarded", replaced: "reviewReplaced", expired: "reviewExpired",
} as const;
const taskConfigErrors = new Set(["TASK_AGENT_UNAVAILABLE", "TASK_MODE_REQUIRED", "TASK_PROMPT_REQUIRED", "TASK_CADENCE_UNSUPPORTED"]);

export function installReviews(client: PluginClientContext, cache: QueryClient) {
  let scopes: Map<string, ReviewScope> | null = null;
  const anchors = new Map<string, View>();
  const resolvedAnchors = new Map<string, ReviewRow>();
  const pills = new Map<string, PluginButtonRegistration<ReturnType<typeof messages.message>>>();
  const revealing = new Set<string>();
  const keyboardNavigations = new Map<string, NonNullable<ReturnType<typeof reviewKeyboardNavigation>> & { draftId: string }>();
  const submitting = new Map<string, ReviewScope>();
  const lists = new WeakMap<ReviewScope, ReturnType<typeof load>>();
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };
  const getScopes = () => scopes;

  function acceptReceipt(anchor: ReviewRow) {
    resolvedAnchors.set(anchor.id, anchor);
    emit();
  }

  function emit() {
    for (const listener of listeners) listener();
  }

  function load({ botId, agentId }: ReviewScope) {
    return client.rpc(reviewRpc, { botId, agentId, op: "list" });
  }

  function loadDrafts(scope: ReviewScope) {
    const pending = lists.get(scope);
    if (pending) return pending;
    const request = load(scope).finally(() => lists.delete(scope));
    lists.set(scope, request);
    return request;
  }

  async function submit(agentId: string, id: string, run: () => Promise<boolean>, beforeUnlock: (finished: boolean) => void) {
    const scope = scopes?.get(agentId);
    if (submitting.has(agentId) || scope?.draftIds[0] !== id) return;
    submitting.set(agentId, scope);
    emit();
    let finished = false;
    try {
      finished = await run();
    } finally {
      beforeUnlock(finished);
      submitting.delete(agentId);
      emit();
    }
  }

  function syncPills() {
    for (const [agentId, pill] of pills) {
      if (scopes?.has(agentId)) continue;
      pill.remove();
      pills.delete(agentId);
    }
    for (const { agentId, workspaceId } of scopes?.values() ?? []) {
      if (pills.has(agentId)) continue;
      const title = messages.message("reviewOpen");
      pills.set(agentId, client.addComposerPill({
        id: "queued-review", agentId, workspaceId,
        button: { title, icon: "FilePenLine", behavior: { kind: "action", async onPress() {
          const scope = scopes?.get(agentId);
          if (!scope || revealing.has(agentId) || submitting.has(agentId)) return;
          keyboardNavigations.get(agentId)?.navigation.abort();
          const keyboard = reviewKeyboardNavigation();
          if (keyboard) {
            keyboardNavigations.set(agentId, { ...keyboard, draftId: scope.draftIds[0] });
            keyboard.navigation.signal.addEventListener("abort", () => keyboardNavigations.delete(agentId), { once: true });
            if (finishKeyboardNavigation(scope)) return;
          }
          const focus = reviewFocus(anchors.get(scope.anchorId));
          if (focus?.visible) {
            focus.reveal(!keyboard);
            return;
          }
          revealing.add(agentId);
          try {
            const result = await client.rpc(reviewRpc, { botId: scope.botId, agentId, op: "reveal", anchorId: scope.anchorId });
            if (result.error) keyboard?.navigation.abort();
          } catch (error) {
            keyboard?.navigation.abort();
            throw error;
          } finally {
            revealing.delete(agentId);
          }
        } } },
      }));
    }
  }

  function finishKeyboardNavigation(scope: ReviewScope, inline = false) {
    const { agentId, anchorId } = scope;
    const request = keyboardNavigations.get(agentId);
    if (!request || request.draftId !== scope.draftIds[0] || scopes?.get(agentId)?.anchorId !== anchorId) return false;
    const anchor = anchors.get(anchorId);
    const control = reviewChangeControl(anchor);
    const inlineFocus = inline ? reviewFocus(anchor) : undefined;
    if (!control && !inlineFocus?.visible) return false;
    const [focused] = client.composers({ focused: true });
    request.navigation.abort();
    if (!request.canFocus() || !focused || focused !== client.composers({ agentId })[0]) return false;
    if (control) {
      control.scrollIntoView({ block: "nearest" });
      control.focus({ preventScroll: true });
    } else if (inlineFocus) {
      inlineFocus.reveal(true);
    }
    return true;
  }

  const stop = client.subscribe(reviewChanges, {}, ({ scopes: next }) => {
    scopes = new Map(next.map((scope) => {
      const previous = scopes?.get(scope.agentId);
      return [scope.agentId, previous?.anchorId === scope.anchorId && previous.revision === scope.revision ? previous : scope];
    }));
    for (const [agentId, request] of keyboardNavigations) {
      if (scopes.get(agentId)?.draftIds[0] !== request.draftId) request.navigation.abort();
    }
    syncPills();
    emit();
  });
  void stop.ready.catch(() => undefined);

  function Timeline({ item: { data }, agentId, theme, layout, host }: RowProps) {
    const { t } = useTranslation(messages);
    const scope = useSyncExternalStore(subscribe, () => submitting.get(agentId) ?? scopes?.get(agentId));
    const ready = useSyncExternalStore(subscribe, () => scopes !== null);
    const locked = useSyncExternalStore(subscribe, () => submitting.has(agentId));
    const resolved = useSyncExternalStore(subscribe, () => resolvedAnchors.get(data.id));
    const isAnchor = scope?.anchorId === data.id;
    const available = data.state === "pending" && scope?.draftIds.includes(data.id);
    const receipt = !data.anchorId && data.state !== "anchor" && (data.state !== "pending" || (ready && !available && !isAnchor));
    const savedGroup = data.receipts;
    const localGroup = resolved?.receipts;
    const group = (localGroup?.length ?? 0) > (savedGroup?.length ?? 0) ? localGroup : savedGroup;
    if (!isAnchor && !receipt && !group?.length) return null;
    return <UiMetrics compact={layout.compact || layout.platform !== "web"}>
      {(group ?? (receipt ? [data] : [])).map((item) => {
        if (item.state === "anchor") return null;
        if (item.eventTask) {
          const { botId, taskId, source, waiting } = item.eventTask;
          const connect = source !== "paseo" && <QueryClientProvider client={cache}>
            <EventConnectionButton {...{ theme, taskId, source }} hostId={host.id} id={botId} />
          </QueryClientProvider>;
          return <EventNotice key={item.id} theme={theme} testID="bot-event-saved" title={t("eventSaved")} action={connect}>
            <ModalText theme={theme} size="caption" muted>
              {t(source === "paseo" ? "eventReady" : waiting ? "eventWaiting" : "eventReceiving")}
            </ModalText>
          </EventNotice>;
        }
        if (item.mcp) {
          const label = item.state === "confirmed" ? (item.mcp.action === "delete" ? "mcpDeleted" : "mcpSaved") : rowLabels[item.state];
          return <EventNotice key={item.id} theme={theme} testID="bot-mcp-receipt" title={t(label)}>
            <ModalText theme={theme} muted>{item.mcp.botName} · {item.name}
              {item.mcp.pendingReopen ? " · " + t("mcpPending") : ""}</ModalText>
          </EventNotice>;
        }
        const label = item.created ? "reviewCreated"
          : item.hubAction && item.state === "confirmed" ? (item.hubAction === "bind" ? "hubBound" : "hubUnbound")
          : rowLabels[item.state];
        return <View key={item.id} testID="paseo-bots-review-receipt" style={{ ...wrapRow, paddingVertical: 4 }} accessibilityLiveRegion="polite">
          <ModalText theme={theme} size="caption" strong>{item.name}</ModalText>
          <ModalText theme={theme} size="caption" muted>{t(label)}</ModalText>
        </View>;
      })}
      {isAnchor && <Slot {...{ scope, theme, host, locked }} row={data} />}
    </UiMetrics>;
  }

  function Slot({ scope, theme, host, locked, row }: {
    scope: ReviewScope; theme: Theme; host: RowProps["host"]; locked: boolean; row?: ReviewRow;
  }) {
    const { agentId } = scope;
    const draftId = scope.draftIds[0];
    const anchor = useRef<View>(null);
    const lastFocus = useRef<ReturnType<typeof reviewFocus>>(undefined);
    const restoreFocus = useRef<ReturnType<typeof reviewFocus>>(undefined);
    const previousId = useRef(draftId);
    const [dialogOpen, setDialogOpen] = useState(false);

    useLayoutEffect(() => {
      if (anchor.current) anchors.set(scope.anchorId, anchor.current);
      finishKeyboardNavigation(scope);
      return () => { anchors.delete(scope.anchorId); };
    }, [scope]);
    useLayoutEffect(() => {
      if (draftId === previousId.current) return;
      previousId.current = draftId;
      if (scope.conflictId !== draftId) setDialogOpen(false);
      const focus = restoreFocus.current ?? lastFocus.current;
      restoreFocus.current = undefined;
      const [focused] = client.composers({ focused: true });
      if (focus?.ownsFocus() && focused && focused === client.composers({ agentId })[0]) focus.reveal(true);
    }, [agentId, draftId, scope.conflictId]);

    return <View ref={anchor} tabIndex={-1} testID="paseo-bots-review-anchor"
      onFocus={() => { lastFocus.current = reviewFocus(anchor.current); }}
      onBlur={() => { lastFocus.current = undefined; }}>
      <QueryClientProvider client={cache}>
        <ReviewCard key={draftId} {...{ theme, host, scope, locked, client, loadDrafts, acceptReceipt, dialogOpen, setDialogOpen }}
          id={draftId} row={draftId === row?.id ? row : undefined}
          onNavigationReady={(inline) => { finishKeyboardNavigation(scope, inline); }}
          submit={(run) => {
            const focus = reviewFocus(anchor.current);
            return submit(agentId, draftId, run, (finished) => {
              if (finished || scopes?.get(agentId)?.draftIds[0] !== draftId) restoreFocus.current = focus;
            });
          }} />
      </QueryClientProvider>
    </View>;
  }

  return { Timeline, useScopes: () => useSyncExternalStore(subscribe, getScopes), dispose() {
    stop();
    for (const pill of pills.values()) pill.remove();
    pills.clear();
    anchors.clear();
    for (const request of keyboardNavigations.values()) request.navigation.abort();
    resolvedAnchors.clear();
    scopes = null;
    submitting.clear();
    listeners.clear();
  } };
}

function ReviewCard({ client, id, row, scope, theme, host, locked, loadDrafts, submit, acceptReceipt, dialogOpen, setDialogOpen, onNavigationReady }: {
  client: PluginClientContext; id: string; row?: ReviewRow; scope: ReviewScope; theme: Theme; host: RowProps["host"];
  locked: boolean; dialogOpen: boolean; setDialogOpen(open: boolean): void;
  loadDrafts(scope: ReviewScope): Promise<{ drafts: ReviewDraft[]; error?: string }>;
  submit(run: () => Promise<boolean>): Promise<void>;
  acceptReceipt(anchor: ReviewRow): void;
  onNavigationReady(inline: boolean): void;
}) {
  const data = useAssistantData();
  const { t } = data;
  const showError = useFloatingMessage();
  const { height } = useWindowDimensions();
  const card = useRef<View>(null);
  const dialogNotice = useRef<View>(null);
  const restoreDialogFocus = useRef(false);
  useLayoutEffect(() => {
    if (!dialogOpen && restoreDialogFocus.current) {
      restoreDialogFocus.current = false;
      focusFirstControl(dialogNotice.current);
    }
  }, [dialogOpen]);
  const [viewport, setViewport] = useState<number>();
  useEffect(() => observeChatViewport(card.current, setViewport), []);
  const maxHeight = Math.floor((Platform.OS === "web" ? viewport ?? height : height) * 0.72);
  const [width, setWidth] = useState<number>();
  const showDetails = useRef(false);
  const [draft, setDraft] = useState<ReviewDraft>();
  const [edited, setEdited] = useState<Profile>();
  const [profileExpanded, setProfileExpanded] = useState(false);
  const [agentFocusRequest, requestAgentFocus] = useState(0);
  const [taskIssue, setTaskIssue] = useState<{ index?: number; reason: ReturnType<typeof assistantErrorKey> }>();
  const [selectedTasks, setSelectedTasks] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<"" | "reviewExpired" | ReturnType<typeof assistantErrorKey>>("");
  const [pending, setPending] = useState<Resolve | null>(null);
  const [retryingTask, setRetryingTask] = useState<number>();
  const [nameFocusRequest, requestNameFocus] = useState(0);
  const colorValidation = useRef<ColorValidation>(null);
  const active = draft;
  const profile = active?.kind === "bot.create" && !active.created ? edited ?? active.after : undefined;
  useLayoutEffect(() => {
    if (dialogNotice.current || active) onNavigationReady(!dialogNotice.current);
  }, [active, onNavigationReady]);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setLoadFailed(false);
    void loadDrafts(scope).then((result) => {
      if (!mounted) return;
      const next = result.drafts.find((item) => item.id === id);
      setDraft(next);
      setLoadFailed(Boolean(result.error && result.error !== "AGENT_NOT_FOUND"));
      if (next) setError((current) => current === "reviewExpired" ? "" : current);
      else if (!result.error || result.error === "AGENT_NOT_FOUND") setError("reviewExpired");
    }).catch(() => { if (mounted) setLoadFailed(true); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [scope, id, loadDrafts, attempt]);

  async function resolve(op: Resolve, taskIndex?: number) {
    if (!active || loading || loadFailed || error === "reviewExpired") return;
    if (op === "confirm" && profile && !profile.name.trim()) {
      setProfileExpanded(true);
      requestNameFocus((count) => count + 1);
      return;
    }
    if (op === "confirm" && colorValidation.current?.validate() === false) {
      setProfileExpanded(true);
      return;
    }
    const { botId, agentId } = scope;
    await submit(async () => {
      setPending(op);
      setRetryingTask(taskIndex);
      setError("");
      setTaskIssue(undefined);
      try {
        const result = await client.rpc(reviewRpc, op === "retry" ? { botId, agentId, op, id, taskIndex: taskIndex! }
          : op === "confirm" ? { botId, agentId, op, id, selectedTasks, profile } : { botId, agentId, op, id });
        if (result.error) {
          if (result.error === "REVIEW_NOT_FOUND") setAttempt((count) => count + 1);
          else {
            const reason = assistantErrorKey(result.error);
            if (op === "confirm" && profile) {
              if (result.taskIndex !== undefined && selectedTasks.includes(result.taskIndex)) {
                setTaskIssue({ index: result.taskIndex, reason });
                const name = active.kind === "bot.create" ? active.tasks?.[result.taskIndex]?.name : undefined;
                showError(`${name ?? t("reviewUnnamedSchedule")} · ${t(reason)} ${t("reviewTaskItemRecovery")}`);
                return false;
              }
              if (agentConfigErrorField(reason)) {
                setProfileExpanded(true);
                requestAgentFocus((count) => count + 1);
                showError(t(reason));
              } else if (taskConfigErrors.has(result.error)) {
                setTaskIssue({ reason });
                return false;
              }
            }
            setError(reason);
          }
          return false;
        }
        const next = result.drafts.find((item) => item.id === id);
        if (result.anchor) acceptReceipt(result.anchor);
        if (dialogOpen && !next && !result.replacementId) setDialogOpen(false);
        setDraft(next);
        return !next;
      } catch {
        // The server may have applied the operation before the connection dropped.
        setError("failed");
        setAttempt((count) => count + 1);
        return false;
      } finally {
        setPending(null);
        setRetryingTask(undefined);
      }
    });
  }

  const title = active ? t(reviewLabels(active).title) : undefined;
  const name = profile?.name.trim() || (active ? reviewObjectName(active) : row?.name);
  const state = error === "reviewExpired" ? "reviewExpired"
    : active?.kind === "bot.create" && active.created ? "reviewBotCreated" : "reviewPending";
  const nameError = nameFocusRequest > 0 && profile && !profile.name.trim() ? t("reviewNameRequired") : undefined;
  const agentField = profile ? agentConfigErrorField(error) : undefined;
  const agentIssue = agentField && error && error !== "reviewExpired" ? { field: agentField, text: t(error) } : undefined;
  const errorText = loadFailed ? t("failed") : !agentIssue && error && error !== "reviewExpired" ? t(error) : "";
  const dialogDraft = active && usesReviewDialog(active) ? active : undefined;
  const mcp = active?.kind === "mcp.change" ? active : row?.mcp;
  const changed = scope.conflictId === id || row?.conflict;
  if (dialogDraft || mcp || dialogOpen) {
    const mcpTitle = mcp && ({ create: "mcpReviewAdd", edit: "mcpReviewEdit", delete: "mcpReviewDelete" } as const)[mcp.action];
    const label = title ?? t(mcpTitle ?? "reviewOpen");
    const labels = dialogDraft && reviewLabels(dialogDraft);
    const disabled = locked || loading || loadFailed || error === "reviewExpired";
    const owner = mcp?.botName ?? (dialogDraft?.kind === "bot.edit" ? dialogDraft.before.name
      : dialogDraft?.kind === "skill.edit" || dialogDraft?.kind === "skill.manage" ? dialogDraft.owner : name);
    return <>
      <View ref={dialogNotice} testID="paseo-bots-review-trigger">
        <EventNotice theme={theme} testID={mcp ? "bot-mcp-review" : "paseo-bots-change-review"} title={label}
          action={<Button theme={theme} label={t("reviewViewChanges")} outline onPress={() => setDialogOpen(true)} />}>
          <ModalText theme={theme} muted>{[mcp?.botName, name, t(state)].filter(Boolean).join(" · ")}</ModalText>
        </EventNotice>
      </View>
      <ReviewDialog open={dialogOpen} title={label}
        owner={[owner, host.label?.trim() || host.id].filter(Boolean).join(" · ")}
        closeLabel={t("reviewClose")} theme={theme} onClose={() => {
          if (locked) return;
          restoreDialogFocus.current = true;
          setDialogOpen(false);
        }}>
        {!dialogDraft && (loading || locked) && <ModalLoading theme={theme} label={t("loading")} />}
        {dialogDraft && <DialogReviewContent draft={dialogDraft} {...{ theme, t }} />}
        {dialogDraft && changed && <View accessibilityLiveRegion="polite">
          <ModalText theme={theme}>{t(mcp ? "mcpReviewRecheck" : "reviewRecheck")}</ModalText>
        </View>}
        <Status theme={theme} text={error === "reviewExpired" ? t("reviewExpired") : errorText} />
        {loadFailed ? <Button theme={theme} label={t("retry")} onPress={() => setAttempt((count) => count + 1)} />
          : labels && <ActionBar>
            <Button theme={theme} label={t("reviewDiscard")} outline disabled={disabled} busy={pending === "discard"}
              onPress={() => void resolve("discard")} />
            <Button theme={theme} label={t(labels.confirm)} primary danger={mcp?.action === "delete"} disabled={disabled}
              busy={pending === "confirm"} onPress={() => void resolve("confirm")} />
          </ActionBar>}
      </ReviewDialog>
    </>;
  }
  const identity = <ModalText theme={theme} strong numberOfLines={2}>{name || t("reviewOpen")}</ModalText>;
  const status = <ModalText theme={theme} muted size="caption">{t(state)}</ModalText>;
  const action = title && <ModalText theme={theme} muted size="caption">{title}</ModalText>;
  return <View ref={card} testID="paseo-bots-review-card" onLayout={({ nativeEvent }) => {
    setWidth(nativeEvent.layout.width);
    if (showDetails.current) {
      showDetails.current = false;
      reviewFocus(card.current)?.reveal();
    }
  }} style={{
    maxHeight, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, backgroundColor: theme.colors.surface1,
  }}>
    <View testID="paseo-bots-review-header" style={{ gap: 4, padding: 12 }} accessibilityLiveRegion="polite">
      {active?.kind === "event-task.change" ? <View style={{ ...wrapRow, justifyContent: "space-between" }}>
        <ModalText theme={theme} strong>{title}</ModalText>{status}
      </View> : active?.kind === "bot.create" ? <View style={{ ...wrapRow, justifyContent: "space-between", alignItems: "flex-start" }}>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>{identity}{status}</View>
        {action}
      </View> : <>
        {identity}
        <View style={{ ...wrapRow, justifyContent: "space-between" }}>{action}{status}</View>
      </>}
    </View>
    <ReviewPanel draft={active} {...{ theme, t, pending, selectedTasks, retryingTask, profileExpanded, taskIssue }}
      onProfileToggle={() => setProfileExpanded(!profileExpanded)}
      memoryEnabled={profile?.memoryEnabled ?? true}
      onMemoryEnabledChange={(memoryEnabled) => {
        if (profile) setEdited((current) => ({ ...(current ?? profile), memoryEnabled }));
      }}
      compact={width !== undefined && width < 440} onExpand={() => { showDetails.current = true; }}
      loading={loading && !active} disabled={locked || loading || loadFailed || error === "reviewExpired"}
      changed={changed}
      error={errorText}
      profileFields={profile && <BotProfileFields {...{ theme, data, profile, nameError, nameFocusRequest, colorValidation, agentFocusRequest, agentIssue }} hostId={host.id}
        hostField={<ModalText theme={theme}>{host.label?.trim() || host.id || t("reviewHostUnselected")}</ModalText>}
        pending={locked || loading} onChange={(fields) => {
          setEdited((current) => ({ ...(current ?? profile), ...fields }));
          if ("agentConfig" in fields) {
            setError((current) => changedAgentConfigError(current, profile.agentConfig, fields.agentConfig) ? "" : current);
          }
        }} />}
      onResolve={(op) => void resolve(op)}
      onTaskSelection={(index, selected) => {
        if (!selected) setTaskIssue((current) => current?.index === index ? undefined : current);
        setSelectedTasks((current) => selected ? [...new Set([...current, index])] : current.filter((item) => item !== index));
      }}
      onRetryTask={(index) => void resolve("retry", index)}
      onRetry={loadFailed ? () => setAttempt((count) => count + 1) : undefined} />
  </View>;
}
