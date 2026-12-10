import { resourceGuidanceSettings } from "../shared/resource-guidance";
import { WorkerProfileAction } from "./worker-profile-action";
import React, { useState } from "react";
import { ScrollView, Text, TextInput } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { ExternalLink } from "@getpaseo/plugin/client/ui";
import { instructionDiagnostics } from "../shared/instruction-diagnostics";
import { useRpc, useSettings } from "@getpaseo/plugin/client";
import { agentInstructions } from "../shared/agent-instructions";
import { Button, Meta, SPACE, TYPE } from "./kit";
import { PageHeading } from "./page-heading";
import { ModeProvider } from "./memories/mode";
import { TokensProvider, useUi } from "./memories/ui";
import { PromptEditor } from "./memories/detail";

export function AgentInstructions({ hostId, hostLabel, theme, compact }: {
  hostId: string; hostLabel?: string; theme: PluginTheme; compact: boolean;
}) {
  const tokens = useUi(theme, compact);
  const settings = useSettings(agentInstructions);
  const resources = useSettings(resourceGuidanceSettings);
  const [draft, setDraft] = useState<{ text: string; revision: string } | null>(null);
  const [notice, setNotice] = useState("");
  const ready = settings.status === "ready";
  const current = ready ? settings.values.defaultPrompt : "";
  const diagnose = useRpc(instructionDiagnostics);
  const [checking, setChecking] = useState(false);
  const colors = theme.colors;
  const title = { ...TYPE.section, color: colors.foreground };
  return <ScrollView contentContainerStyle={{ padding: compact ? SPACE.md : SPACE.section, gap: SPACE.md }}>
    <PageHeading title="Agent instructions" compact={compact} caption={hostLabel} colors={{ fg: colors.foreground, muted: colors.foregroundMuted, border: colors.border }} />
    <Text accessibilityRole="header" style={title}>Default for new chats</Text>
    <Meta theme={theme}>Used when a new chat or profile supplies no system prompt. Leave blank to use the provider’s usual startup instructions. Providers control how they apply custom prompts.</Meta>
    {ready && draft ? <>
      <TextInput accessibilityLabel="Default system prompt" multiline maxLength={64000} value={draft.text}
        onChangeText={text => setDraft({ ...draft, text })} editable={!settings.saving}
        style={{ ...TYPE.body, color: colors.foreground, borderColor: colors.border, borderWidth: 1, borderRadius: 8, padding: SPACE.md, minHeight: 128, textAlignVertical: "top" }} />
      {draft.revision !== settings.revision && <Meta theme={theme}>Instructions changed on this host. Cancel to load the latest version.</Meta>}
      <Button theme={theme} label="Save default" primary disabled={settings.saving || draft.revision !== settings.revision || draft.text === current}
        onPress={async () => {
          try {
            if (await settings.save({ defaultPrompt: draft.text }, draft.revision)) { setDraft(null); setNotice("Default saved for new chats."); }
            else setNotice("Could not save. Check the host and reload the latest version.");
          } catch { setNotice("Could not save. Your draft is still here."); }
        }} />
      <Button theme={theme} label="Cancel" disabled={settings.saving} onPress={() => { setDraft(null); setNotice(""); }} />
    </> : ready ? <Button theme={theme} label={current ? "Edit default prompt" : "Set default prompt"} onPress={() => { setNotice(""); setDraft({ text: current, revision: settings.revision }); }} /> : settings.status === "loading" ? <Meta theme={theme}>Reading host settings…</Meta> :
      <Button theme={theme} label="Retry host settings" onPress={() => void settings.reload()} />}
    <Text accessibilityRole="header" style={title}>Appended instructions</Text>
    <TokensProvider value={tokens}><ModeProvider><PromptEditor hostId={hostId} /></ModeProvider></TokensProvider>
    <Text accessibilityRole="header" style={title}>Shared computer guidance</Text>
    <Meta theme={theme}>Optional launch instructions for checking capacity, reusing services and limiting concurrent heavy jobs. Off by default; existing host prompts are preserved.</Meta>
    {resources.status === "ready" && <Button theme={theme}
      label={resources.values.enabled ? "Disable resource guidance" : "Enable resource guidance"}
      disabled={resources.saving} onPress={async () => {
        try {
          if (!await resources.save({ enabled: !resources.values.enabled }, resources.revision)) setNotice("Could not save resource guidance. Reload the latest settings.");
        } catch { setNotice("Could not save resource guidance. Check this host and retry."); }
      }} />}
    <Text accessibilityRole="header" style={title}>Agent profiles</Text>
    <Meta theme={theme}>Give a profile a task name, select its provider and model, and add instructions for chats started with that profile.</Meta>
    <WorkerProfileAction key={hostId} theme={theme} />
    <ExternalLink href="paseo://settings/hosts" accessibilityLabel="Open native host settings"
      onError={() => setNotice("Open Settings → Hosts, select this host, then Agent profiles.")}>
      <Text style={{ ...TYPE.item, color: colors.foreground, minHeight: 44 }}>Open native host settings →</Text>
    </ExternalLink>
    <Meta theme={theme}>Select {hostLabel || "this host"}, then Agent profiles. Paseo’s public links open the host picker; direct profile links are not supported on this version.</Meta>
    <Button theme={theme} label="Check instruction setup" disabled={checking} onPress={async () => {
      setChecking(true);
      try {
        const result = await diagnose({});
        setNotice(`Saved on this host: default ${result.defaultChars} characters; appended instructions ${result.appendedChars} characters; ${result.profilesWithPrompts} of ${result.profiles} profiles have instructions. No agent was started.`);
      } catch { setNotice("Could not read instruction setup. Check the selected host and retry."); }
      finally { setChecking(false); }
    }} />
    <Meta theme={theme}>A blank default is valid. Appended instructions keep the provider’s startup prompt and apply at the next launch. Profile prompts and deliberate empty prompts take precedence over the new-chat default.</Meta>
    {notice ? <Text accessibilityLiveRegion="polite" style={{ ...TYPE.body, color: colors.foreground }}>{notice}</Text> : null}
  </ScrollView>;
}
