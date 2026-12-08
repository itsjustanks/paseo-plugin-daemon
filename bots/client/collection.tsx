import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { Icon, SettingsCard, SettingsSelect, SettingsSwitch } from "@getpaseo/plugin/client/ui";
import { Linking, Platform, Pressable, View, type TextInput } from "react-native";
import { MEMORY_CATEGORIES, scheduleAgentDefaults, skillId, type BotAgentConfig, type Memory, type MemoryCategory, type Skill, type Task } from "../shared/bots";
import { assistantErrorKey, type AssistantData, type AssistantResult } from "./data";
import { categoryMessageKey, countMemoryFilters, filterMemories, isMemoryExpired, MEMORY_FILTER_ORDER, parseTagInput, type MemoryFilter } from "./memory-filter";
import type { EventTask } from "../shared/event-tasks";
import { EventConnectionSettings, EventTaskEditor, EventTaskList } from "./event-tasks";
import { HubReviewDetails } from "./review-panel";
import { useScheduleAgent } from "./schedule-agent";
import { parseTiming, repeatOptions, toCron, type Repeat, type ScheduleTiming } from "./schedule-timing";
import { ActionBar, Button, ConfirmDelete, Field, Input, ModalLoading, ModalState, ModalText, Muted, Status, row, wrapRow, useUiMetrics, type Theme } from "./ui";
import { focusFirstControl } from "./web";

type Props = { theme: Theme; id: string; data: AssistantData };
type Tab = "memory" | "skills" | "tasks";
type Entry = Memory | Skill | Task;

const monthDates = Array.from({ length: 31 }, (_, index) => String(index + 1));

function weekdayNames(locale: string) {
  const formatter = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  return Array.from({ length: 7 }, (_, day) => formatter.format(Date.UTC(2024, 0, 7 + day)));
}

function displayDate(value: string, locale: string, timeZone?: string) {
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone }).format(new Date(value));
  } catch {
    return value;
  }
}

const taskKinds = ["schedule", "event"] as const;
type TaskKind = (typeof taskKinds)[number];

function TaskSegments({ theme, t, kind, onChange, children }: {
  theme: Theme; t: AssistantData["t"]; kind: TaskKind; onChange(kind: TaskKind): void; children: ReactNode;
}) {
  const id = useId();
  const list = useRef<View>(null);
  const { target } = useUiMetrics();
  const tabId = (value: TaskKind) => id + "-" + value;
  useEffect(() => {
    if (Platform.OS !== "web" || !list.current) return;
    type KeyEvent = { key: string; preventDefault(): void };
    const node = list.current as unknown as {
      addEventListener(type: string, listener: (event: KeyEvent) => void): void;
      removeEventListener(type: string, listener: (event: KeyEvent) => void): void;
      querySelector(selector: string): { focus(): void } | null;
    };
    function navigate(event: KeyEvent) {
      const next = event.key === "Home" ? "schedule" : event.key === "End" ? "event"
        : event.key === "ArrowLeft" || event.key === "ArrowRight" ? (kind === "schedule" ? "event" : "schedule") : undefined;
      if (!next) return;
      event.preventDefault();
      onChange(next);
      node.querySelector('[id="' + id + '-' + next + '"]')?.focus();
    }
    node.addEventListener("keydown", navigate);
    return () => node.removeEventListener("keydown", navigate);
  }, [id, kind, onChange]);

  return <View style={{ gap: 12 }}>
    <View ref={list} accessibilityRole="tablist" accessibilityLabel={t("taskKind")} style={{ ...wrapRow, gap: 4 }}>
      {taskKinds.map((value) => {
        const selected = value === kind;
        return <Pressable key={value} nativeID={tabId(value)} accessibilityRole="tab"
          accessibilityState={{ selected }} aria-selected={selected} aria-controls={selected ? id + "-panel" : undefined}
          tabIndex={selected ? 0 : -1}
          onPress={() => onChange(value)} style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => ({
            minHeight: Math.max(target, 34), paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8,
            justifyContent: "center", backgroundColor: selected || hovered || pressed ? theme.colors.surface2 : "transparent",
          })}>
          <ModalText theme={theme} muted={!selected} strong={selected}>{t(value === "schedule" ? "scheduledTasks" : "eventTasks")}</ModalText>
        </Pressable>;
      })}
    </View>
    <View nativeID={id + "-panel"} role="tabpanel" aria-labelledby={tabId(kind)}>{children}</View>
  </View>;
}

