import * as HostUI from "@getpaseo/plugin/client/ui";
import { useRpc, type PluginAgentPanelProps } from "@getpaseo/plugin/client";
import { useMutation, useQuery } from "@tanstack/react-query";
import React, { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { guestApprove, guestCreate, guestDismiss, guestPublish, guestStatus, guestStop, guestTargets, type GuestTarget } from "../shared/guest";
import { Button, Meta, Row, SectionTitle, SPACE, TYPE } from "./kit";
import { useCopy } from "./feedback";

// Public in Paseo 0.20; older clients omit this component.
const { AgentChat } = HostUI as { AgentChat?: React.ComponentType<{ agentId: string; hostId: string; composer: false }> };

export function GuestPanel(props: PluginAgentPanelProps) {
  return <GuestChat key={props.host.id + "/" + props.agentId} {...props} />;
}

function GuestChat({ agentId, host, theme }: PluginAgentPanelProps) {
  const read = useRpc(guestStatus), start = useRpc(guestCreate), stop = useRpc(guestStop), dismiss = useRpc(guestDismiss), publish = useRpc(guestPublish);
  const approve = useRpc(guestApprove), listTargets=useRpc(guestTargets);
  const [live,setLive]=useState(false),[targets,setTargets]=useState<GuestTarget[]>([]);
  const available=useQuery({queryKey:["daemon-link",host.id,agentId,"guest-targets"],queryFn:()=>listTargets({agentId}),enabled:live,staleTime:30_000,retry:false});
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
      <Meta theme={theme}>{view.data.live ? "Live conversation shared · " : "Published replies only · "}{view.data.state} · Expires {new Date(view.data.expires!).toLocaleTimeString()}</Meta>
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
      <Text style={body}>Create a four-hour guest link for this chat. Guests sign in with the PIN, see the content you choose and submit prompts for your review. Only your approval can send a guest prompt to this chat.</Text>
      <Pressable accessibilityRole="checkbox" accessibilityState={{checked:live}} accessibilityLabel="Share live conversation" onPress={()=>{setLive(value=>!value);setTargets([]);}} style={{minHeight:44,justifyContent:"center"}}>
        <Text style={body}>{live ? "☑" : "☐"} Share live conversation</Text>
      </Pressable>
      {live && <>
        <Meta theme={theme}>Share recent user and assistant messages, including new replies. Tools, reasoning and files stay private. New subchats are never added automatically.</Meta>
        <SectionTitle theme={theme} icon="GitBranch">Include selected subchats (up to four)</SectionTitle>
        {available.isPending && <Meta theme={theme}>Looking for descendants…</Meta>}
        {available.isError && <Button theme={theme} label="Retry descendant list" onPress={()=>void available.refetch()}/>}
        {available.data?.targets.length===0 && <Meta theme={theme}>No supported descendants found. The root chat can still be shared.</Meta>}
        {available.data?.targets.map(({target,title})=>{
          const key=JSON.stringify(target),checked=targets.some(value=>JSON.stringify(value)===key),disabled=!checked && targets.length>=4;
          return <Pressable key={key} accessibilityRole="checkbox" accessibilityState={{checked,disabled}} accessibilityLabel={"Include "+title} disabled={disabled}
            onPress={()=>setTargets(previous=>checked ? previous.filter(value=>JSON.stringify(value)!==key) : [...previous,target])} style={{minHeight:44,justifyContent:"center",opacity:disabled?0.5:1}}>
            <Text numberOfLines={1} ellipsizeMode="tail" style={body}>{checked ? "☑" : "☐"} {title}</Text><Meta theme={theme}>{target.kind==="native"?"Child chat":"Provider subchat"}</Meta>
          </Pressable>;
        })}
      </>}
      <TextInput style={field} accessibilityLabel="Guest PIN" secureTextEntry keyboardType="number-pad" value={pin} maxLength={12} onChangeText={setPin} placeholder="Choose a 6–12 digit PIN" />
      <Button theme={theme} label="Create guest link" primary disabled={!/^\d{6,12}$/.test(pin) || action.isPending} onPress={() => action.mutate(async () => { await start({ agentId, pin, live, targets:live ? targets : [] }); setPin(""); })} />
    </>)}
  </ScrollView>;
}
