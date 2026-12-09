import * as HostUI from "@getpaseo/plugin/client/ui";
import { getPaseoClient, useAgent, useRpc, type PluginAgentPanelProps, type PluginClientContext } from "@getpaseo/plugin/client";
import { useMutation, useQuery } from "@tanstack/react-query";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { guestApprove, guestCreate, guestDismiss, guestPublish, guestStatus, guestStop, guestTargets, GUEST_LIFETIMES, GUEST_LIFETIME_DEFAULT, type GuestLifetime, type GuestTarget } from "../shared/guest";
import { Button, Meta, Row, SectionTitle, SPACE, TYPE } from "./kit";
import { Sheet, useCopy } from "./feedback";
import { openExternal } from "./web";
import type { PluginRpcContract, PluginTheme } from "@getpaseo/plugin";
import type { input, ZodType } from "zod";
import { sidebarSdk, type Agent, type ViewProps } from "./sidebar-sdk";
import type { Ref } from "./sidebar-hierarchy";
import { sidebarHostClient, useSidebarHostClient } from "./provider-subagents";

// Public in Paseo 0.20; older clients omit this component.
const AgentChat = "AgentChat" in HostUI
  ? (HostUI as { AgentChat: React.ComponentType<{ agentId: string; hostId: string; composer: false }> }).AgentChat
  : undefined;

const lifetimeLabels: Record<GuestLifetime, string> = {
  "1h": "1 hour",
  "4h": "4 hours",
  "24h": "24 hours",
  "until-revoked": "Until revoked",
};
const reviewLabel = "Review suggestions";
const directLabel = "Chat with agent";
type GuestSharing = "review-published" | "review-live" | "direct";
type WorkspaceGuestChoice = { id: string; title: string };
type GuestRpc = PluginClientContext["rpc"];
function useGuestOperation<I extends ZodType, O extends ZodType>(contract: PluginRpcContract<I, O>, rpc?: GuestRpc) {
  const current = useRpc(contract);
  return rpc ? (args: input<I>) => rpc(contract, args) : current;
}

export function GuestShareSheet({ workspace, workspaceName, chat, view, close }: {
  workspace: Ref<"workspace">; workspaceName: string;
  chat?: Ref<"agent">; view: ViewProps; close(): void;
}) {
  const { theme } = view;
  const hostId = workspace.hostId;
  const owner = useSidebarHostClient(hostId);
  const [selection, select] = useState<string>();
  const keyPrefix = "guest-chat:";
  const query = useMemo<Parameters<typeof sidebarSdk.useAgents>[0]>(() => {
    const belongs = (agent: Agent) => agent.ref.hostId === hostId && agent.workspace.hostId === hostId &&
      agent.workspace.id === workspace.id && (!agent.background || !!agent.parentAgent || !!agent.parentAgentId) &&
      (!chat || agent.ref.key === chat.key);
    return {
      orderBy: ["lastActivityAt", "desc"],
      where: belongs,
      groupBy: agent => belongs(agent)
        ? [{ key: keyPrefix + agent.ref.key, title: agent.title?.trim() || "Untitled chat" }] : "guest-other",
    };
  }, [hostId, workspace.id, chat?.key]);
  const groups = sidebarSdk.useAgents(query);
  const choices = groups.flatMap(group => group.key.startsWith(keyPrefix) ? group.items
    .filter(ref => ref.hostId === hostId && group.key === keyPrefix + ref.key && (!chat || ref.key === chat.key))
    .map(ref => ({ ref, title: group.title || "Untitled chat" })) : []);
  const picked = choices.length === 1 && !selection ? choices[0] : choices.find(choice => choice.ref.key === selection);
  const [validated] = useState(() => ({ workspace: workspace.key, target: chat?.key }));
  // A recycled row must not retarget an already-open owner sheet.
  if (validated.workspace !== workspace.key || validated.target !== chat?.key) return null;
  return <Sheet open title={chat ? "Share chat" : "Share workspace"} onClose={close} fallbackCloseLabel="Close sharing"
    colors={{ surface: theme.colors.surface1, border: theme.colors.border, foreground: theme.colors.foreground }}>
    {!choices.length ? <Meta theme={theme}>{chat ? "This chat is no longer available in this workspace." : "This workspace has no existing chats to share."}</Meta>
      : !picked ? <>
        <Text style={{ ...TYPE.body, color: theme.colors.foreground }}>Choose the primary chat from {workspaceName}. You can opt into other workspace chats before creating the link.</Text>
        {choices.map(choice => <Button key={choice.ref.key} theme={theme} label={choice.title}
          accessibilityLabel={"Share chat: " + choice.title} onPress={() => select(choice.ref.key)} />)}
      </> : <>
        <Text style={{ ...TYPE.body, color: theme.colors.foreground }}>{picked.title} · {workspaceName}</Text>
        {choices.length > 1 && <Button theme={theme} label="Choose another chat" onPress={() => select(undefined)} />}
        {owner ? <GuestChat key={picked.ref.key} agentId={picked.ref.id} host={{ id: hostId }} theme={theme} embedded
          primaryTitle={picked.title}
          workspaceChoices={chat ? undefined : choices.filter(choice => choice.ref.key !== picked.ref.key)
            .map(choice => ({ id: choice.ref.id, title: choice.title }))}
          rpc={(contract, args) => {
            if (sidebarHostClient(hostId) !== owner) return Promise.reject(Error("The sharing host is unavailable."));
            return owner.rpc(contract, args);
          }}
          validate={async () => {
            const current = await getPaseoClient(hostId).agents.ref(picked.ref.id).refresh();
            if (!current?.agent || current.agent.id !== picked.ref.id || current.agent.workspaceId !== workspace.id ||
                ("archivedAt" in current.agent && current.agent.archivedAt)) throw Error("This chat is no longer available in this workspace.");
          }} /> : <>
          <Meta theme={theme}>Sharing controls for this host are unavailable here. Open this chat and use /guest on its host.</Meta>
          <Button theme={theme} label="Open selected chat" onPress={() => { close(); view.navigation.openAgent(picked.ref); }} />
        </>}
      </>}
  </Sheet>;
}