export function Collection({ theme, id, data, locale, tab, details, hostId }: Props & {
  tab: Tab; locale: string; details: UseQueryResult<AssistantResult>; hostId?: string;
}) {
  const [editing, setEditing] = useState<Entry | "new" | "import" | "reset-cache" | null>(null);
  const [taskKind, setTaskKind] = useState<TaskKind>("schedule");
  const [eventView, setEventView] = useState<{ edit: EventTask | undefined } | { connect: string }>();
  const [note, setNote] = useState("");
  const [memFilter, setMemFilter] = useState<MemoryFilter>("all");
  const [memQuery, setMemQuery] = useState("");
  const { t, label } = data;
  const scoped: AssistantData = hostId ? {
    ...data,
    call: (input) => data.call({ ...input, hostId } as Parameters<AssistantData["call"]>[0]),
    change: (input) => data.change({ ...input, hostId } as Parameters<AssistantData["change"]>[0]),
  } : data;
  const { fontFamily, fontSize, target } = useUiMetrics();
  const days = useMemo(() => tab === "tasks" ? weekdayNames(locale) : [], [locale, tab]);
  const collection = useQuery({
    queryKey: ["assistants", id, tab, hostId],
    queryFn: tab === "memory" ? undefined : () => scoped.call({ op: tab, id, change: { action: "list" } }),
    enabled: tab !== "memory",
    refetchInterval: tab === "tasks" && taskKind === "schedule" ? 8_000 : false, retry: false,
  });
  const query = tab === "memory" ? details : collection;
  const finish = () => { setEditing(null); data.setError(""); };
  const rawEntries = (query.data?.memories ?? query.data?.skills ?? query.data?.tasks ?? []) as Entry[];
  const memoryList = tab === "memory" ? (rawEntries as Memory[]) : [];
  const memoryCounts = useMemo(() => tab === "memory" ? countMemoryFilters(memoryList) : null, [tab, memoryList]);
  const entries = useMemo(() => tab === "memory" ? filterMemories(memoryList, memFilter, memQuery) : rawEntries, [tab, memoryList, memFilter, memQuery, rawEntries]);
  function edit(value: Entry | "new" | "import" | "reset-cache") {
    data.setError("");
    setNote("");
    setEditing(value);
  }
  function closeEvent() { setEventView(undefined); data.setError(""); }
  function connectEvent(taskId: string) { setEventView({ connect: taskId }); }
  if (eventView && "connect" in eventView) return <EventConnectionSettings {...{ theme, id, hostId }} data={scoped}
    taskId={eventView.connect} onClose={closeEvent} />;
  if (eventView && "edit" in eventView) return <EventTaskEditor {...{ theme, id, hostId }} data={scoped}
    task={eventView.edit} defaults={details.data?.bot?.agentConfig} onClose={closeEvent} onConnect={connectEvent} />;
  if (editing === "import") return <ImportSkills {...{ theme, id, data: scoped }} onClose={finish} />;
  if (editing === "reset-cache") return <ResetMemoryCache {...{ theme, id, data: scoped }} onCancel={finish} onDone={() => { finish(); setNote(t("memResetCacheDone")); }} />;
  if (editing) {
    if (tab === "memory") return <MemoryEditor {...{ theme, id, data: scoped, locale }} item={editing === "new" ? undefined : editing as Memory} onClose={finish} />;
    if (tab === "skills") return <SkillEditor {...{ theme, id, data: scoped }} item={editing === "new" ? undefined : editing as Skill} onClose={finish} />;
    return <TaskEditor {...{ theme, id, data: scoped, days, hostId }} defaults={editing === "new" ? details.data?.bot?.agentConfig : undefined} item={editing === "new" ? undefined : editing as Task}
      onClose={finish} onRun={() => { finish(); setNote(t("sent")); }} />;
  }

  function filterLabel(filter: MemoryFilter) {
    switch (filter) {
      case "all": return t("memCatAll");
      case "pinned": return t("memCatPinned");
      case "archived": return t("memCatArchived");
      default: return t(categoryMessageKey(filter));
    }
  }

  function describe(item: Entry) {
    if ("l0" in item) {
      const cat = t(categoryMessageKey(item.category));
      const src = t(item.source === "bot" ? "memoryBot" : "memoryUser");
      const expired = !item.archived && isMemoryExpired(item);
      return {
        title: item.l0 || item.l2,
        body: item.l1 && item.l1 !== item.l0 ? item.l1 : "",
        pinned: item.pinned,
        meta: [cat, expired ? t("memExpiredBadge") : "", `★${item.importance}`, src, displayDate(item.updatedAt, locale), item.uri].filter(Boolean).join(" · "),
      };
    }
    if ("enabled" in item) return { title: item.id, body: item.description, pinned: false, meta: [
      item.source === "bot" ? t("botSource") : item.source === "user" ? t("userSource")
        : item.source === "local" ? t("localSource") : item.source, item.enabled ? t("enabled") : t("disabled")].filter(Boolean).join(" · ") };
    const timing = parseTiming(item.cron);
    const cadence = timing.repeat === "customCron" ? timing.expression : [
      t(timing.repeat),
      timing.repeat === "repeatWeekly" ? timing.days.map((day) => days[day]).join(", ")
        : timing.repeat === "repeatMonthly" ? timing.days.join(", ") : "",
      timing.time,
    ].filter(Boolean).join(" · ");
    const status = item.status === "active" || item.status === "paused" || item.status === "completed"
      ? t(item.status === "completed" ? "finished" : item.status) : item.status;
    return { title: item.name || item.prompt, body: cadence, pinned: false, meta: [status, item.running && t("botRunning"),
      item.nextRunAt && t("scheduleNextRun", { time: displayDate(item.nextRunAt, locale, item.timezone) })].filter(Boolean).join(" · ") };
  }

  const actions = <>
    {tab === "memory" && memoryList.length > 0 && <Button theme={theme} outline icon="RotateCcw" label={t("memResetCache")} onPress={() => edit("reset-cache")} />}
    {tab === "skills" && <Button theme={theme} outline label={t("import")} onPress={() => edit("import")} />}
    <Button theme={theme} label={t(tab === "tasks" ? "scheduleCreate" : "create")} icon="Plus" primary onPress={() => edit("new")} />
  </>;
  function section(children: ReactNode) {
    return tab === "tasks" ? <TaskSegments {...{ theme, t }} kind={taskKind} onChange={setTaskKind}>{children}</TaskSegments> : children;
  }

  if (tab === "tasks" && taskKind === "event") return section(<View style={{ gap: 16 }}>
    <EventTaskList {...{ theme, id, hostId }} data={scoped}
      onEdit={(task) => { data.setError(""); setEventView({ edit: task }); }} onConnect={connectEvent} />
    {collection.data?.hubEventsSupported ? <HubEventTasks {...{ theme, id, hostId }} data={scoped} />
      : collection.isError && <View style={wrapRow}>
        <View style={{ flex: 1 }}><Status theme={theme} text={label(collection.error)} /></View>
        <Button theme={theme} label={t("retry")} onPress={() => void collection.refetch()} />
      </View>}
  </View>);

  if (query.isPending) return section(<ModalLoading theme={theme} label={t("loading")} />);
  if (query.isError && !query.data) return section(<ModalState theme={theme} text={label(query.error)} icon="CircleAlert" error>
    <Button theme={theme} label={t("retry")} onPress={() => void query.refetch()} />
  </ModalState>);

  const hasAny = tab === "memory" ? memoryList.length > 0 : entries.length > 0;
  const memoryBot = tab === "memory" ? details.data?.bot : undefined;

  return section(<View style={{ gap: 16 }}>
    {memoryBot && <SettingsCard>
      <SettingsSwitch label={t("memoryEnabled")} value={memoryBot.memoryEnabled}
        disabled={data.pending || details.isFetching} onValueChange={async (memoryEnabled) => {
          if (await scoped.change({ op: "update", id, profile: { memoryEnabled } })) await details.refetch();
        }} />
    </SettingsCard>}
    {query.isError ? <View style={wrapRow}>
      <View style={{ flex: 1 }}><Status theme={theme} text={label(query.error)} /></View>
      <Button theme={theme} label={t("retry")} onPress={() => void query.refetch()} />
    </View> : <Status theme={theme} text={data.error} />}
    {note && <Muted theme={theme}>{note}</Muted>}
    {hasAny ? <>
      <View style={{ ...wrapRow, justifyContent: "space-between", alignItems: "center" }}>
        {tab === "memory" && <View style={{ flex: 1, minWidth: 180 }}>
          <Input theme={theme} accessibilityLabel={t("memSearchPlaceholder")} value={memQuery} onChangeText={setMemQuery}
            placeholder={t("memSearchPlaceholder")} placeholderTextColor={theme.colors.foregroundMuted}
            style={{
              minHeight: Math.max(target, 34), paddingHorizontal: 12, paddingVertical: 6,
              fontFamily, fontSize,
            }} />
        </View>}
        <View style={{ ...wrapRow, justifyContent: "flex-end", marginLeft: "auto" }}>{actions}</View>
      </View>
      {tab === "memory" && memoryCounts && <View style={{ ...wrapRow, gap: 6 }}>
        {MEMORY_FILTER_ORDER.map((filter) => {
          const selected = memFilter === filter;
          const count = memoryCounts[filter];
          return <Pressable key={filter} accessibilityRole="button" accessibilityState={{ selected }}
            onPress={() => setMemFilter(filter)}
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
              paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1,
              borderColor: selected ? theme.colors.foregroundMuted : theme.colors.border,
              backgroundColor: selected ? theme.colors.surface2 : hovered || pressed ? theme.colors.surface1 : "transparent",
            })}>
            <ModalText theme={theme} size="caption" strong={selected} muted={!selected}>
              {`${filterLabel(filter)} (${count})`}
            </ModalText>
          </Pressable>;
        })}
      </View>}
      {entries.length ? <View>
        {entries.map((item, index) => {
          const { title, body, pinned, meta } = describe(item);
          return <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={t("edit") + " · " + title}
            onPress={() => edit(item)} style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
              ...row, gap: 16, paddingVertical: 12, paddingHorizontal: 8,
              borderTopWidth: index > 0 ? 1 : 0, borderTopColor: theme.colors.border,
              backgroundColor: hovered || pressed ? theme.colors.surface1 : "transparent",
            })}>
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <View style={{ ...row, gap: 6 }}>
                {pinned && <Icon name="Pin" size={13} color={theme.colors.accent} />}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <ModalText theme={theme} strong={!item || !("archived" in item && item.archived)}>{title}</ModalText>
                </View>
              </View>
              {body !== "" && <ModalText theme={theme} muted numberOfLines={2}>{body}</ModalText>}
              <Muted theme={theme}>{meta}</Muted>
            </View>
            <Icon name="Pencil" size={14} color={theme.colors.foregroundMuted} />
          </Pressable>;
        })}
      </View> : <ModalState theme={theme} text={t("memNoMatches")} icon="Search" />}
    </> : <ModalState theme={theme} text={t(tab === "memory" ? "emptyMemory" : tab === "skills" ? "emptySkills" : "emptyTasks")}
      icon={tab === "memory" ? "NotebookPen" : tab === "skills" ? "Layers" : "CalendarClock"}>
      {actions}
    </ModalState>}
  </View>);
}

