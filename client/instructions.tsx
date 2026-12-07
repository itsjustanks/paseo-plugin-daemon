import React, { useState } from "react";
import { Linking, Platform, Pressable, ScrollView, Text, TextInput } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { useSettings } from "@getpaseo/plugin/client";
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
  const [draft, setDraft] = useState<{ text: string; revision: string } | null>(null);
  const [notice, setNotice] = useState("");
  const ready = settings.status === "ready";
  const current = ready ? settings.values.defaultPrompt : "";
  const path = `/settings/hosts/${encodeURIComponent(hostId)}/agent-profiles`;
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
    <Text accessibilityRole="header" style={title}>Agent profiles</Text>
    <Meta theme={theme}>Give a profile a task name, select its provider and model, and add instructions for chats started with that profile.</Meta>
    <Pressable accessibilityRole="link" accessibilityLabel="Manage agent profiles"
      {...(Platform?.OS === "web" ? { href: path } : { onPress: async () => {
        try { await Linking.openURL(`paseo:/${path}`); } catch { setNotice("Open Settings → Hosts → Agent profiles."); }
      } })} style={{ minHeight: 44, justifyContent: "center" }}><Text style={{ ...TYPE.item, color: colors.foreground }}>Manage agent profiles →</Text></Pressable>
    {notice ? <Text accessibilityLiveRegion="polite" style={{ ...TYPE.body, color: colors.foreground }}>{notice}</Text> : null}
  </ScrollView>;
}
