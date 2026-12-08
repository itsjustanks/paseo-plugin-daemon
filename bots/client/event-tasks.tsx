import { useCallback, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { copyText, Icon, Modal } from "@getpaseo/plugin/client/ui";
import { Platform, Pressable, View, useWindowDimensions } from "react-native";
import type { BotAgentConfig } from "../shared/bots";
import { eventTaskConfig, eventTrigger, type EventTask, type EventTaskConfig, type EventTaskMutation } from "../shared/event-tasks";
import { agentChoices, modelThinking, providerLabel, useAgentOptions, useAgentProviders } from "./agent-options";
import { readableMuted } from "./colors";
import { AgentSelect } from "./bot-agent-settings";
import { useAssistantData, type AssistantData } from "./data";
import { ActionBar, Button, ConfirmDelete, Field, Message, ModalDismiss, ModalLoading, ModalState, ModalText, Muted, useUiMetrics, wrapRow, type Theme } from "./ui";

type Trigger = EventTaskConfig["trigger"];
type Props = { id: string; hostId?: string; theme: Theme; data: AssistantData };
export const eventSourceLabel = { webhook: "eventWebhook", github: "eventGitHub", paseo: "eventPaseo" } as const;
export const eventLabel = { request: "eventRequest", pull_request: "eventPr", issues: "eventIssue", turn_finished: "eventTurn" } as const;
const sourceEvents = {
  webhook: ["request"], github: ["pull_request", "issues"], paseo: ["turn_finished"],
} as const;

export function eventTriggerLabel(trigger: Trigger, t: AssistantData["t"]) {
  return [t(eventSourceLabel[trigger.source]), "repository" in trigger && trigger.repository, t(eventLabel[trigger.event])].filter(Boolean).join(" · ");
}

function status(task: EventTask) {
  if (task.blocked) return "eventBlocked";
  if (!task.enabled) return "eventPaused";
  if (task.trigger.source === "paseo") return "eventReady";
  return task.receivedAt ? "eventReceiving" : "eventWaiting";
}

export function useEventTasks({ data, id, hostId }: Pick<Props, "id" | "hostId" | "data">, enabled = true) {
  return useQuery({
    queryKey: ["assistants", id, "event-tasks", hostId, "local"], enabled, retry: false,
    queryFn: async () => (await data.call({ op: "tasks", id, hostId, change: { action: "list", kind: "event_trigger" } })).eventTriggers ?? [],
    refetchInterval: 8_000,
  });
}

export function EventTaskList(props: Props & { onEdit(task?: EventTask): void; onConnect(taskId: string): void }) {
  const { data, id, hostId, theme, onEdit, onConnect } = props;
  const { t } = data;
  const tasks = useEventTasks({ data, id, hostId });
  const add = <Button theme={theme} primary label={t("eventCreate")} icon="Plus" onPress={() => onEdit()} />;
  return <View style={{ gap: 12 }}>
    {!!tasks.data?.length && !tasks.isError && <View style={{ alignItems: "flex-end" }}>{add}</View>}
    {tasks.isPending ? <ModalLoading theme={theme} label={t("loading")} />
      : tasks.isError ? <ModalState theme={theme} icon="CircleAlert" text={data.label(tasks.error)} error>
        <Button theme={theme} label={t("retry")} onPress={() => void tasks.refetch()} />
      </ModalState>
      : !tasks.data.length ? <ModalState theme={theme} text={t("eventEmpty")} icon="Zap">{add}</ModalState>
      : tasks.data.map((task) => <View key={task.id} style={{
        borderTopWidth: 1, borderTopColor: theme.colors.border, paddingVertical: 8, gap: 6,
      }}>
        <ModalText theme={theme} strong>{eventTriggerLabel(task.trigger, t)}</ModalText>
        <Muted theme={theme}>{providerLabel(task.agent.provider)} · {task.agent.model} · {t(status(task))}</Muted>
        <View style={{ ...wrapRow, gap: 8 }}>
          <Button theme={theme} outline icon="Pencil" label={t("edit")} onPress={() => onEdit(task)} />
          {task.trigger.source !== "paseo" && <Button theme={theme} outline label={t("eventConnect")} icon="ArrowUpRight" onPress={() => onConnect(task.id)} />}
        </View>
      </View>)}
  </View>;
}

export function EventNotice({ theme, testID, title, icon, tone, action, children }: {
  theme: Theme; testID: string; title: string; icon?: string; tone?: string; action?: ReactNode; children?: ReactNode;
}) {
  return <View testID={testID} accessibilityLiveRegion="polite" style={{
    gap: 8, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface0, padding: 16,
  }}>
    <View style={{ ...wrapRow, columnGap: 12, rowGap: 8 }}>
      <View testID={testID + "-title"} style={{
        flexDirection: "row", alignItems: "center", gap: 8, flexGrow: 1, flexShrink: 1, minWidth: 0, maxWidth: "100%",
      }}>
        {icon && <Icon name={icon} size={16} color={tone} />}
        <View style={{ flexShrink: 1, minWidth: 0 }}><ModalText theme={theme} strong>{title}</ModalText></View>
      </View>
      {action && <View testID={testID + "-action"} style={{ flexShrink: 0, maxWidth: "100%", marginStart: "auto" }}>{action}</View>}
    </View>
    {children && <View testID={testID + "-body"} style={{ gap: 4 }}>{children}</View>}
  </View>;
}

export function EventFieldRow({ narrow, children }: { narrow: boolean; children: ReactNode }) {
  return <View style={{ flexDirection: narrow ? "column" : "row", columnGap: 10, rowGap: 12 }}>{children}</View>;
}

export function EventFieldGroup({ theme, narrow, title, testID, children }: {
  theme: Theme; narrow: boolean; title: string; testID: string; children: ReactNode;
}) {
  return <View testID={testID} style={{ backgroundColor: theme.colors.surface2, borderRadius: 8, padding: narrow ? 12 : 16, gap: 12 }}>
    <ModalText theme={theme} strong>{title}</ModalText>
    {children}
  </View>;
}

export function EventReadField({ theme, label, children, column }: {
  theme: Theme; label: string; children: ReactNode; column?: boolean;
}) {
  const { foregroundMuted, foreground, surface2 } = theme.colors;
  return <View style={{
    flexDirection: "row", alignItems: "baseline", ...(column && { flex: 1 }), gap: 8, minWidth: 0, maxWidth: "100%",
  }}>
    <View style={{ flexShrink: 0 }}>
      <ModalText theme={theme} size="caption" color={readableMuted(foregroundMuted, foreground, surface2)}>{label}</ModalText>
    </View>
    <View style={{ flexShrink: 1, minWidth: 0 }}>{children}</View>
  </View>;
}

function Select<Value extends string>({ theme, fieldKey, label, value, options, onChange, disabled, open, setOpen, narrow }: {
  theme: Theme; fieldKey: string; label: string; value: Value; options: readonly { value: Value; label: string }[];
  onChange(value: Value): void; disabled?: boolean; open?: string; setOpen(value: string | undefined): void; narrow: boolean;
}) {
  return <View style={{ ...(narrow ? {} : { flex: 1 }), minWidth: 0, gap: 8 }}>
    <ModalText theme={theme} strong size="caption">{label}</ModalText>
    <AgentSelect theme={theme} field={{ key: fieldKey, label, value, choices: options, disabled, change: onChange }}
      expanded={open === fieldKey} onToggle={() => setOpen(open === fieldKey ? undefined : fieldKey)}
      onClose={() => setOpen(undefined)} />
  </View>;
}

export function EventTaskEditor(props: Props & {
  task?: EventTask; defaults?: BotAgentConfig | null; onClose(): void; onConnect(taskId: string): void;
}) {
  const { theme, data, id, hostId, task, defaults, onClose, onConnect } = props;
  const { t, pending, error, setError } = data;
  const trigger = task?.trigger;
  const [source, setSource] = useState<Trigger["source"]>(trigger?.source ?? "webhook");
  const [event, setEvent] = useState<Trigger["event"]>(trigger?.event ?? "request");
  const [repository, setRepository] = useState(trigger?.source === "github" ? trigger.repository : "");
  const [prompt, setPrompt] = useState(task?.prompt ?? "");
  const [choice, setChoice] = useState<Partial<EventTaskConfig["agent"]>>(task?.agent ?? defaults ?? {});
  const [deleting, setDeleting] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [width, setWidth] = useState(0);
  const [open, setOpen] = useState<string>();
  const repositoryHint = useId();
  const viewport = useWindowDimensions();
  const narrow = width ? width < 396 : viewport.width < 440;
  const layout = { theme, open, setOpen, narrow };
  const providers = useAgentProviders(data, true, hostId, id);
  const provider = choice.provider ?? providers.data?.[0] ?? "";
  const providerOptions = (providers.data ?? []).map((value) => ({ value, label: providerLabel(value) }));
  if (provider && !providerOptions.some(({ value }) => provider === value)) providerOptions.unshift({ value: provider, label: providerLabel(provider) });
  const options = useAgentOptions(data, true, provider ? { provider } : undefined, hostId, id);
  const models = options.data?.models ?? [];
  const modes = options.data?.modes ?? [];
  const model = choice.model ?? "";
  const modeId = choice.modeId ?? "";
  const modelOptions = agentChoices(models);
  const modeOptions = agentChoices(modes);
  if (!models.some(({ id }) => id === model)) modelOptions.unshift({ value: model, label: model || t("eventSelectModel") });
  if (!modes.some(({ id }) => id === modeId)) modeOptions.unshift({ value: modeId, label: modeId || t("selectSchedulePermissions") });
  const thinking = model ? modelThinking(models, model) : [];
  const validTrigger = eventTrigger.safeParse({ source, event, repository });
  const configured = providers.data?.includes(provider) && models.some(({ id }) => id === model) && modes.some(({ id }) => id === modeId);
  const saved = task && { id: task.id, revision: task.revision };

  async function apply(change: EventTaskMutation) {
    const result = await data.change({ op: "tasks", id, hostId, change });
    if (!result) return;
    if (change.action === "create_event_task" && result.savedEventTask?.trigger.source !== "paseo" && result.savedEventTask) {
      onConnect(result.savedEventTask.id);
    } else onClose();
  }

  function save() {
    setAttempted(true);
    setError("");
    const parsed = eventTaskConfig.safeParse({ trigger: validTrigger.data, prompt,
      agent: { provider, model, modeId, thinkingOptionId: choice.thinkingOptionId || undefined } });
    if (!configured || !parsed.success) return;
    void apply(saved ? { action: "update_event_task", ...saved, task: parsed.data } : { action: "create_event_task", task: parsed.data });
  }

  if (deleting && saved) return <ConfirmDelete {...{ theme, data }} title={t("eventRemove")} description={t("eventRemoveHint")}
    onCancel={() => setDeleting(false)} onDelete={() => void apply({ action: "remove_event_task", ...saved })} />;
  return <View style={{ gap: 16 }} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
    <ModalText theme={theme} strong>{t(task ? "eventEdit" : "eventAdd")}</ModalText>
    <EventFieldGroup theme={theme} narrow={narrow} testID="bot-event-trigger-group" title={t("eventTriggerGroup")}>
      <EventFieldRow narrow={narrow}>
        <Select {...layout} fieldKey="source" label={t("eventSource")} value={source} disabled={pending}
          options={(Object.keys(eventSourceLabel) as Trigger["source"][]).map((value) => ({ value, label: t(eventSourceLabel[value]) }))}
          onChange={(value) => { setError(""); setSource(value); setEvent(sourceEvents[value][0]); }} />
        <Select<Trigger["event"]> {...layout} fieldKey="event" label={t("eventType")} value={event} disabled={pending || source !== "github"}
          options={sourceEvents[source].map((value) => ({ value, label: t(eventLabel[value]) }))} onChange={setEvent} />
      </EventFieldRow>
      {source === "github" && <View style={{ gap: 8 }}>
        <Field theme={theme} label={t("eventRepository")} value={repository} onChangeText={setRepository}
          placeholder={t("eventRepositoryPlaceholder")} describedBy={repositoryHint}
          error={attempted && !validTrigger.success ? t("eventRepositoryInvalid") : undefined}
          editable={!pending} maxLength={200} code />
        <View nativeID={repositoryHint}><Muted theme={theme}>{t("eventRepositoryHint")}</Muted></View>
      </View>}
      {source === "paseo" && <Muted theme={theme}>{t("eventPaseoScope")}</Muted>}
    </EventFieldGroup>
    <EventFieldGroup theme={theme} narrow={narrow} testID="bot-event-execution-group" title={t("eventExecutionGroup")}>
      <EventFieldRow narrow={narrow}>
        <Select {...layout} fieldKey="provider" label={t("botProvider")} value={provider} options={providerOptions} disabled={pending || !providers.data?.length}
          onChange={(provider) => { setError(""); setChoice({ provider }); }} />
        <Select {...layout} fieldKey="model" label={t("scheduleModel")} value={model} options={modelOptions} disabled={pending || !models.length}
          onChange={(model) => setChoice((previous) => ({ ...previous, model, thinkingOptionId: undefined }))} />
      </EventFieldRow>
      <EventFieldRow narrow={narrow}>
        <Select {...layout} fieldKey="permission" label={t("schedulePermissions")} value={modeId} options={modeOptions} disabled={pending || !modes.length}
          onChange={(modeId) => setChoice((previous) => ({ ...previous, modeId }))} />
        {thinking.length > 0 ? <Select {...layout} fieldKey="thinking" label={t("scheduleThinking")} value={choice.thinkingOptionId ?? ""} disabled={pending}
          options={[{ value: "", label: t("agentDefault") }, ...agentChoices(thinking)]}
          onChange={(thinkingOptionId) => setChoice((previous) => ({ ...previous, thinkingOptionId }))} />
          : !narrow && <View style={{ flex: 1 }} />}
      </EventFieldRow>
      {providers.isLoading || options.isLoading ? <ModalLoading theme={theme} label={t("loading")} />
        : (providers.isError || options.isError) && <View style={{ ...wrapRow, gap: 8 }}>
          <Muted theme={theme}>{t("scheduleAgentUnavailable")}</Muted>
          <Button theme={theme} label={t("retry")} onPress={() => { void providers.refetch(); if (provider) void options.refetch(); }} />
        </View>}
      <Field theme={theme} label={t("eventPrompt")} value={prompt} onChangeText={setPrompt} placeholder={t("eventPromptPlaceholder")}
        error={attempted && !prompt.trim() ? t("taskPromptRequired") : undefined} multiline maxLength={32_000} editable={!pending} />
    </EventFieldGroup>
    <Muted theme={theme}>{t("eventAutoRunHint")}</Muted>
    {(error || (attempted && !configured)) && <Message theme={theme} text={error || t("eventConfigUnavailable")} />}
    <ActionBar leading={saved && <Button theme={theme} label={t("eventDelete")} icon="Trash2" iconOnly danger disabled={pending}
      onPress={() => setDeleting(true)} />}>
      {saved && <Button theme={theme} outline label={t(task.enabled ? "pause" : "resume")} disabled={pending}
        onPress={() => void apply({ action: task.enabled ? "pause_event_task" : "resume_event_task", ...saved })} />}
      <Button theme={theme} outline label={t("cancel")} disabled={pending} onPress={onClose} />
      <Button theme={theme} primary label={t("save")} busy={pending} onPress={save} />
    </ActionBar>
  </View>;
}

export function EventConnectionSettings(props: Props & { taskId: string; onClose(): void; dialogSource?: "webhook" | "github" }) {
  const { data, theme, id, hostId, taskId, onClose, dialogSource } = props;
  const { t } = data;
  const { inset, target } = useUiMetrics();
  const tasks = useEventTasks({ data, id, hostId });
  const task = tasks.data?.find(({ id }) => id === taskId);
  const connection = useQuery({
    queryKey: ["event-connection", hostId, id, taskId, task?.trigger.source],
    enabled: Boolean(task && task.trigger.source !== "paseo"), retry: false, gcTime: 0, refetchOnWindowFocus: false,
    queryFn: async () => (await data.call({ op: "tasks", id, hostId, change: { action: "event_connection", id: taskId } })).eventConnection,
  });
  const [feedback, setFeedback] = useState<"eventCopied" | "eventCopyFailed">();
  const [help, setHelp] = useState<"hover" | "pinned">();
  const [helpFocused, setHelpFocused] = useState(false);
  const helpId = useId();
  const helpButton = useRef<View>(null);
  const stopHelpKey = useRef<() => void>(undefined);
  const bindHelpButton = useCallback((node: View | null) => {
    stopHelpKey.current?.();
    stopHelpKey.current = undefined;
    helpButton.current = node;
    if (!node || Platform.OS !== "web") return;
    type Key = { key: string; repeat: boolean; preventDefault(): void; stopImmediatePropagation(): void };
    const button = node as unknown as {
      addEventListener(type: string, listener: (event: Key) => void, capture: boolean): void;
      removeEventListener(type: string, listener: (event: Key) => void, capture: boolean): void;
    };
    function space(event: Key) {
      if (event.key !== " ") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) setHelp((open) => open ? undefined : "pinned");
    }
    button.addEventListener("keyup", space, true);
    stopHelpKey.current = () => button.removeEventListener("keyup", space, true);
  }, []);

  const helpPanel = useRef<View>(null);
  const dialogDismiss = useRef<(() => void) | null>(null);
  const settingsDismiss = useContext(ModalDismiss);
  const helpDismiss = dialogSource ? dialogDismiss : settingsDismiss;
  useLayoutEffect(() => {
    if (!help || !helpDismiss) return;
    function dismiss() {
      helpDismiss!.current = null;
      setHelp(undefined);
    }
    helpDismiss.current = dismiss;
    type Pointer = { target?: unknown };
    type Browser = {
      addEventListener(type: string, listener: (event: Pointer) => void, capture: boolean): void;
      removeEventListener(type: string, listener: (event: Pointer) => void, capture: boolean): void;
    };
    const button = helpButton.current as unknown as { ownerDocument?: { defaultView?: Browser } } | null;
    const browser = Platform.OS === "web" ? button?.ownerDocument?.defaultView : undefined;
    function outside(event: Pointer) {
      const contains = (node: unknown) => (node as { contains(target: unknown): boolean } | null)?.contains(event.target);
      if (!contains(helpButton.current) && !contains(helpPanel.current)) dismiss();
    }
    browser?.addEventListener("pointerdown", outside, true);
    return () => {
      if (helpDismiss.current === dismiss) helpDismiss.current = null;
      browser?.removeEventListener("pointerdown", outside, true);
    };
  }, [help, helpDismiss]);
  async function copy(value: string) {
    setFeedback(undefined);
    try { await copyText(value); setFeedback("eventCopied"); } catch { setFeedback("eventCopyFailed"); }
  }
  const github = task?.trigger.source === "github" ? task.trigger : undefined;
  const fields = connection.data;
  const loading = (!task && tasks.isFetching) || connection.isLoading;
  const pr = github?.event === "pull_request";
  const title = t((task?.trigger.source ?? dialogSource) === "github" ? "eventConnectGitHub" : "eventConnectWebhook");
  const helpControl = task && fields && <Pressable ref={bindHelpButton} accessibilityRole="button"
    accessibilityLabel={t("eventConnectionHelp")} accessibilityState={{ expanded: Boolean(help) }}
    aria-controls={help ? helpId : undefined}
    onHoverIn={() => setHelp((open) => open ?? "hover")}
    onHoverOut={() => setHelp((open) => open === "hover" ? undefined : open)}
    onFocus={() => setHelpFocused(true)}
    onBlur={() => { setHelpFocused(false); setHelp((open) => open === "pinned" ? undefined : open); }}
    onPress={() => setHelp((open) => open ? undefined : "pinned")}
    style={({ pressed }) => ({
      width: target, height: target, alignItems: "center", justifyContent: "center", borderRadius: 8,
      backgroundColor: pressed || help ? theme.colors.surface2 : "transparent",
      borderWidth: 1, borderColor: helpFocused ? theme.colors.accent : "transparent",
    })}>
    <Icon name="Info" size={16} color={theme.colors.foregroundMuted} />
  </Pressable>;
  const content = <View style={{ gap: 12, position: "relative" }}>
    <View style={{ ...wrapRow, justifyContent: dialogSource ? "flex-end" : "space-between", gap: 8 }}>
      {!dialogSource && <View style={{ ...wrapRow, gap: 4 }}>
        <ModalText theme={theme} strong>{title}</ModalText>
        {helpControl}
      </View>}
      {task && <Muted theme={theme}>{t(status(task))}</Muted>}
    </View>
    {loading && <ModalLoading theme={theme} label={t("loading")} />}
    {!loading && (!task || connection.isError) && <ModalState theme={theme} icon="CircleAlert" error
      text={tasks.isError || connection.isError ? data.label(tasks.error ?? connection.error) : t("stale")}>
      {(tasks.isError || connection.isError) && <Button theme={theme} label={t("retry")}
        onPress={() => void (tasks.isError ? tasks.refetch() : connection.refetch())} />}
    </ModalState>}
    {task && fields && <>
      {help && <View ref={helpPanel} nativeID={helpId} testID="bot-event-connect-instructions"
        style={{
          position: "absolute", start: 0, top: dialogSource ? 24 : target + 4, width: "100%", maxWidth: 360, zIndex: 2,
          gap: 8, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 8, backgroundColor: theme.colors.surface0, padding: 12,
        }}>
        <ModalText theme={theme} size="caption">{t(github ? (pr ? "eventGitHubPrSteps" : "eventGitHubIssueSteps") : "eventWebhookSteps")}</ModalText>
        <ModalText theme={theme} size="caption">{github
          ? t(pr ? "eventGitHubPrTest" : "eventGitHubIssueTest", { repo: github.repository })
          : t("eventWebhookFirstTest")}</ModalText>
        {fields.url.startsWith("http:") && <ModalText theme={theme} size="caption">{t("eventLocalProxy", { origin: fields.localOrigin })}</ModalText>}
      </View>}
      <View testID="bot-event-connect-fields" style={{
        flexDirection: "row", flexWrap: "wrap", columnGap: 16, rowGap: 8, paddingVertical: 8, paddingHorizontal: 12,
        borderRadius: 8, backgroundColor: theme.colors.surface2,
      }}>
        <EventReadField theme={theme} label={t("eventConnectionType")}>
          <ModalText theme={theme} strong>{t(eventLabel[task.trigger.event])}</ModalText>
        </EventReadField>
        {github && <EventReadField theme={theme} label={t("eventRepository")}>
          <ModalText theme={theme} strong>{github.repository}</ModalText>
        </EventReadField>}
      </View>
      {([
        [github ? "eventPayloadUrl" : "eventUrl", fields.url, fields.url],
        [github ? "eventSecret" : "eventAuthorization", github ? fields.secret : "Bearer " + fields.secret,
          github ? "••••••••••••••••" : "Bearer ••••••••••••••••"],
      ] as const).map(([key, value, display]) => <View key={key} style={{ gap: 8 }}>
        <ModalText theme={theme} strong size="caption">{t(key)}</ModalText>
        <View style={{ ...wrapRow, gap: 8 }}>
          <View style={{ flex: 1, minWidth: 0 }}><ModalText theme={theme} numberOfLines={2}>{display}</ModalText></View>
          <Button theme={theme} outline label={t("eventCopy")} accessibleLabel={t("eventCopyField", { field: t(key) })}
            onPress={() => void copy(value)} />
        </View>
      </View>)}
      {!github && <View style={{ alignItems: "flex-start" }}>
        <Button theme={theme} outline label={t("eventWebhookTestCopy")} onPress={() => void copy(
          `curl -X POST '${fields.localOrigin}/bot-events/webhook/${taskId}' -H 'Authorization: Bearer ${fields.secret}' -H "Idempotency-Key: $(uuidgen)"`
        )} />
      </View>}
      {feedback && <View accessibilityLiveRegion="polite">
        {feedback === "eventCopyFailed" ? <Message theme={theme} text={t(feedback)} /> : <Muted theme={theme}>{t(feedback)}</Muted>}
      </View>}
    </>}
    <ActionBar><Button theme={theme} primary label={t(dialogSource ? "cancel" : "eventBack")} onPress={onClose} /></ActionBar>
  </View>;

  if (!dialogSource) return content;
  return <Modal open title={title} icon={helpControl} onOpenChange={(visible) => {
    if (visible) return;
    if (dialogDismiss.current) dialogDismiss.current();
    else onClose();
  }}>
    <Modal.Content contentContainerStyle={{ paddingHorizontal: inset, paddingVertical: 20 }}>{content}</Modal.Content>
  </Modal>;
}

export function EventConnectionButton({ source, taskId, id, hostId, theme }: Omit<Props, "data"> & {
  source: "webhook" | "github"; taskId: string;
}) {
  const [open, setOpen] = useState(false);
  const data = useAssistantData();
  const label = data.t(source === "github" ? "eventConnectGitHub" : "eventConnectWebhook");
  return <>
    <Button theme={theme} outline label={label} icon="ArrowUpRight" onPress={() => setOpen(true)} />
    {open && <EventConnectionSettings {...{ theme, data, id, hostId, taskId }} dialogSource={source} onClose={() => setOpen(false)} />}
  </>;
}