function HubEventTasks({ theme, id, data, hostId }: Props & { hostId?: string }) {
  const { t } = data;
  const [cursor, setCursor] = useState<string>();
  const [targetToRecheck, setTargetToRecheck] = useState<string>();
  const bindings = useQuery({
    queryKey: ["assistants", id, "event-tasks", hostId],
    queryFn: () => data.call({ op: "tasks", id, change: { action: "list", kind: "event" } }),
    retry: false,
  });
  const query = useQuery({
    queryKey: ["assistants", id, "hub-triggers", hostId, cursor],
    queryFn: () => data.call({ op: "tasks", id, change: { action: "list_hub_triggers", cursor } }),
    retry: false,
  });
  const [review, setReview] = useState<AssistantResult["hubReview"]>();
  const [reviewError, setReviewError] = useState("");
  const [working, setWorking] = useState(false);

  async function changeBinding(action: { action: "review_hub_bind"; triggerRef: string } |
    { action: "review_hub_unbind"; bindingId: string } |
    { action: "resolve_hub_review"; id: string; decision: "confirm" | "discard" }) {
    if (working) return;
    setWorking(true);
    setReviewError("");
    try {
      const result = await data.call({ op: "tasks", id, change: action });
      setReview(result.hubReview);
      if (action.action === "resolve_hub_review" && !result.hubReview) await bindings.refetch();
    } catch (error) {
      setReviewError(data.label(error));
    } finally {
      setWorking(false);
    }
  }

  async function refreshTriggers() {
    void bindings.refetch();
    if (cursor && !targetToRecheck) {
      setCursor(undefined);
      return;
    }
    const refreshed = await query.refetch();
    if (refreshed.data?.hubTriggers?.some(({ triggerRef, status }) => triggerRef === targetToRecheck && status === "available")) {
      setTargetToRecheck(undefined);
      await changeBinding({ action: "review_hub_bind", triggerRef: targetToRecheck! });
    }
  }

  if (review) return <View style={{ gap: 12 }}>
    <ModalText theme={theme} strong>{review.trigger.name}</ModalText>
    <HubReviewDetails draft={review} {...{ theme, t }} showPrompt />
    <Status theme={theme} text={reviewError} />
    <ActionBar>
      <Button theme={theme} outline label={t("cancel")} disabled={working}
        onPress={() => void changeBinding({ action: "resolve_hub_review", id: review.id, decision: "discard" })} />
      <Button theme={theme} primary label={t(review.action === "bind" ? "hubBind" : "hubUnbind")} busy={working}
        onPress={() => void changeBinding({ action: "resolve_hub_review", id: review.id, decision: "confirm" })} />
    </ActionBar>
  </View>;
  const result = query.isError || query.isFetching ? undefined : query.data;
  return <View style={{ gap: 8, paddingTop: 12, borderTopWidth: 1, borderColor: theme.colors.border }}>
    <ModalText theme={theme} strong>{t("hubEventTasks")}</ModalText>
    <Status theme={theme} text={reviewError} />
    {bindings.data?.eventTasks?.map((binding) => <View key={binding.id} style={{ gap: 4 }}>
      <ModalText theme={theme} strong>{binding.trigger.name}</ModalText>
      <Muted theme={theme}>{t(binding.state === "ready" ? "hubReadiness" : binding.state === "changed" ? "hubNeedsReview" :
        binding.state === "unknown" ? "hubNotConnected" : "hubTriggerUnavailable")}</Muted>
      {binding.latest && <Muted theme={theme}>{t(binding.latest === "completed" ? "finished" :
        binding.latest === "permission" ? "scheduleRunPermission" : "scheduleRunFailed")}</Muted>}
      <View style={wrapRow}>
        <Button theme={theme} outline label={t("hubUnbind")} disabled={working}
          onPress={() => void changeBinding({ action: "review_hub_unbind", bindingId: binding.id })} />
      </View>
    </View>)}
    {query.isPending && <ModalLoading theme={theme} label={t("loading")} />}
    {(bindings.isError || query.isError || result?.hubAccessUnknown) && <Status theme={theme} text={t("hubNotConnected")} />}
    {result?.hubTriggers?.length === 0 && <Muted theme={theme}>{t("hubNoTriggers")}</Muted>}
    {result?.hubTriggers?.map((trigger) => <View key={trigger.triggerRef} style={{ gap: 4, paddingVertical: 8 }}>
      <ModalText theme={theme} strong>{trigger.name}</ModalText>
      <Muted theme={theme}>{trigger.event}</Muted>
      {trigger.status === "available" ? <View style={wrapRow}>
        <Button theme={theme} outline label={t("hubBind")} disabled={working}
          onPress={() => void changeBinding({ action: "review_hub_bind", triggerRef: trigger.triggerRef })} />
      </View> : <Muted theme={theme}>{t(assistantErrorKey(trigger.status))}</Muted>}
      {trigger.status === "TARGET_MISMATCH" && <>
        <ModalText theme={theme}>{t("hubExecutionHost")} · {trigger.target}</ModalText>
        {result.hubUrl && trigger.organizationSlug && <View style={wrapRow}>
          <Button theme={theme} outline icon="ExternalLink" label={t("hubOpenTrigger")}
            onPress={() => {
              const path = "/o/" + encodeURIComponent(trigger.organizationSlug!) + "/triggers/" + trigger.triggerRef;
              setTargetToRecheck(trigger.triggerRef);
              void Linking.openURL(new URL(path, result.hubUrl).toString()).catch(() => data.setError(t("failed")));
            }} />
        </View>}
      </>}
    </View>)}
    <View style={wrapRow}>
      {result?.hubUrl && <Button theme={theme} outline icon="ExternalLink" label={t("hubOpen")}
        onPress={() => void Linking.openURL(result.hubUrl!).catch(() => data.setError(t("failed")))} />}
      {result?.nextCursor && <Button theme={theme} label={t("hubLoadMore")}
        onPress={() => setCursor(result.nextCursor)} />}
      <Button theme={theme} quiet label={t("hubRefresh")} disabled={query.isFetching || bindings.isFetching}
        onPress={() => void refreshTriggers()} />
    </View>
  </View>;
}

