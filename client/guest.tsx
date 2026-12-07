import * as HostUI from "@getpaseo/plugin/client/ui";
import { useRpc, type PluginAgentPanelProps } from "@getpaseo/plugin/client";
import { useMutation, useQuery } from "@tanstack/react-query";
import React, { useState } from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import { guestApprove, guestCreate, guestDismiss, guestPublish, guestStatus, guestStop } from "../shared/guest";
import { Button, Meta, Row, SectionTitle, SPACE, TYPE } from "./kit";
import { useCopy } from "./feedback";

// Public in Paseo 0.20; older clients omit this component.
const { AgentChat } = HostUI as { AgentChat?: React.ComponentType<{ agentId: string; hostId: string; composer: false }> };

export function GuestPanel(props: PluginAgentPanelProps) {
  return <GuestChat key={props.host.id + "/" + props.agentId} {...props} />;
}

function GuestChat({ agentId, host, theme }: PluginAgentPanelProps) {
  const read = useRpc(guestStatus), start = useRpc(guestCreate), stop = useRpc(guestStop), dismiss = useRpc(guestDismiss), publish = useRpc(guestPublish);
  const approve = useRpc(guestApprove);
  const copy = useCopy();
  const [pin, setPin] = useState(""), [text, setText] = useState("");
  const [showChat, setShowChat] = useState(false);
  const view = useQuery({ queryKey: ["daemon-link", host.id, agentId, "guest"], queryFn: () => read({ agentId }), refetchInterval: q => q.state.data?.active ? 4000 : false, retry: false });
  const action = useMutation({ mutationFn: (f: () => Promise<unknown>) => f(), onSettled: () => view.refetch() });
  const body = { ...TYPE.body, color: theme.colors.foreground };
  const field = { ...body, padding: SPACE.md, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 6 };
  return <ScrollView contentContainerStyle={{ padding: SPACE.card, gap: SPACE.md }}>
    <SectionTitle theme={theme} icon="Users">Guest view</SectionTitle>
    {view.isPending && <Meta theme={theme}>Checking this chat…</Meta>}
    {view.isError && <Button theme={theme} label="Retry guest view" onPress={() => { void view.refetch(); }} />}
    {action.isError && <Text style={body}>The action failed. Check the view and retry.</Text>}
    {view.data && (view.data.active ? <>
      {AgentChat && <Button theme={theme} label={showChat ? "Hide conversation" : "Review the conversation"} onPress={() => setShowChat(!showChat)} />}
      {showChat && AgentChat && <View style={{ height: 400 }}><AgentChat agentId={agentId} hostId={host.id} composer={false} /></View>}
      <Meta theme={theme}>{view.data.state} · Expires {new Date(view.data.expires!).toLocaleTimeString()}</Meta>
      <Row>{view.data.url && <Button theme={theme} label="Copy guest link" primary onPress={() => { void copy(view.data!.url!, "Guest link copied", { verbatim: true }); }} />}
        <Button theme={theme} label="End guest access" disabled={action.isPending} onPress={() => action.mutate(() => stop({ agentId }))} /></Row>
      <SectionTitle theme={theme} icon="Inbox">Suggested prompts</SectionTitle>
      {!view.data.prompts.length && <Meta theme={theme}>Guest prompts appear here for your review.</Meta>}
      {view.data.prompts.map(p => <View key={p.id} style={{ gap: SPACE.xs }}>
        <Text selectable style={body}>{p.text}</Text>
        {p.state !== "pending" && <Meta theme={theme}>{p.state === "sent" ? "Sent to this chat" : p.state === "sending" ? "Sending…" : "Delivery unconfirmed. Check the chat."}</Meta>}
        <Row>
          {p.state === "pending" && <Button theme={theme} label="Approve and run in this chat" primary disabled={action.isPending} onPress={() => action.mutate(() => approve({ agentId, id: p.id }))} />}
          <Button theme={theme} label="Copy prompt" onPress={() => { void copy(p.text, "Prompt copied", { verbatim: true }); }} />
          <Button theme={theme} label={p.state === "pending" ? "Dismiss suggestion" : "Clear from list"} disabled={action.isPending || p.state === "sending"} onPress={() => action.mutate(() => dismiss({ agentId, id: p.id }))} />
        </Row>
      </View>)}
      <SectionTitle theme={theme} icon="MessageSquare">Reply to guests</SectionTitle>
      <TextInput style={field} accessibilityLabel="Reply visible to everyone with this guest link" multiline value={text} maxLength={4000} onChangeText={setText} placeholder="Write or paste a reply to share" />
      <Button theme={theme} label="Publish reply to guests" disabled={!text.trim() || action.isPending} onPress={() => action.mutate(async () => { await publish({ agentId, text }); setText(draft => draft === text ? "" : draft); })} />
    </> : <>
      <Text style={body}>Create a four-hour guest link for this chat. Guests sign in with the PIN, see replies you publish and submit prompts for your review.</Text>
      <TextInput style={field} accessibilityLabel="Guest PIN" secureTextEntry keyboardType="number-pad" value={pin} maxLength={12} onChangeText={setPin} placeholder="Choose a 6–12 digit PIN" />
      <Button theme={theme} label="Create guest link" primary disabled={!/^\d{6,12}$/.test(pin) || action.isPending} onPress={() => action.mutate(async () => { await start({ agentId, pin }); setPin(""); })} />
    </>)}
  </ScrollView>;
}
