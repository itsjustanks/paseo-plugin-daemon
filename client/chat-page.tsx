import React, { type ComponentType, useState } from "react";
import { Platform, ScrollView, Text, View } from "react-native";
import * as HostUI from "@getpaseo/plugin/client/ui";
import { usePaseo, useRpc, type PluginAgentPanelProps } from "@getpaseo/plugin/client";
import { useMutation, useQuery } from "@tanstack/react-query";
import { pageAuthorPrompt, prepareChatPage, readChatPage } from "../shared/chat-page";
import { Button, Meta, Row, SectionTitle, SPACE, TYPE } from "./kit";
import { DesignReviews } from "./design-reviews";
import { useCopy } from "./feedback";

const { HtmlFrame } = HostUI as { HtmlFrame?: ComponentType<{ html: string; height: number; autoHeight: { min: number; max: number }; onError(event: { type: string }): void }> };
// Older desktop and web clients still isolate the page under an opaque origin.
export function isolatedPage(html: string) {
  return '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; img-src data:; font-src data:; media-src data:; form-action \'none\'; base-uri \'none\'">' + html;
}

export function ChatPage(props: PluginAgentPanelProps) {
  return <Page key={props.host.id + "/" + props.agentId} {...props} />;
}
function Page({ agentId, host, theme }: PluginAgentPanelProps) {
  const read = useRpc(readChatPage), prepare = useRpc(prepareChatPage), paseo = usePaseo(), copy = useCopy();
  const page = useQuery({ queryKey: ["daemon-link", host.id, agentId, "chat-page"], queryFn: () => read({ agentId }), retry: false, refetchOnWindowFocus: false });
  const [source, setSource] = useState(false);
  const [failedRevision, setFailedRevision] = useState<string | null>(null);
  const author = useMutation({ mutationFn: async () => {
    const { path } = await prepare({ agentId });
    await paseo.agents.ref(agentId).send(pageAuthorPrompt(path));
  } });
  const html = page.data?.html;
  const text = { ...TYPE.body, color: theme.colors.foreground };
  return <ScrollView contentContainerStyle={{ padding: SPACE.card, gap: SPACE.md }}>
    <SectionTitle theme={theme} icon="FileText">Chat page</SectionTitle>
    <DesignReviews agentId={agentId} host={host} theme={theme} />
    {page.isPending && <Meta theme={theme}>Opening this chat’s page…</Meta>}
    {page.error && <Text style={text}>{page.error.message}</Text>}
    {html === null && <Meta theme={theme}>Keep a report, comparison or decision beside this conversation. Your agent can revise the same page as the work changes.</Meta>}
    <Row>
      {(page.data || page.isError) && <Button theme={theme} primary label={page.isError ? "Ask agent to repair page" : html === null ? "Ask agent to create page" : "Ask agent to update page"} disabled={author.isPending} onPress={() => author.mutate()} />}
      <Button theme={theme} label="Refresh page" disabled={page.isFetching} onPress={() => { void page.refetch(); }} />
      {page.data && <Button theme={theme} label="Copy page path" onPress={() => { void copy(page.data.path, "Page path copied", { verbatim: true }); }} />}
      {typeof html === "string" && <Button theme={theme} label={source ? "Preview" : "Source"} onPress={() => setSource(!source)} />}
    </Row>
    {author.isSuccess && <Meta theme={theme}>Request sent. Refresh after the agent saves the page.</Meta>}
    {author.error && <Text style={text}>{author.error.message}</Text>}
    {typeof html === "string" && (source ? <Text selectable style={text}>{html}</Text>
      : HtmlFrame ? <>
        <HtmlFrame key={page.data?.revision} html={html} height={360} autoHeight={{ min: 160, max: 760 }}
          onError={event => { if (event.type === "load" || event.type === "script") setFailedRevision(page.data?.revision ?? null); }} />
        {failedRevision && failedRevision === page.data?.revision && <Meta theme={theme}>The preview reported an error. Open Source to inspect the page or ask the agent to update it.</Meta>}
      </>
      : Platform.OS === "web" ? <View>{React.createElement("iframe", { title: "Chat page", sandbox: "allow-scripts", referrerPolicy: "no-referrer", srcDoc: isolatedPage(html), style: { width: "100%", height: 580, border: 0 } })}</View>
      : <Meta theme={theme}>Use the Generative UI companion in the chat, or open Source here. This client does not provide an HTML frame.</Meta>)}
  </ScrollView>;
}