function EditorActions({ theme, data, onClose, save, remove, children }: Pick<Props, "theme" | "data"> & {
  onClose(): void; save?: () => void; remove?: () => void; children?: React.ReactNode;
}) {
  const { t, pending, pendingInput, error } = data;
  const saving = pendingInput?.op === "memory" ||
    (pendingInput?.op === "skills" && (pendingInput.change.action === "create" || pendingInput.change.action === "edit")) ||
    (pendingInput?.op === "tasks" && pendingInput.change.action === "save");
  return <>
    <Status theme={theme} text={error} />
    <ActionBar leading={remove && <Button theme={theme} label={t("remove")}
      icon="Trash2" iconOnly danger disabled={pending} onPress={remove} />}>
      <Button theme={theme} outline label={t("cancel")} disabled={pending} onPress={onClose} />
      {children}
      {save && <Button theme={theme} primary label={t("save")} disabled={pending} busy={saving} onPress={save} />}
    </ActionBar>
  </>;
}

function ResetMemoryCache({ theme, id, data, onCancel, onDone }: Props & { onCancel(): void; onDone(): void }) {
  const { t, error, pending, change } = data;
  return <View style={{ gap: 16 }}>
    <ModalText theme={theme} strong>{t("memResetCacheTitle")}</ModalText>
    <ModalText theme={theme} muted>{t("memResetCacheHint")}</ModalText>
    <Status theme={theme} text={error} />
    <ActionBar>
      <Button theme={theme} outline label={t("cancel")} disabled={pending} onPress={onCancel} />
      <Button theme={theme} label={t("memResetCacheConfirm")} primary danger busy={pending}
        onPress={() => void change({ op: "memory", id, change: { action: "reset-cache" } }).then((res) => { if (res) onDone(); })} />
    </ActionBar>
  </View>;
}

