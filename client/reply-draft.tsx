import { useEffect, useRef, useState } from "react";
import * as sdk from "@getpaseo/plugin/client";
import { Pressable, Text } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { TYPE } from "./kit";
import { composerPredictionsSettings } from "../shared/composer-predictions";

type Suggestion = { id: string; text: string };
type Item = { type: string; pluginId?: string; kind?: string; id?: string; data?: unknown };
export function readSuggestion(item: Item): Suggestion | null | undefined {
  if (item.type === "user_message" || item.type === "assistant_message") return null;
  if (item.type !== "plugin" || item.pluginId !== "prompt-suggestions" || item.kind !== "prompt-suggestion") return undefined;
  const row = item.data as { status?: string; text?: string } | null;
  return item.id && row?.status === "ready" && typeof row.text === "string" && row.text.trim()
    ? { id: item.id, text: row.text } : null;
}
/** Public 0.20.2 slice. Handles are snapshots, so never retain one for a later write. */
export type Draft = { context: "agent" | "draft" | "new-workspace"; prompt: string; setPrompt(text: string): void };
export type ComposerAccess = (selector: { agentId: string } | { focused: true }) => readonly Draft[];
export function insertSuggestedDraft(access: ComposerAccess | undefined, agentId: string, suggestion: Suggestion): boolean {
  if (!access) return false;
  // This public accessor is installation/host scoped. No await between fresh reads and the text-only write.
  const [mine] = access({ agentId });
  const [focused] = access({ focused: true });
  if (!mine || mine !== focused || mine.context !== "agent" || mine.prompt !== "") return false;
  mine.setPrompt(suggestion.text);
  return true;
}
const { useComposers } = sdk as unknown as { useComposers?: ComposerAccess };
type Client = sdk.PluginClientContext;
type Props = { agentId: string; host: { id: string }; theme: PluginTheme };
type History = { dirty: boolean; boundary?: string; used: Set<string> };
const predictionKey = (suggestion: Suggestion) => JSON.stringify([suggestion.id, suggestion.text]);

function ReplyDraft({ client, agentId, theme, history }: Props & { client: Client; history: History }) {
  const settings = sdk.useSettings(composerPredictionsSettings);
  // The hook subscribes to edits and focus. It is only a trigger: writes use fresh scoped reads below.
  const [mine] = useComposers!({ agentId });
  const [focused] = useComposers!({ focused: true });
  const mode = settings.status === "ready" ? settings.values.mode : "off";
  const access = (client as unknown as { composers: ComposerAccess }).composers.bind(client);
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [, redraw] = useState(0);
  const current = useRef<Suggestion | null>(null);
  const alive = useRef(false);
  const observedDraft = useRef(false);

  useEffect(() => {
    alive.current = true;
    let active = true, revision = 0;
    const timeline = client.paseo.agents.ref(agentId).timeline;
    function offer(value: Suggestion | null) { current.current = value; setSuggestion(value); }
    function boundary(item: Item, hydrating = false) {
      if ((item.type === "user_message" || item.type === "assistant_message") && item.id && history.boundary !== item.id) {
        if (history.boundary !== undefined && (!hydrating || !observedDraft.current)) {
          history.dirty = false;
          observedDraft.current = false;
        }
        history.boundary = item.id;
      }
    }
    function clear() { revision++; offer(null); }
    async function refresh() {
      const check = ++revision;
      try {
        const page = await timeline.refetch({ direction: "tail", limit: 16 });
        if (!active || check !== revision) return;
        let latest: Suggestion | null = null;
        // Only the newest message establishes the boundary; replaying an unchanged page never clears suppression.
        const lastMessage = [...page.entries].reverse().find(({ item }) => item.type === "user_message" || item.type === "assistant_message");
        if (lastMessage) boundary(lastMessage.item, true);
        for (const { item } of page.entries) {
          const update = readSuggestion(item);
          if (update !== undefined) latest = update;
        }
        offer(latest);
      } catch { if (active && revision === check) offer(null); }
    }
    const unsubscribe = timeline.subscribe(({ event }) => {
      if (!active) return;
      if (event.type === "timeline") {
        boundary(event.item);
        const update = readSuggestion(event.item);
        if (update !== undefined) { revision++; offer(update); }
      } else if (["replacement", "rewind", "subscription_restored"].includes(event.type)) {
        clear(); void refresh();
      } else if (event.type === "turn_started" || event.type === "error") clear();
    });
    void Promise.resolve(unsubscribe.ready).then(() => { if (active) void refresh(); }).catch(() => { if (active) clear(); });
    return () => { active = false; alive.current = false; current.current = null; unsubscribe(); };
  }, [agentId, client, history]);

  function accept() {
    if (!alive.current || !suggestion || current.current !== suggestion || mode === "off") return;
    const key = predictionKey(suggestion);
    if (history.used.has(key)) return;
    // Any human draft observed for this prediction suppresses it even if the text is later cleared.
    const [now] = access({ agentId });
    if (now?.prompt) { observedDraft.current = true; history.dirty = true; history.used.add(key); return; }
    if (history.dirty) { history.used.add(key); return; }
    if (insertSuggestedDraft(access, agentId, suggestion)) {
      history.used.add(key);
      redraw(n => n + 1);
    }
  }
  useEffect(() => {
    const [now] = access({ agentId });
    if (now?.prompt) { observedDraft.current = true; history.dirty = true; }
    if (suggestion && history.dirty) history.used.add(predictionKey(suggestion));
    if (mode === "automatic") accept();
  }, [mine, focused, suggestion, mode]);

  // Automatic mode has no redundant above-composer button. Off/loading also renders nothing.
  if (mode !== "manual" || !suggestion || history.used.has(predictionKey(suggestion)) || mine?.prompt || mine !== focused) return null;
  return <Pressable accessibilityRole="button" accessibilityLabel={"Use suggested reply: " + suggestion.text} onPress={accept}
    style={{ minHeight: 44, maxWidth: 320, justifyContent: "center", paddingHorizontal: 10 }}>
    <Text numberOfLines={2} style={{ ...TYPE.secondary, color: theme.colors.foreground }}>{suggestion.text}</Text>
  </Pressable>;
}
export function registerReplyDraft(client: Client) {
  const host = client as unknown as { composers?: ComposerAccess; addComposerPillItem?(item: { id: string; title: string; Component: (props: Props) => React.ReactNode }): () => void };
  // Older hosts have no reliable current binding. Do not use DOM/Fiber, cross-host clients or private stores.
  if (typeof useComposers !== "function" || typeof host.composers !== "function" || !host.addComposerPillItem) return;
  const histories = new Map<string, History>();
  let installationHost: string | undefined;
  return host.addComposerPillItem({ id: "reply-draft", title: "Suggested reply", Component: props => {
    installationHost ??= props.host.id;
    if (props.host.id !== installationHost) return null;
    const key = JSON.stringify([props.host.id, props.agentId]);
    let history = histories.get(key);
    if (!history) { history = { dirty: false, used: new Set() }; histories.set(key, history); }
    return <ReplyDraft key={key} {...props} client={client} history={history} />;
  } });
}
