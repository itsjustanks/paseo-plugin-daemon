import { useQuery } from "@tanstack/react-query";
import { useHosts, usePaseo, useTranslation, type PluginClientContext, type PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { Icon, Markdown, Modal } from "@getpaseo/plugin/client/ui";
import { useRef, useState } from "react";
import { Linking, View } from "react-native";
import type { z } from "zod";
import type { scheduledResult } from "../shared/bots";
import { useAssistantData } from "./data";
import { EventTaskEditor, useEventTasks } from "./event-tasks";
import { SchedulePermissionSettings } from "./schedule-agent";
import { messages } from "./strings";
import { Button, ModalDismiss, ModalText, UiMetrics, useUiMetrics, wrapRow } from "./ui";

type Props = PluginTimelineItemProps<z.infer<typeof scheduledResult>> & {
  openScreen: PluginClientContext["openScreen"];
};

export function ScheduledResult(props: Props) {
  const { item: { data }, theme, layout } = props;
  const { t } = useTranslation(messages);
  return <UiMetrics compact={layout.compact || layout.platform !== "web"}>
    {data.state === "completed" && data.hubUrl && !data.eventTaskId ? <View style={{ gap: 8, paddingVertical: 8 }}>
      <ModalText theme={theme} strong>{data.name || t("scheduleResult")}</ModalText>
      {data.text && <Markdown>{data.text}</Markdown>}
      <HubActivity theme={theme} url={data.hubUrl} label={t("hubRunLink")} />
    </View> : <ScheduleNotice {...props} />}
  </UiMetrics>;
}

function ScheduleNotice({ item: { data }, theme, layout, host, openScreen }: Props) {
  const { t, locale } = useTranslation(messages);
  const { inset } = useUiMetrics();
  const paseo = usePaseo();
  const hostId = host.id;
  const connected = useHosts().some(({ serverId, status }) => serverId === hostId && status === "online");
  const assistant = useAssistantData();
  const [width, setWidth] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const childDismiss = useRef<(() => void) | null>(null);
  const { botId, scheduleId, eventTaskId, runAgentId, startedAt, permissionStopped } = data;
  const permission = data.state === "permission";
  const repairEvent = Boolean(eventTaskId && !permission && !runAgentId);
  const completed = data.state === "completed";
  const eventTestID = eventTaskId ? "bot-event-run-receipt" : undefined;
  const color = completed ? theme.colors.statusSuccess
    : permission ? theme.colors.statusWarning : theme.colors.statusDanger;
  const wide = width >= 440;
  const runs = useQuery({
    queryKey: ["schedule-run-agent", hostId, runAgentId], enabled: connected && !permission && Boolean(runAgentId), retry: false,
    queryFn: async () => (await paseo.agents.ref(runAgentId!).refresh())?.agent ?? null,
  });
  const tasks = useQuery({
    queryKey: ["assistants", botId, "tasks", hostId], enabled: connected && permission && Boolean(botId && scheduleId), retry: false,
    queryFn: () => assistant.call({ op: "tasks", id: botId!, hostId, change: { action: "list" } }),
  });
  const findTask = (entries = tasks.data?.tasks) => entries?.find((task) => task.id === scheduleId && task.status !== "completed");
  const eventTasks = useEventTasks({ data: assistant, id: botId ?? "", hostId }, connected && (permission || repairEvent) && Boolean(botId && eventTaskId));
  const task = eventTaskId ? eventTasks.data?.find(({ id }) => id === eventTaskId) : tasks.isSuccess ? findTask() : undefined;
  const time = startedAt && new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(startedAt));
  const action = connected && (permission || repairEvent ? botId && task?.agent : runAgentId && runs.isSuccess && runs.data);
  const detail = data.text.trim();
  const diagnostic = detail === "MCP_PROVIDER_UNSUPPORTED" ? t("mcpUnsupported")
    : detail === "MCP_RUN_FAILED" ? t("mcpRunFailed") : detail;
  const reason = data.eventConfigUnavailable ? t("eventConfigUnavailable")
    : completed ? "" : diagnostic || (permission && !(eventTaskId && permissionStopped) ? t("schedulePermissionAction") : "");
  const markdown = completed && data.text.trim() ? data.text : "";
  const leadingDivider = /^(?:[ \t]*\r?\n)*---[ \t]*\r?\n[ \t]*\r?\n(?=[\s\S]*\S)/.exec(markdown);
  const body = leadingDivider ? markdown.slice(leadingDivider[0].length) : markdown;
  const state = completed ? "scheduleRunSucceeded"
    : permission ? (permissionStopped ? "scheduleRunPermission" : "schedulePermissionRequested") : "scheduleRunFailed";

  async function open() {
    if ((permission || repairEvent) && eventTaskId) {
      const result = await eventTasks.refetch();
      if (result.data?.some(({ id }) => id === eventTaskId)) {
        assistant.setError("");
        setSettingsOpen(true);
      }
    } else if (permission) {
      const result = await tasks.refetch();
      if (result.isSuccess && findTask(result.data?.tasks)?.agent) {
        assistant.setError("");
        setSettingsOpen(true);
      }
    } else if (runAgentId) {
      const result = await runs.refetch();
      if (result.isSuccess && result.data) openScreen({ screenId: "open-chat", params: { agentId: runAgentId, serverId: hostId } });
    }
  }

  const button = action && <Button theme={theme}
    label={t(permission ? "viewSchedulePermissions" : repairEvent ? "eventViewTask" : "viewScheduleRun")}
    icon={permission || repairEvent ? "Settings2" : "ArrowUpRight"} disabled={tasks.isFetching || runs.isFetching || eventTasks.isFetching}
    onPress={() => void open()} />;
  const card = {
    borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface0, padding: wide ? 16 : 12,
  };
  return <>
    <View testID={eventTestID} accessibilityLiveRegion={eventTaskId ? "polite" : undefined}
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)} style={card}>
      <View style={{ ...wrapRow, columnGap: 12, rowGap: 4 }}>
        <View testID={eventTestID && eventTestID + "-title"}
          style={{ ...wrapRow, minWidth: 0, maxWidth: "100%", columnGap: 12, rowGap: 4 }}>
          <View style={{ minWidth: 0, flexShrink: 1 }}>
            <ModalText theme={theme} strong>{data.name || t(eventTaskId ? "eventTaskResult" : "scheduleResult")}</ModalText>
          </View>
          <View style={{ ...wrapRow, gap: 4 }}>
            <Icon name={completed ? "CircleCheck" : permission ? "CircleAlert" : "CircleX"} size={16} color={color} />
            <ModalText theme={theme} strong size="caption" color={color}>{t(state)}</ModalText>
          </View>
        </View>
        {time && <View style={{ marginStart: "auto" }}><ModalText theme={theme} muted size="caption">{time}</ModalText></View>}
      </View>
      {(markdown || reason || permissionStopped || action) && <View style={{ marginTop: 12, gap: 12, flexDirection: wide ? "row" : "column" }}>
        {leadingDivider && <View role="separator"
          style={{ position: "absolute", top: 0, start: 0, end: 0, borderTopWidth: 1, borderTopColor: theme.colors.border }} />}
        {(markdown || reason || permissionStopped) && <View testID={eventTestID && eventTestID + "-body"}
          style={{ gap: 4, minWidth: 0, ...(wide && { flex: 1 }),
            ...(leadingDivider && { paddingTop: 1 + (layout.compact ? 12 : 16) }) }}>
          {body ? <Markdown>{body}</Markdown> : reason ? <ModalText theme={theme}>{reason}</ModalText> : null}
          {permissionStopped && <ModalText theme={theme} muted size="caption">{t("schedulePermissionsFuture")}</ModalText>}
        </View>}
        {button && <View testID={eventTestID && eventTestID + "-action"}
          style={{ maxWidth: "100%", alignSelf: "flex-end", marginStart: "auto" }}>{button}</View>}
      </View>}
      {data.hubUrl && <HubActivity theme={theme} url={data.hubUrl} label={t("hubRunLink")} />}
    </View>
    {settingsOpen && connected && botId && task?.agent && <Modal open title={t(repairEvent ? "eventViewTask" : "schedulePermissions")}
      onOpenChange={(visible) => {
        if (visible) return;
        if (childDismiss.current) childDismiss.current();
        else setSettingsOpen(false);
      }}>
      <Modal.Content contentContainerStyle={{ paddingHorizontal: inset, paddingVertical: 20 }}>
        <ModalDismiss.Provider value={childDismiss}>
          {repairEvent && "revision" in task
            ? <EventTaskEditor {...{ task, hostId, theme }} data={assistant} id={botId}
              onClose={() => setSettingsOpen(false)} onConnect={() => setSettingsOpen(false)} />
            : <SchedulePermissionSettings {...{ task, hostId, theme }} agent={task.agent} data={assistant} id={botId}
              onClose={() => setSettingsOpen(false)} />}
        </ModalDismiss.Provider>
      </Modal.Content>
    </Modal>}
  </>;
}

function HubActivity({ theme, url, label }: { theme: Props["theme"]; url: string; label: string }) {
  return <View style={{ alignSelf: "flex-start" }}>
    <Button theme={theme} quiet label={label} icon="ExternalLink"
      onPress={() => void Linking.openURL(url).catch(() => undefined)} />
  </View>;
}