function MemoryEditor({ theme, id, data, locale, item, onClose }: Props & { locale: string; item?: Memory; onClose(): void }) {
  const [category, setCategory] = useState<MemoryCategory>(item?.category ?? "preferences");
  const [l0, setL0] = useState(item?.l0 ?? "");
  const [l1, setL1] = useState(item?.l1 ?? "");
  const [l2, setL2] = useState(item?.l2 ?? "");
  const [tagsText, setTagsText] = useState(item?.tags.join(", ") ?? "");
  const [importance, setImportance] = useState<number>(item?.importance ?? 3);
  const [pinned, setPinned] = useState<boolean>(item?.pinned ?? false);
  const [expiresAt, setExpiresAt] = useState(item?.expiresAt ?? "");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { t, change, pending } = data;
  const { target } = useUiMetrics();

  async function save() {
    if (!l2.trim()) return data.setError(t("incomplete"));
    const trimmedExpires = expiresAt.trim();
    if (trimmedExpires && !Number.isFinite(Date.parse(trimmedExpires))) {
      return data.setError(t("invalidExpiresAt"));
    }
    const result = await change({
      op: "memory",
      id,
      change: {
        action: "save",
        id: item?.id,
        revision: item?.revision,
        category,
        l0: l0.trim() || undefined,
        l1: l1.trim() || undefined,
        l2,
        tags: parseTagInput(tagsText),
        importance,
        pinned,
        expiresAt: trimmedExpires,
      },
    });
    if (result) onClose();
  }

  async function remove(permanent: boolean) {
    if (!item) return;
    const result = await change({ op: "memory", id, change: { action: "forget", id: item.id, revision: item.revision, permanent } });
    if (result) onClose();
  }

  async function restore() {
    if (!item) return;
    const result = await change({ op: "memory", id, change: { action: "restore", id: item.id, revision: item.revision } });
    if (result) onClose();
  }

  const inactive = Boolean(item && (item.archived || isMemoryExpired(item)));

  if (deleting) {
    return <ConfirmDelete {...{ theme, data }}
      title={inactive ? t("memDeletePermanent") + "?" : t("memArchive") + "?"}
      onCancel={() => setDeleting(false)}
      onDelete={() => void remove(inactive)} />;
  }

  return <View style={{ gap: 16 }}>
    <View style={{ gap: 8 }}>
      <ModalText theme={theme} strong size="caption">{t("memCategory")}</ModalText>
      <View style={{ ...wrapRow, gap: 6 }}>
        {MEMORY_CATEGORIES.map((value) => {
          const selected = category === value;
          return <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected }}
            onPress={() => setCategory(value)}
            style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
              paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1,
              borderColor: selected ? theme.colors.foregroundMuted : theme.colors.border,
              backgroundColor: selected ? theme.colors.surface2 : hovered || pressed ? theme.colors.surface1 : "transparent",
            })}>
            <ModalText theme={theme} size="caption" strong={selected} muted={!selected}>
              {t(categoryMessageKey(value))}
            </ModalText>
          </Pressable>;
        })}
      </View>
    </View>
    <Field {...{ theme }} label={t("memL0")} placeholder={t("memL0Placeholder")} value={l0} onChangeText={setL0} maxLength={200} />
    <Field {...{ theme }} label={t("memL2")} placeholder={t("memoryPlaceholder")} value={l2} onChangeText={setL2} multiline maxLength={32_000} />

    <View style={{ borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, overflow: "hidden" }}>
      <Pressable accessibilityRole="button" onPress={() => setShowAdvanced((v) => !v)}
        style={{ ...row, justifyContent: "space-between", paddingHorizontal: 12, paddingVertical: 10, backgroundColor: theme.colors.surface1 }}>
        <ModalText theme={theme} size="caption" strong>{t("memAdvanced")}</ModalText>
        <Icon name={showAdvanced ? "ChevronUp" : "ChevronDown"} size={14} color={theme.colors.foregroundMuted} />
      </Pressable>
      {showAdvanced && <View style={{ padding: 12, gap: 14, borderTopWidth: 1, borderTopColor: theme.colors.border }}>
        <Field {...{ theme }} label={t("memL1")} placeholder={t("memL1Placeholder")} value={l1} onChangeText={setL1} multiline maxLength={1200} />
        <Field {...{ theme }} label={t("memTags")} placeholder={t("memTagsPlaceholder")} value={tagsText} onChangeText={setTagsText} maxLength={200} />
        <View style={{ gap: 8 }}>
          <ModalText theme={theme} strong size="caption">{t("memImportance")}</ModalText>
          <View style={{ ...row, gap: 6 }}>
            {[1, 2, 3, 4, 5].map((value) => {
              const selected = importance === value;
              return <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected }}
                onPress={() => setImportance(value)}
                style={{
                  minWidth: target, minHeight: target, borderRadius: 8, borderWidth: 1,
                  alignItems: "center", justifyContent: "center",
                  borderColor: selected ? theme.colors.accent : theme.colors.border,
                  backgroundColor: selected ? theme.colors.surface2 : "transparent",
                }}>
                <ModalText theme={theme} strong={selected}>{String(value)}</ModalText>
              </Pressable>;
            })}
          </View>
        </View>
        <SettingsCard>
          <SettingsSwitch label={t("memPinned")} value={pinned} disabled={pending} onValueChange={setPinned} />
        </SettingsCard>
        <Field {...{ theme }} label={t("memExpiresAt")} placeholder={t("memExpiresPlaceholder")} value={expiresAt} onChangeText={setExpiresAt} code maxLength={64} />
      </View>}
    </View>

    {item && item.history.length > 0 && <View style={{ borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, overflow: "hidden" }}>
      <Pressable accessibilityRole="button" onPress={() => setShowHistory((v) => !v)}
        style={{ ...row, justifyContent: "space-between", paddingHorizontal: 12, paddingVertical: 10, backgroundColor: theme.colors.surface1 }}>
        <ModalText theme={theme} size="caption" strong>{t("memHistory", { count: item.history.length })}</ModalText>
        <Icon name={showHistory ? "ChevronUp" : "ChevronDown"} size={14} color={theme.colors.foregroundMuted} />
      </Pressable>
      {showHistory && <View style={{ padding: 12, gap: 8, borderTopWidth: 1, borderTopColor: theme.colors.border }}>
        {[...item.history].reverse().map((entry) => (
          <View key={entry.revision + entry.at} style={{ gap: 2 }}>
            <ModalText theme={theme} size="caption">{`v${entry.revision} · ${entry.action} (${entry.by})${entry.reason ? ` — ${entry.reason}` : ""}`}</ModalText>
            <Muted theme={theme}>{displayDate(entry.at, locale)}</Muted>
          </View>
        ))}
      </View>}
    </View>}

    <EditorActions {...{ theme, data, onClose }} save={() => void save()}
      remove={item ? () => setDeleting(true) : undefined}>
      {item?.archived && <Button theme={theme} outline label={t("memRestore")} disabled={pending} onPress={() => void restore()} />}
    </EditorActions>
  </View>;
}

