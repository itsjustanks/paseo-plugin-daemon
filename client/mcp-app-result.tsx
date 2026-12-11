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
function Result({ data, fg, bg }: { data: AppRow; fg: string; bg: string }) {
  const [open, setOpen] = useState(false),
    [raw, setRaw] = useState(false);
  const html = open ? inlineApp(data.result, data.uri) : null;
  return (
    <View style={{ minWidth: 0, gap: 6 }}>
      <Text style={{ color: fg, fontWeight: "600" }}>{data.name}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        <AppAction
          color={fg}
          label={open ? "Close app" : "Open app"}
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
function AppResult({
  host,
  agentId,
  item,
  theme,
}: PluginTimelineItemProps<AppRow>) {
  return (
    <Result
      key={JSON.stringify([host.id, agentId, item.data.callId, item.data.uri])}
      data={item.data}
      fg={theme.colors.foreground}
      bg={theme.colors.surface0}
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
