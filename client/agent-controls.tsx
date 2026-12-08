import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useRpc, useSettings, type PluginSurfaceProps, type PluginAgentPanelProps } from "@getpaseo/plugin/client";
import { SettingsAction, SettingsCard, SettingsInput, SettingsSection, SettingsSelect } from "@getpaseo/plugin/client/ui";
import { agentControlsSettings, agentControlsDiagnostics, agentClassifierModels, suggestSkillCategory } from "../shared/agent-controls";
import { Meta, Note, SPACE } from "./kit";

type Props = Pick<PluginSurfaceProps, "theme" | "host" | "navigation"> & { agentId?: string; workspaceId?: string };
export function AgentControlsPanel(props: PluginAgentPanelProps) {
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: SPACE.md }}>
    <AgentControlsSettings {...props} />
  </ScrollView>;
}

/** Host identity isolates cached diagnostics and drafts when switching machines. */
export function AgentControlsSettings(props: Props) {
  return <AgentControlsBody key={props.host.id} {...props} />;
}
function AgentControlsBody({ theme, host, navigation, agentId, workspaceId }: Props) {
  const settings = useSettings(agentControlsSettings);
  const diagnosticsRpc = useRpc(agentControlsDiagnostics);
  const modelsRpc = useRpc(agentClassifierModels);
  const suggestRpc = useRpc(suggestSkillCategory);
  const [skill, setSkill] = useState("");
  const [description, setDescription] = useState("");
  const [section, setSection] = useState("");
  const [subsection, setSubsection] = useState("");
  const [providerDraft, setProviderDraft] = useState("");
  const [suggestionVersion, setSuggestionVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [classifierId, setClassifierId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const diagnostics = useQuery({ queryKey: ["agent-controls", host.id, "diagnostics", agentId, settings.status === "ready" ? settings.revision : settings.status], queryFn: () => diagnosticsRpc({ agentId }), retry: false });
  const provider = settings.status === "ready" ? settings.values.classifierProvider : "";
  useEffect(() => { setProviderDraft(provider); }, [provider]);
  const models = useQuery({ queryKey: ["agent-controls", host.id, "models", provider], queryFn: () => modelsRpc({ provider }), enabled: Boolean(provider), retry: false });
  if (settings.status !== "ready") return <Note theme={theme}>{settings.status === "loading" ? "Loading agent controls…" : settings.error}</Note>;
  const disabled = settings.saving || busy;
  const save = (patch: Partial<typeof settings.values>) => settings.save({ ...settings.values, ...patch }, settings.revision);
  const suggest = async (useModel: boolean) => {
    setBusy(true); setMessage(""); setClassifierId(null);
    try {
      const result = await suggestRpc({ skill: skill.trim(), description, workspaceId, useModel });
      if (result.category) { setSection(result.category.section); setSubsection(result.category.subsection); setSuggestionVersion(value => value + 1); }
      setClassifierId(result.agentId);
      setMessage(result.message);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Classification failed."); }
    finally { setBusy(false); }
  };
  return <View style={{ gap: SPACE.row }}>
    <SettingsSection title="Agent diagnostics" info="Read native context usage and running agents without starting a turn.">
      <SettingsCard>
        <SettingsSelect label="Context warning" value={String(settings.values.contextWarningPercent)} options={Array.from({ length: 50 }, (_, index) => 50 + index).map(value => ({ value: String(value), label: `${value}%` }))} disabled={disabled} onValueChange={value => { void save({ contextWarningPercent: Number(value) }); }} />
        <SettingsAction label="Refresh diagnostics" actionLabel="Refresh" disabled={diagnostics.isFetching} onPress={() => { void diagnostics.refetch(); }} />
      </SettingsCard>
      {diagnostics.data ? <>
        <Meta theme={theme}>Running agents: {diagnostics.data.running ?? "unavailable"}{diagnostics.data.runningCountComplete ? "" : " (partial list)"}. Native Git throttle: {diagnostics.data.gitThrottle ? `${diagnostics.data.gitThrottle.maxProcessConcurrency} concurrent, ${diagnostics.data.gitThrottle.maxProcessesPerSecond}/second` : "not reported"}.</Meta>
        {diagnostics.data.context ? <Note theme={theme} tone={diagnostics.data.context.warning ? "warning" : undefined}>Context: {diagnostics.data.context.percent === null ? "unavailable" : `${diagnostics.data.context.percent.toFixed(1)}%`} · {diagnostics.data.context.status}. {diagnostics.data.context.warning ? "Consider reviewing this chat’s context before continuing." : ""}</Note> : null}
        {diagnostics.data.limits.map(limit => <Meta key={limit} theme={theme}>{limit}</Meta>)}
        {diagnostics.data.errors.map(error => <Note key={error} theme={theme} tone="warning">{error}</Note>)}
      </> : null}
      {diagnostics.error ? <Note theme={theme} tone="warning">Diagnostics failed. Refresh to retry.</Note> : null}
    </SettingsSection>
    <SettingsSection title="Skill categories" info="Find a family match for free, or explicitly request a model suggestion. Categories stay in Tools on this host.">
      <SettingsCard>
        <SettingsInput label="Classifier provider ID" key={provider} initialValue={provider} placeholder="Choose a native provider ID" disabled={disabled} onChangeText={setProviderDraft} />
        <SettingsAction label="Apply classifier provider" actionLabel="Apply" disabled={disabled || providerDraft.trim() === provider} onPress={() => { void save({ classifierProvider: providerDraft.trim(), classifierModel: "" }); }} />
        <SettingsSelect label="Classifier model" value={settings.values.classifierModel} options={[{ value: "", label: "Provider default" }, ...(models.data?.models ?? []).map(model => ({ value: model.id, label: model.label }))]} disabled={disabled || !provider || !models.data || Boolean(models.data.error)} onValueChange={value => { void save({ classifierModel: value }); }} />
        <SettingsInput label="Skill name" onChangeText={setSkill} disabled={disabled} />
        <SettingsInput label="Description (optional)" onChangeText={setDescription} disabled={disabled} />
        <SettingsAction label="Suggest from existing skill families" actionLabel="Find match" disabled={disabled || !skill.trim()} onPress={() => { void suggest(false); }} />
        <SettingsAction label="Run the selected model once" hint="Starts a separate native chat and may incur usage charges. The chat is retained; suggestions are never saved automatically." actionLabel="Run model" disabled={disabled || !skill.trim() || !provider || !workspaceId} onPress={() => { void suggest(true); }} />
        <SettingsInput key={`section:${suggestionVersion}`} label="Section" initialValue={section} onChangeText={setSection} disabled={disabled} />
        <SettingsInput key={`subsection:${suggestionVersion}`} label="Subsection" initialValue={subsection} onChangeText={setSubsection} disabled={disabled} />
        <SettingsAction label="Save category for an unplaced skill" actionLabel="Save category" disabled={disabled || !skill.trim() || !section.trim() || !subsection.trim() || Object.hasOwn(settings.values.categories, skill.trim())} onPress={() => { void save({ categories: { ...settings.values.categories, [skill.trim()]: { section: section.trim(), subsection: subsection.trim() } } }); }} />
      </SettingsCard>
      {Object.entries(settings.values.categories).map(([name, category]) => <Meta key={name} theme={theme}>{name}: {category.section} / {category.subsection}</Meta>)}
      {models.error || models.data?.error ? <Note theme={theme} tone="warning">Could not load provider models. Check the provider ID and refresh settings.</Note> : null}
      {classifierId && navigation ? <SettingsCard><SettingsAction label="Review classifier chat" actionLabel="Open chat" onPress={() => navigation.openAgent({ agentId: classifierId, serverId: host.id })} /></SettingsCard> : null}
      {classifierId && !navigation ? <Meta theme={theme}>Classifier chat: {classifierId}</Meta> : null}
      {message ? <Note theme={theme}>{message}</Note> : null}
      {settings.saveError ? <Note theme={theme} tone="warning">{settings.saveError}</Note> : null}
    </SettingsSection>
  </View>;
}