function SkillEditor({ theme, id, data, item, onClose }: Props & { item?: Skill; onClose(): void }) {
  const [name, setName] = useState(item?.id ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [body, setBody] = useState(item?.body ?? "");
  const [deleting, setDeleting] = useState(false);
  const { t, change, pending } = data;
  const [enabled, setEnabled] = useState(item?.enabled ?? true);
  async function commit(remove = false) {
    if (remove && !item) return;
    if (!remove && !skillId.safeParse(name).success) return data.setError(t("invalidSkill"));
    if (!remove && (!description.trim() || !body.trim())) return data.setError(t("incomplete"));
    if (await change({ op: "skills", id, change: remove && item ? { action: "delete", id: item.id }
      : { action: item ? "edit" : "create", id: name, description, body } })) onClose();
  }
  if (deleting) return <ConfirmDelete {...{ theme, data }} onCancel={() => setDeleting(false)} onDelete={() => void commit(true)} />;
  return <View style={{ gap: 16 }}>
    {item ? <ModalText {...{ theme }} size="title" strong>{item.id}</ModalText>
      : <Field {...{ theme }} label={t("skillName")} placeholder={t("skillNamePlaceholder")} value={name} onChangeText={setName} code maxLength={64} />}
    <Field {...{ theme }} label={t("skillDescription")} placeholder={t("skillDescriptionPlaceholder")} value={description} onChangeText={setDescription} maxLength={1024} />
    <Field {...{ theme }} label={t("skillBody")} placeholder={t("skillBodyPlaceholder")} value={body} onChangeText={setBody} multiline maxLength={32_000} />
    {item && <SettingsCard><SettingsSwitch label={t("enabled")} value={enabled} disabled={pending}
      onValueChange={(value) => void change({ op: "skills", id, change: { action: "toggle", id: item.id, enabled: value } })
        .then((result) => { if (result) setEnabled(value); })} /></SettingsCard>}
    {item?.canRestore && <View style={wrapRow}><Button {...{ theme }} outline label={t("restore")} disabled={pending}
      onPress={() => void change({ op: "skills", id, change: { action: "restore", id: item.id } }).then((result) => { if (result) onClose(); })} /></View>}
    <EditorActions {...{ theme, data, onClose }} save={() => void commit()}
      remove={item ? () => setDeleting(true) : undefined} />
  </View>;
}

function ImportSkills({ theme, id, data, onClose }: Props & { onClose(): void }) {
  const [source, setSource] = useState("");
  const [preview, setPreview] = useState<Skill[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const { t, change, pending } = data;
  async function inspect() {
    if (!source.trim()) return data.setError(t("incomplete"));
    const result = await change({ op: "skills", id, change: { action: "preview", source } });
    if (result?.skills) {
      setPreview(result.skills);
      setSelected(result.skills.map((item) => item.id));
    }
  }
  return <View style={{ gap: 16 }}>
    {preview ? <SettingsCard>
      {preview.map((item, index) => <SettingsSwitch key={item.id + index} label={item.id} hint={[item.description, item.revision?.slice(0, 8)].filter(Boolean).join(" · ")}
        value={selected.includes(item.id)} onValueChange={(on) => setSelected((list) => on ? [...list, item.id] : list.filter((key) => key !== item.id))} />)}
    </SettingsCard> : <Field {...{ theme }} label={t("importSource")} placeholder={t("importSourcePlaceholder")} value={source} onChangeText={setSource} code maxLength={2048} />}
    <EditorActions {...{ theme, data }} onClose={onClose}>
      <Button {...{ theme }} label={t(preview ? "import" : "preview")} primary busy={pending}
        disabled={Boolean(preview && !selected.length)} onPress={() => {
          if (!preview) return void inspect();
          void change({ op: "skills", id, change: { action: "import", source, selected, revision: preview?.[0]?.revision } }).then((result) => { if (result) onClose(); });
        }} />
    </EditorActions>
  </View>;
}

function TaskEditor({ theme, id, data, item, defaults, hostId, days, onClose, onRun }: Props & {
  item?: Task; defaults?: BotAgentConfig | null; hostId?: string; days: string[]; onClose(): void; onRun(): void;
}) {
  const initial = parseTiming(item?.cron ?? "0 9 * * 1");
  const [prompt, setPrompt] = useState(item?.prompt ?? "");
  const [name, setName] = useState(item?.name ?? "");
  const [repeat, setRepeat] = useState<Repeat>(initial.repeat);
  const [expression, setExpression] = useState(initial.repeat === "customCron" ? initial.expression : "");
  const [time, setTime] = useState(initial.repeat === "customCron" ? "09:00" : initial.time);
  const [weekdays, setWeekdays] = useState(initial.repeat === "repeatWeekly" ? initial.days : [1]);
  const [dates, setDates] = useState(initial.repeat === "repeatMonthly" ? initial.days : [1]);
  const [deleting, setDeleting] = useState(false);
  const legacy = Boolean(item && !item.agent);
  const [independent, setIndependent] = useState(!legacy);
  const [attempted, setAttempted] = useState(false);
  const promptInput = useRef<TextInput>(null);
  const timingInput = useRef<TextInput>(null);
  const daysInput = useRef<View>(null);
  const { configuration, fields: agentFields, focusPermissions } = useScheduleAgent(item?.agent, scheduleAgentDefaults(defaults),
    independent, data, theme, id, hostId, attempted);
  const { t, change, pending } = data;
  const { target } = useUiMetrics();
  const timezone = item?.timezone ?? (Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  const monthly = repeat === "repeatMonthly";
  const showDays = monthly || repeat === "repeatWeekly";
  const selectedDays = monthly ? dates : weekdays;
  const setSelectedDays = monthly ? setDates : setWeekdays;
  const timing: ScheduleTiming = repeat === "customCron" ? { repeat, expression }
    : repeat === "repeatWeekly" || repeat === "repeatMonthly" ? { repeat, time, days: selectedDays }
    : { repeat, time };
  const cron = toCron(timing);
  const missingDays = showDays && !selectedDays.length;
  const timingError = attempted && !cron ? t(missingDays ? "selectScheduleDay" : repeat === "customCron" ? "invalidCron" : "invalidTime") : undefined;

  async function save() {
    setAttempted(true);
    if (!prompt.trim()) return promptInput.current?.focus();
    if (!cron) {
      if (missingDays) focusFirstControl(daysInput.current);
      else timingInput.current?.focus();
      return;
    }
    if (independent && !configuration) return focusPermissions();
    const result = await change({ op: "tasks", id, change: { action: "save", id: item?.id, name: name.trim() || undefined,
      prompt, cron, timezone, agent: configuration } });
    if (result) onClose();
  }
  async function action(action: "delete" | "pause" | "resume" | "run") {
    if (!item) return;
    if (!await change({ op: "tasks", id, change: { action, id: item.id } })) return;
    if (action === "run") onRun();
    else onClose();
  }
  if (deleting) return <ConfirmDelete {...{ theme, data }} onCancel={() => setDeleting(false)} onDelete={() => void action("delete")} />;
  return <View style={{ gap: 24 }}>
    <View style={{ gap: 16 }}>
      <Field {...{ theme }} label={t("taskPrompt")} placeholder={t("taskPromptPlaceholder")} value={prompt} onChangeText={setPrompt}
        inputRef={promptInput} error={attempted && !prompt.trim() ? t("taskPromptRequired") : undefined} multiline maxLength={32_000} />
      <Field {...{ theme }} label={t("taskName")} placeholder={t("taskNamePlaceholder")} value={name} onChangeText={setName} maxLength={80} />
    </View>
    <View style={{ gap: 16 }}>
      <SettingsCard>
        <SettingsSelect label={t("repeat")} value={repeat} disabled={pending}
          options={repeatOptions.map((value) => ({ value, label: t(value) }))}
          onValueChange={(value) => {
            if (value === "customCron" && !expression) setExpression(cron ?? "");
            data.setError("");
            setRepeat(value);
          }} />
      </SettingsCard>
      {showDays && <View ref={daysInput} style={{ gap: 8 }}>
        <ModalText theme={theme} strong size="caption">{t(monthly ? "monthDates" : "weekday")}</ModalText>
        <View style={{ ...wrapRow, gap: 4 }}>{(monthly ? monthDates : days).map((label, index) => {
          const day = monthly ? index + 1 : index;
          const selected = selectedDays.includes(day);
          return <Pressable key={day} accessibilityRole="checkbox" aria-checked={selected} disabled={pending}
            onPress={() => {
              data.setError("");
              setSelectedDays((list) => list.includes(day) ? list.filter((value) => value !== day) : [...list, day]);
            }}
            style={{ minHeight: target, minWidth: target, flexGrow: monthly ? 0 : 1, paddingHorizontal: 6, borderRadius: 8,
              alignItems: "center", justifyContent: "center", borderWidth: 1,
              borderColor: selected ? theme.colors.foregroundMuted : theme.colors.border,
              backgroundColor: selected ? theme.colors.surface2 : "transparent" }}>
            <ModalText theme={theme} strong={selected}>{label}</ModalText>
          </Pressable>;
        })}</View>
        {missingDays && <Status theme={theme} text={timingError} />}
        {monthly && dates.some((date) => date > 28) && <Muted theme={theme}>{t("missingMonthDates")}</Muted>}
      </View>}
      {repeat === "customCron"
        ? <Field {...{ theme }} label={t("cadence")} placeholder="0 9 * * 1-5" value={expression} onChangeText={setExpression}
          inputRef={timingInput} error={timingError} code maxLength={100} />
        : <Field {...{ theme }} label={t("time")} placeholder="09:00" value={time} onChangeText={setTime}
          inputRef={timingInput} error={missingDays ? undefined : timingError} code maxLength={5} />}
      <Muted {...{ theme }}>{timezone}</Muted>
    </View>
    {legacy && <SettingsCard>
      <SettingsSwitch label={t("scheduleIndependent")} hint={t("scheduleConvertHint")}
        value={independent} onValueChange={setIndependent} disabled={pending || item?.status === "completed"} />
    </SettingsCard>}
    {agentFields}
    {item && item.status !== "completed" && <View style={wrapRow}>
      <Button {...{ theme }} outline label={t(item.status === "paused" ? "resume" : "pause")} disabled={pending}
        onPress={() => void action(item.status === "paused" ? "resume" : "pause")} />
      <Button {...{ theme }} outline label={t("run")} disabled={pending} onPress={() => void action("run")} />
    </View>}
    <EditorActions {...{ theme, data, onClose }} save={() => void save()}
      remove={item ? () => setDeleting(true) : undefined} />
  </View>;
}
