import React, { useState } from "react";
import { Text, View } from "react-native";
import type {
  PluginClientContext,
  PluginTimelineItemProps,
} from "@getpaseo/plugin/client";
import {
  appRowSchema,
  inlineApp,
  transformMcpApp,
  type AppRow,
} from "../shared/mcp-app-timeline";
import { AppAction, AppFrame, McpAppFrame } from "./mcp-app-frame";
import { ChatAppReference } from "./connectors/chat-app-reference";

function Result(props: PluginTimelineItemProps<AppRow>) {
  const {
    item: { data },
    theme,
  } = props;
  const fg = theme.colors.foreground,
    bg = theme.colors.surface0;
  const embedded = inlineApp(data.result, data.uri);
  const [open, setOpen] = useState(Boolean(embedded)),
    [raw, setRaw] = useState(false);
  const html = open ? embedded : null;
  return (
    <View style={{ minWidth: 0, gap: 6 }}>
      <Text style={{ color: fg, fontWeight: "600" }}>{data.name}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        <AppAction
          color={fg}
          label={
            open ? "Hide app" : embedded ? "Show app" : "Find connector app"
          }
          press={() => setOpen(!open)}
        />
        <AppAction
          color={fg}
          label={raw ? "Hide tool details" : "Show tool details"}
          press={() => setRaw(!raw)}
        />
      </View>
      {html && (
        <McpAppFrame
          html={html}
          label={data.name}
          foreground={fg}
          background={bg}
          snapshot={data}
        />
      )}
      {open && !embedded && <ChatAppReference {...props} />}
      {raw && (
        <Text selectable style={{ color: fg }}>
          {JSON.stringify(
            { arguments: data.input, result: data.result },
            null,
            2,
          )}
        </Text>
      )}
    </View>
  );
}
function AppResult(props: PluginTimelineItemProps<AppRow>) {
  const { host, agentId, item } = props;
  return (
    <Result
      key={JSON.stringify([host.id, agentId, item.data.callId, item.data.uri])}
      {...props}
    />
  );
}
export function registerMcpAppResults(client: PluginClientContext) {
  if (
    !AppFrame ||
    !client.addTimelineRenderer ||
    !client.addTimelineTransformer
  )
    return () => {};
  const remove = client.addTimelineRenderer({
    kind: "mcp-app-result",
    version: 1,
    schema: appRowSchema,
    Component: AppResult,
  });
  try {
    const stop = client.addTimelineTransformer({
      id: "mcp-app-result",
      query: { itemType: "tool_call" },
      transform: transformMcpApp,
    });
    return () => {
      void stop();
      void remove();
    };
  } catch {
    void remove();
    return () => {};
  }
}
