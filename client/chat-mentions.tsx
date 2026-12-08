import { useEffect, useRef, useState, type ComponentType } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import * as sdk from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { chatMentionSearch, chatMentionResolve } from "../shared/chat-mentions";
import { Sheet } from "./feedback";
import { Button, SPACE, TYPE } from "./kit";
import {
  attachChatReference,
  threadMarker,
  type MentionComposer,
  type MentionMarker,
} from "./chat-mentions-state";

type Access = (
  selector: { focused: true } | { agentId: string }
) => readonly MentionComposer[];
type Client = sdk.PluginClientContext & {
  composers?: Access;
  addComposerItem?: (item: {
    id: string;
    Component: ComponentType<Props>;
  }) => () => void;
};
type Props = { theme: PluginTheme; host: { id: string } };
type Hooks = {
  useComposer?: () => MentionComposer;
  useComposers?: (selector: { focused: true }) => readonly MentionComposer[];
};
type Picker = {
  mode: "typed" | "manual";
  origin: MentionComposer;
  marker: MentionMarker | null;
  query: string;
};
type Row = { id: string; title: string; workspace?: string };
const hooks = sdk as unknown as Hooks;
const registrations = new WeakMap<object, () => void>();

function ChatMentions({
  client,
  theme,
  isActive,
}: Props & { client: Client; isActive: () => boolean }) {
  const composer = hooks.useComposer!(),
    [focused] = hooks.useComposers!({ focused: true });
  const search = sdk.useRpc(chatMentionSearch),
    resolve = sdk.useRpc(chatMentionResolve);
  const [picker, setPicker] = useState<Picker | null>(null),
    [rows, setRows] = useState<Row[]>([]),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  const [incomplete, setIncomplete] = useState(false);
  const [message, setMessage] = useState("");
  const latest = useRef(composer),
    current = useRef(picker),
    alive = useRef(true),
    busy = useRef(false),
    dismissed = useRef<string | null>(null),
    request = useRef(0);
  latest.current = composer;
  current.current = picker;
  const read = () => {
    try {
      return client.composers!({ focused: true })[0];
    } catch {
      return undefined;
    }
  };
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      request.current++;
    };
  }, []);
  useEffect(() => {
    if (composer !== focused || composer.context !== "agent") {
      setPicker(null);
      return;
    }
    const marker = threadMarker(composer.prompt);
    setPicker((previous) => {
      if (previous?.mode === "manual")
        return previous.origin === composer ? previous : null;
      if (!marker || dismissed.current === composer.prompt) return null;
      if (previous?.origin === composer) return previous;
      return { mode: "typed", origin: composer, marker, query: marker.query };
    });
  }, [composer, focused]);
  useEffect(() => {
    const ticket = ++request.current;
    setRows([]);
    setIncomplete(false);
    setError("");
    if (!picker) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const timer = setTimeout(() => {
      void search({ query: picker.query })
        .then((result) => {
          if (
            alive.current &&
            ticket === request.current &&
            read() === picker.origin
          ) {
            setRows(result.items);
            setIncomplete("incomplete" in result && result.incomplete === true);
          }
        })
        .catch(() => {
          if (alive.current && ticket === request.current)
            setError("Couldn’t search chats. Close and try again.");
        })
        .finally(() => {
          if (alive.current && ticket === request.current) setLoading(false);
        });
    }, 180);
    return () => clearTimeout(timer);
  }, [picker, search]);
  const close = () => {
    request.current++;
    dismissed.current = latest.current.prompt;
    setPicker(null);
    setError("");
  };
  async function choose(row: Row, selection: Picker | null) {
    if (
      !isActive() ||
      !selection ||
      current.current !== selection ||
      busy.current ||
      read() !== selection.origin
    )
      return;
    try {
      if (client.composers!({ agentId: row.id })[0] === selection.origin) {
        setError("You’re already in this chat");
        return;
      }
    } catch {
      setError("Couldn’t check the chat destination. Reopen the picker.");
      return;
    }
    busy.current = true;
    setError("");
    const ticket = request.current;
    try {
      const result = await resolve({ id: row.id });
      if (
        !isActive() ||
        !alive.current ||
        ticket !== request.current ||
        current.current !== selection ||
        latest.current !== selection.origin
      )
        return;
      const outcome = attachChatReference(
        read,
        selection.origin,
        result.item,
        selection.marker
      );
      if (outcome === "stale") {
        setError("Composer changed. Reopen the chat picker.");
        return;
      }
      dismissed.current = latest.current.prompt;
      setPicker(null);
      setMessage(
        outcome === "duplicate"
          ? "This chat is already attached."
          : "Chat reference attached. Review the draft before sending."
      );
    } catch {
      if (alive.current && ticket === request.current)
        setError("Couldn’t attach this chat. Your draft is unchanged.");
    } finally {
      busy.current = false;
    }
  }
  const content = (
    <View style={{ gap: SPACE.sm }}>
      {picker?.mode === "manual" && (
        <TextInput
          accessibilityLabel="Search chats to mention"
          autoFocus
          value={picker.query}
          maxLength={200}
          onChangeText={(query) =>
            setPicker((previous) => (previous ? { ...previous, query } : null))
          }
          placeholder="Search by title or agent ID"
          autoCorrect={false}
          autoCapitalize="none"
          style={{
            minHeight: 44,
            borderWidth: 1,
            borderColor: theme.colors.border,
            color: theme.colors.foreground,
            paddingHorizontal: SPACE.sm,
          }}
        />
      )}
      {loading && (
        <Text
          accessibilityLiveRegion="polite"
          style={{ ...TYPE.secondary, color: theme.colors.foregroundMuted }}
        >
          Searching chats…
        </Text>
      )}
      {!!error && (
        <Text
          accessibilityRole="alert"
          style={{ ...TYPE.secondary, color: theme.colors.statusDanger }}
        >
          {error}
        </Text>
      )}
      {!loading && !error && !rows.length && (
        <Text
          style={{ ...TYPE.secondary, color: theme.colors.foregroundMuted }}
        >
          No matching chats.
        </Text>
      )}
      {incomplete && !loading && !error && (
        <Text
          style={{ ...TYPE.secondary, color: theme.colors.foregroundMuted }}
        >
          Search shows recent chats. Enter the exact chat ID to find an older
          chat.
        </Text>
      )}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={{ maxHeight: 240 }}
      >
        {rows.map((row) => (
          <Pressable
            key={row.id}
            accessibilityRole="button"
            accessibilityLabel={`Attach chat: ${row.title}`}
            onPress={() => void choose(row, picker)}
            {...{
              onKeyDown: (event: any) => {
                if (event.key === " ") {
                  event.preventDefault();
                  void choose(row, picker);
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  close();
                }
              },
            }}
            style={({ pressed }) => ({
              minHeight: 44,
              padding: SPACE.sm,
              backgroundColor: pressed ? theme.colors.surface2 : "transparent",
            })}
          >
            <Text style={{ ...TYPE.body, color: theme.colors.foreground }}>
              {row.title}
            </Text>
            {row.workspace && (
              <Text
                style={{
                  ...TYPE.secondary,
                  color: theme.colors.foregroundMuted,
                }}
              >
                {row.workspace}
              </Text>
            )}
          </Pressable>
        ))}
      </ScrollView>
      <Button theme={theme} label="Cancel chat reference" onPress={close} />
    </View>
  );
  if (composer.context !== "agent") return null;
  return (
    <View style={{ gap: SPACE.xs }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Mention a chat"
        onPress={() => {
          const origin = read();
          if (origin !== latest.current) return;
          dismissed.current = null;
          setMessage("");
          setPicker({ mode: "manual", origin, marker: null, query: "" });
        }}
        style={{
          minWidth: 44,
          minHeight: 44,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <Text style={{ fontSize: 20, color: theme.colors.foreground }}>@</Text>
      </Pressable>
      {!!message && (
        <Text
          accessibilityLiveRegion="polite"
          style={{ ...TYPE.secondary, color: theme.colors.foregroundMuted }}
        >
          {message}
        </Text>
      )}
      {picker?.mode === "typed" && content}
      <Sheet
        open={picker?.mode === "manual"}
        title="Mention a chat"
        onClose={close}
        colors={{
          surface: theme.colors.surface1,
          border: theme.colors.border,
          foreground: theme.colors.foreground,
        }}
      >
        {content}
      </Sheet>
    </View>
  );
}

/** Parent registers the real `hosts` attachment source before this contribution. */
export function registerChatMentionComposer(
  input: sdk.PluginClientContext
): (() => void) | undefined {
  const client = input as Client;
  if (registrations.has(client)) return registrations.get(client);
  if (
    typeof hooks.useComposer !== "function" ||
    typeof hooks.useComposers !== "function" ||
    typeof client.composers !== "function" ||
    typeof client.addComposerItem !== "function"
  )
    return;
  let disposed = false;
  const stop = client.addComposerItem({
    id: "chat-mentions",
    Component: (props) => (
      <ChatMentions
        key={props.host.id}
        {...props}
        client={client}
        isActive={() => !disposed}
      />
    ),
  });
  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    registrations.delete(client);
    stop();
  };
  registrations.set(client, cleanup);
  return cleanup;
}
