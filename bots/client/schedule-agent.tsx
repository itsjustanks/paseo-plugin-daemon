import { useRef, useState } from "react";
import { SettingsCard, SettingsSelect } from "@getpaseo/plugin/client/ui";
import { View } from "react-native";
import { agentChoices, modelThinking, providerLabel, useAgentOptions, useAgentProviders } from "./agent-options";
import type { EventTask } from "../shared/event-tasks";
import type { Task, TaskAgent } from "../shared/bots";
import { isUnattendedMode } from "../shared/task-permissions";
import type { AssistantData } from "./data";
import { ActionBar, Button, ModalText, Muted, Status, type Theme } from "./ui";
import { focusFirstControl } from "./web";

export function SchedulePermissionSettings({ task, agent, id, hostId, data, theme, onClose }: {
  task: Task | EventTask; agent: TaskAgent; id: string; hostId: string; data: AssistantData; theme: Theme; onClose(): void;
}) {
  const { t, pending, error, setError, change } = data;
  const [modeId, setModeId] = useState(agent.modeId ?? "");
  const options = useAgentOptions(data, true, { provider: agent.provider }, hostId, id);
  const modes = options.data?.modes ?? [];
  const selected = modes.find(({ id }) => id === modeId);
  const choices = agentChoices(modes);
  if (!selected) choices.unshift({ value: modeId, label: modeId || t("agentDefault") });

  return <View style={{ gap: 12 }}>
    <ModalText theme={theme} strong>{"revision" in task ? t("eventTasks") : task.name || t("scheduleResult")}</ModalText>
    <SettingsCard>
      <SettingsSelect label={t("schedulePermissions")} value={modeId} options={choices}
        hint={selected?.description} disabled={pending || !modes.length}
        onValueChange={(value) => { setError(""); setModeId(value); }} />
    </SettingsCard>
    {options.isPending && <Muted theme={theme}>{t("loading")}</Muted>}
    {options.isError && <View style={{ alignItems: "flex-start", gap: 8 }}>
      <Muted theme={theme}>{t("scheduleAgentUnavailable")}</Muted>
      <Button theme={theme} label={t("retry")} onPress={() => void options.refetch()} />
    </View>}
    <Muted theme={theme}>{t("schedulePermissionsFuture")}</Muted>
    <Status theme={theme} text={error} />
    <ActionBar>
      <Button theme={theme} outline label={t("cancel")} onPress={onClose} disabled={pending} />
      <Button theme={theme} primary label={t("save")} busy={pending} disabled={!selected || modeId === agent.modeId}
        onPress={() => void change({ op: "tasks", id, hostId,
          change: "revision" in task ? { action: "update_event_task", id: task.id, revision: task.revision,
            task: { trigger: task.trigger, prompt: task.prompt, agent: { ...task.agent, modeId } } }
            : { action: "permissions", id: task.id, provider: agent.provider, modeId } }).then((result) => { if (result) onClose(); })} />
    </ActionBar>
  </View>;
}

export function useScheduleAgent(initial: TaskAgent | undefined, defaults: TaskAgent | undefined, enabled: boolean,
  data: AssistantData, theme: Theme, id: string, hostId: string | undefined, attempted: boolean) {
  const { t, pending } = data;
  const [choice, setChoice] = useState<Partial<TaskAgent>>(initial ? { ...initial, modeId: initial.modeId ?? "" } : defaults ?? {});
  const providers = useAgentProviders(data, enabled, hostId, id);
  const providerOptions = (providers.data ?? []).map((provider) => ({ value: provider, label: providerLabel(provider) }));
  const provider = choice.provider ?? providerOptions[0]?.value ?? "";
  const options = useAgentOptions(data, enabled, provider ? { provider } : undefined, hostId, id);
  const modelChoices = options.data?.models ?? [];
  const modes = options.data?.modes ?? [];
  const modeId = choice.modeId ?? "";
  const selectedMode = modes.find(({ id }) => id === modeId);
  const permissions = useRef<View>(null);
  const keepingSavedMode = initial && provider === initial.provider && choice.modeId === (initial.modeId ?? "");
  const usesProviderDefault = options.isSuccess && modes.length === 0 && !modeId;
  const modeOptions = agentChoices(modes);
  if (!selectedMode) {
    modeOptions.unshift({ value: modeId, label: modeId || t(keepingSavedMode || usesProviderDefault ? "agentDefault" : "selectSchedulePermissions") });
  }
  const thinking = modelThinking(modelChoices, choice.model);
  const defaultOption = { value: "", label: t("agentDefault") };
  const configuration = providers.isSuccess && options.isSuccess && (selectedMode || keepingSavedMode || usesProviderDefault) &&
    providerOptions.some((item) => item.value === provider)
    ? { provider, model: choice.model || undefined, modeId: modeId || undefined,
      thinkingOptionId: choice.thinkingOptionId || undefined } : undefined;
  const permissionError = attempted && modes.length > 0 && !selectedMode && !keepingSavedMode;

  const fields = !enabled ? null : providers.isError || options.isError ? <View style={{ gap: 8, alignItems: "flex-start" }}>
    <Muted theme={theme}>{t("scheduleAgentUnavailable")}</Muted>
    <Button theme={theme} outline label={t("retry")} onPress={() => { void providers.refetch(); if (provider) void options.refetch(); }} />
  </View> : <View style={{ gap: 12 }}>
    <SettingsCard>
      <SettingsSelect label={t("scheduleAgent")} value={provider}
        options={provider && !providerOptions.some(({ value }) => value === provider)
          ? [{ value: provider, label: providerLabel(provider) }, ...providerOptions] : providerOptions}
        disabled={pending || !providerOptions.length} onValueChange={(provider) => setChoice({ provider })} />
      <SettingsSelect label={t("scheduleModel")} value={choice.model ?? ""} disabled={pending || !modelChoices.length}
        options={[defaultOption, ...agentChoices(modelChoices)]}
        onValueChange={(model) => setChoice((current) => ({ ...current, model, thinkingOptionId: undefined }))} />
      {thinking.length > 0 && <SettingsSelect label={t("scheduleThinking")} value={choice.thinkingOptionId ?? ""} disabled={pending}
        options={[defaultOption, ...agentChoices(thinking)]}
        onValueChange={(thinkingOptionId) => setChoice((current) => ({ ...current, thinkingOptionId }))} />}
      <View ref={permissions}>
        <SettingsSelect label={t("schedulePermissions")} value={modeId} options={modeOptions}
          error={permissionError ? t("selectSchedulePermissions") : undefined}
          hint={selectedMode?.description} disabled={pending || !modes.length}
          onValueChange={(modeId) => {
            if (modeId) setChoice((current) => ({ ...current, modeId }));
          }} />
      </View>
    </SettingsCard>
    {configuration ? <Muted theme={theme}>{t(isUnattendedMode(modeId) ? "scheduleUnattended" : "schedulePermissionHint")}</Muted>
      : (options.isLoading || providers.isPending || !modes.length) && <Muted theme={theme}>
        {t(options.isLoading || providers.isPending ? "loading" : "scheduleAgentUnavailable")}
      </Muted>}
  </View>;
  return { configuration, fields, focusPermissions: () => focusFirstControl(permissions.current) };
}
