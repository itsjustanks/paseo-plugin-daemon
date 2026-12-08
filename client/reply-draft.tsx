import { useEffect, useState } from "react";
import * as sdk from "@getpaseo/plugin/client";
import { Pressable, Text } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { TYPE } from "./kit";

type Suggestion = { id: string; text: string };
type Item = {
  type: string;
  pluginId?: string;
  kind?: string;
  id?: string;
  data?: unknown;
};
export function readSuggestion(item: Item): Suggestion | null | undefined {
  if (item.type === "user_message" || item.type === "assistant_message")
    return null;
  if (
    item.type !== "plugin" ||
    item.pluginId !== "prompt-suggestions" ||
    item.kind !== "prompt-suggestion"
  )
    return undefined;
  const row = item.data as { status?: string; text?: string } | null;
  return item.id &&
    row?.status === "ready" &&
    typeof row.text === "string" &&
    row.text.trim()
    ? { id: item.id, text: row.text }
    : null;
}
type Draft = {
  prompt: string;
  setPrompt(text: string): void;
  focus(): Promise<void>;
};
const { useComposers } = sdk as unknown as {
  useComposers?: (selector: { agentId: string }) => readonly Draft[];
};
type Client = sdk.PluginClientContext;
type Props = { agentId: string; theme: PluginTheme };
function ReplyDraft({ client, agentId, theme }: Props & { client: Client }) {
  const [composer] = useComposers!({ agentId });
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null),
    [accepted, accept] = useState("");
  useEffect(() => {
    let alive = true,
      revision = 0;
    const timeline = client.paseo.agents.ref(agentId).timeline;
    function clear() {
      revision++;
      setSuggestion(null);
    }
    async function refresh() {
      const check = ++revision;
      try {
        const page = await timeline.refetch({ direction: "tail", limit: 16 });
        if (!alive || check !== revision) return;
        let latest: Suggestion | null = null;
        for (const { item } of page.entries) {
          const update = readSuggestion(item);
          if (update !== undefined) latest = update;
        }
        setSuggestion(latest);
      } catch {
        if (alive && revision === check) setSuggestion(null);
      }
    }
    const unsubscribe = timeline.subscribe(({ event }) => {
      if (!alive) return;
      if (event.type === "timeline") {
        const update = readSuggestion(event.item);
        if (update !== undefined) {
          revision++;
          setSuggestion(update);
        }
      } else if (
        ["replacement", "rewind", "subscription_restored"].includes(event.type)
      ) {
        clear();
        void refresh();
      } else if (event.type === "turn_started" || event.type === "error")
        clear();
    });
    void Promise.resolve(unsubscribe.ready)
      .then(() => {
        if (alive) void refresh();
      })
      .catch(() => {
        if (alive) clear();
      });
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [agentId, client]);
  if (!composer || composer.prompt || !suggestion || accepted === suggestion.id)
    return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={"Use suggested reply: " + suggestion.text}
      onPress={() => {
        if (composer.prompt) return;
        composer.setPrompt(suggestion.text);
        accept(suggestion.id);
        void composer.focus().catch(() => undefined);
      }}
      style={{
        minHeight: 44,
        maxWidth: 320,
        justifyContent: "center",
        paddingHorizontal: 10,
      }}
    >
      <Text
        numberOfLines={2}
        style={{ ...TYPE.secondary, color: theme.colors.foreground }}
      >
        {suggestion.text}
      </Text>
    </Pressable>
  );
}
export function registerReplyDraft(client: Client) {
  const host = client as unknown as {
    addComposerPillItem?(item: {
      id: string;
      title: string;
      Component: (props: Props) => React.ReactNode;
    }): () => void;
  };
  if (!useComposers || !host.addComposerPillItem) return;
  return host.addComposerPillItem({
    id: "reply-draft",
    title: "Suggested reply",
    Component: (props) => (
      <ReplyDraft key={props.agentId} {...props} client={client} />
    ),
  });
}