export function GuestPanel(props: PluginAgentPanelProps) {
  const title = useAgent(props.agentId, agent => agent.title?.trim());
  return <GuestChat key={props.host.id + "/" + props.agentId} {...props} primaryTitle={title || undefined} />;
}

function GuestChat({ agentId, host, theme, embedded, rpc, validate, primaryTitle, workspaceChoices }: {
  agentId: string; host: { id: string }; theme: PluginTheme; embedded?: boolean; rpc?: GuestRpc; validate?: () => Promise<void>;
  primaryTitle?: string; workspaceChoices?: readonly WorkspaceGuestChoice[];
}) {
  const read = useGuestOperation(guestStatus, rpc), start = useGuestOperation(guestCreate, rpc), stop = useGuestOperation(guestStop, rpc);
  const dismiss = useGuestOperation(guestDismiss, rpc), publish = useGuestOperation(guestPublish, rpc);
  const approve = useGuestOperation(guestApprove, rpc), listTargets = useGuestOperation(guestTargets, rpc);
  const [lifetime, setLifetime] = useState<GuestLifetime>(GUEST_LIFETIME_DEFAULT);
  const mounted = useRef(false);
  const creating = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [sharing, setSharing] = useState<GuestSharing>("review-published");
  const [targets, setTargets] = useState<GuestTarget[]>([]);
  const direct = sharing === "direct";
  const live = sharing !== "review-published";
  const available=useQuery({queryKey:["daemon-link",host.id,agentId,"guest-targets"],queryFn:()=>listTargets({agentId}),enabled:live,staleTime:30_000,retry:false});
  const copy = useCopy();
  const [pin, setPin] = useState(""), [text, setText] = useState("");
  const [showChat, setShowChat] = useState(false);
  const [externalError, setExternalError] = useState(false);
  const view = useQuery({ queryKey: ["daemon-link", host.id, agentId, "guest"], queryFn: () => read({ agentId }), refetchInterval: q => q.state.data?.active ? 4000 : false, retry: false });
  const directAvailable = view.data?.directAvailable === true;
  const action = useMutation({ mutationFn: async (f: () => Promise<unknown>) => {
    await validate?.();
    if (!mounted.current) throw Error("Sharing controls are closed.");
    return f();
  }, onSettled: () => mounted.current ? view.refetch() : undefined });
  const viewerCount = view.data?.viewerCount ?? 0;
  const url = view.data?.url;
  useEffect(() => { if (url) setPin(""); }, [url]);
  const body = { ...TYPE.body, color: theme.colors.foreground };
  const field = { ...body, padding: SPACE.md, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 6 };
  const choiceStyle = (checked: boolean) => ({
    minHeight: 44, justifyContent: "center" as const, paddingHorizontal: SPACE.md, borderWidth: 1, borderRadius: 8,
    borderColor: checked ? theme.colors.accent : theme.colors.border,
    backgroundColor: checked ? theme.colors.surface2 : theme.colors.surface1,
  });
  const descendants = available.data?.targets ?? [];
  const nativeDescendants = new Set(descendants.flatMap(({ target }) => target.kind === "native" ? [target.id] : []));
  const siblings = available.isPending ? [] : (workspaceChoices ?? []).filter(choice => !nativeDescendants.has(choice.id));
  const siblingIds = new Set(siblings.map(choice => choice.id));
  const selectedTargets = targets.filter(target => target.kind !== "workspace-chat" || siblingIds.has(target.id));
  function includeTarget(target: GuestTarget, title: string, detail: string) {
    const key = JSON.stringify(target);
    const checked = selectedTargets.some(value => JSON.stringify(value) === key);
    const disabled = !checked && selectedTargets.length >= 4;
    return <Pressable key={key} accessibilityRole="checkbox" accessibilityState={{ checked, disabled }}
      accessibilityLabel={"Include " + title} disabled={disabled}
      onPress={() => setTargets(previous => {
        const valid = previous.filter(value => value.kind !== "workspace-chat" || siblingIds.has(value.id));
        return valid.some(value => JSON.stringify(value) === key)
          ? valid.filter(value => JSON.stringify(value) !== key)
          : valid.length < 4 ? [...valid, target] : valid;
      })} style={{ minHeight: 44, justifyContent: "center", opacity: disabled ? 0.5 : 1 }}>
      <Text numberOfLines={1} ellipsizeMode="tail" style={body}>{checked ? "☑" : "☐"} {title}</Text>
      <Meta theme={theme}>{detail}</Meta>
    </Pressable>;
  }
  const content = <>
    <SectionTitle theme={theme} icon="Users">Guest view</SectionTitle>
    {view.isPending && <Meta theme={theme}>Checking this chat…</Meta>}
    {view.isError && <Button theme={theme} label="Retry guest view" onPress={() => { void view.refetch(); }} />}
    {action.isError && <Text style={body}>The action failed. Check the view and retry.</Text>}
    {view.data && (view.data.active ? <>
      <Meta theme={theme}>{view.data.direct ? directLabel : reviewLabel} · Primary chat: {primaryTitle ?? "This chat"}</Meta>
      {view.data.direct && <Meta theme={theme}>Other included chats are view-only.</Meta>}
      {AgentChat && <Button theme={theme} label={showChat ? "Hide original chat" : "View original chat in Paseo"} onPress={() => setShowChat(!showChat)} />}
      {showChat && AgentChat && <View style={{ height: 400 }}><AgentChat agentId={agentId} hostId={host.id} composer={false} /></View>}
      <Meta theme={theme}>{view.data.live ? "Live conversation shared · " : "Published replies only · "}{view.data.state} · {view.data.expires ? "Expires " + new Date(view.data.expires).toLocaleString() : "Until revoked"}</Meta>
      {!url && <Meta theme={theme}>{view.data.state === "error" || view.data.state === "stopped"
        ? "The public link is unavailable. End guest access, then create a fresh link."
        : "Creating the public link. It may take a moment before visitors can connect."}</Meta>}
      {!view.data.expires && <Meta theme={theme}>This temporary link can stop working when the sharing service or host restarts.</Meta>}
      {viewerCount > 0 && <Meta theme={theme}>{viewerCount} {viewerCount === 1 ? "guest" : "guests"} visible · Counts signed-in visitors who opted into presence.</Meta>}
      <Row>{url && <>
        <Button theme={theme} label="Copy guest link" primary onPress={() => { void copy(url, "Guest link copied", { verbatim: true }); }} />
        {/^https:\/\//i.test(url) && <Button theme={theme} label="Open guest view" icon="ExternalLink"
          onPress={() => {
            setExternalError(false);
            void openExternal(url).catch(() => setExternalError(true));
          }} />}
      </>}
        <Button theme={theme} label="End guest access" disabled={action.isPending} onPress={() => action.mutate(() => stop({ agentId }))} /></Row>
      {url && <Meta theme={theme}>Open the guest view in your browser and enter its PIN. Shared pointers appear between signed-in visitors who opt in.</Meta>}
      {externalError && <Text accessibilityRole="alert" style={body}>Couldn’t open the browser. Copy the guest link and open it manually.</Text>}
      {!view.data.direct && <>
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
      </>}
    </> : <>
      <Text style={body}>Create a temporary public link for this chat. Visitors need the PIN to see what you share.</Text>
      <SectionTitle theme={theme} icon="MessageSquare">Guest access mode</SectionTitle>
      <View accessibilityRole="radiogroup" accessibilityLabel="Guest access mode" style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE.xs }}>
        <Pressable accessibilityRole="radio" accessibilityLabel={reviewLabel} aria-checked={!direct}
          onPress={() => setSharing(live ? "review-live" : "review-published")} style={choiceStyle(!direct)}>
          <Text style={body}>{reviewLabel}</Text>
        </Pressable>
        <Pressable accessibilityRole="radio" accessibilityLabel={directLabel} aria-checked={direct}
          disabled={!directAvailable} onPress={directAvailable ? () => setSharing("direct") : undefined}
          style={[choiceStyle(direct), !directAvailable && { opacity: 0.5 }]}>
          <Text style={body}>{directLabel}</Text>
        </Pressable>
      </View>
      {!directAvailable && <Meta theme={theme}>Chat with agent requires current Superpowers and Paseo 0.18.2 or later.</Meta>}
      {direct ? <Meta theme={theme}>
        {primaryTitle ? `Guests send messages to the primary chat, ${primaryTitle}.` : "Guests send messages to this primary chat."} The agent uses its existing tools and permissions. Messages count toward your usage. Other included chats are view-only.
      </Meta> : <Meta theme={theme}>{`Guests can suggest prompts. Only your approval sends a guest prompt to ${primaryTitle ?? "this chat"}.`}</Meta>}
      <Pressable accessibilityRole="checkbox" aria-checked={live} accessibilityLabel="Share live conversation"
        disabled={direct} onPress={direct ? undefined : () => { setSharing(live ? "review-published" : "review-live"); setTargets([]); }}
        style={{ minHeight: 44, justifyContent: "center" }}>
        <Text style={body}>{live ? "☑" : "☐"} Share live conversation</Text>
      </Pressable>
      {live && <>
        {direct && <Meta theme={theme}>Chat with agent requires live sharing.</Meta>}
        <Meta theme={theme}>Share recent user and assistant messages, including new replies. Tools, reasoning and files stay private. New subchats are never added automatically.</Meta>
        {AgentChat && <Button theme={theme} label={showChat ? "Hide original chat" : "View original chat in Paseo"} onPress={() => setShowChat(!showChat)} />}
        {showChat && AgentChat && <View style={{ height: 300 }}><AgentChat agentId={agentId} hostId={host.id} composer={false} /></View>}
        <Meta theme={theme}>You can include up to four additional chats in total.</Meta>
        <SectionTitle theme={theme} icon="GitBranch">Include selected subchats</SectionTitle>
        {available.isPending && <Meta theme={theme}>Looking for descendants…</Meta>}
        {available.isError && <Button theme={theme} label="Retry descendant list" onPress={()=>void available.refetch()}/>}
        {available.data?.targets.length===0 && <Meta theme={theme}>No supported descendants found. The root chat can still be shared.</Meta>}
        {descendants.map(({ target, title }) => includeTarget(target, title, target.kind === "provider" ? "Provider subchat" : "Child chat"))}
        {siblings.length > 0 && <>
          <SectionTitle theme={theme} icon="Users">Include other workspace chats</SectionTitle>
          {siblings.map(choice => includeTarget({ kind: "workspace-chat", id: choice.id }, choice.title, "Workspace chat"))}
        </>}
      </>}
      <SectionTitle theme={theme} icon="Clock">Guest link lifetime</SectionTitle>
      <View accessibilityRole="radiogroup" accessibilityLabel="Guest link lifetime" style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE.xs }}>
        {GUEST_LIFETIMES.map(option => <Pressable key={option} accessibilityRole="radio" accessibilityLabel={lifetimeLabels[option]}
          accessibilityState={{ checked: lifetime === option }} onPress={() => setLifetime(option)}
          style={choiceStyle(lifetime === option)}>
          <Text style={body}>{lifetimeLabels[option]}</Text>
        </Pressable>)}
      </View>
      <Meta theme={theme}>Until revoked has no scheduled expiry. The temporary URL can stop working when the sharing service or host restarts.</Meta>
      <TextInput style={field} accessibilityLabel="Guest PIN" secureTextEntry keyboardType="number-pad" value={pin} maxLength={12} onChangeText={setPin} placeholder="Choose a 6–12 digit PIN" />
      <Button theme={theme} label="Create guest link" primary disabled={!/^\d{6,12}$/.test(pin) || action.isPending || view.isError || (direct && !directAvailable)}
        onPress={() => {
          if (creating.current || (direct && !directAvailable)) return;
          creating.current = true;
          action.mutate(() => start({ agentId, pin, live, direct, targets: live ? selectedTargets : [], lifetime }),
            { onSettled: () => { creating.current = false; } });
        }} />
    </>)}
  </>;
  return embedded ? <View style={{ gap: SPACE.md }}>{content}</View>
    : <ScrollView contentContainerStyle={{ padding: SPACE.card, gap: SPACE.md }}>{content}</ScrollView>;
}
