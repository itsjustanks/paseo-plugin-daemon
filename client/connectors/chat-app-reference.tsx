import React from "react";
import { Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import {
  useAgent,
  useRpc,
  type PluginTimelineItemProps,
} from "@getpaseo/plugin/client";
import {
  mcpAgentServers,
  mcpToolsCached,
} from "../../shared/connectors/contracts";
import { currentAppSource, type AppRow } from "../../shared/mcp-app-timeline";
import { ConnectorApp } from "./mcp-app";
import { TokensProvider, useUi, Button } from "./ui";

export function ChatAppReference({
  item,
  agentId,
  host,
  theme,
  layout,
}: PluginTimelineItemProps<AppRow>) {
  const tokens = useUi(theme, layout.compact);
  const chat = useAgent(agentId, (a) => ({
    workspace: a.workspaceId,
    provider: a.provider,
  }));
  const servers = useRpc(mcpAgentServers),
    inventory = useRpc(mcpToolsCached);
  const { name, uri } = item.data;
  const source = useQuery({
    queryKey: [
      "daemon-link",
      host.id,
      agentId,
      chat?.workspace,
      chat?.provider,
      "app-source",
      name,
      uri,
    ],
    enabled: Boolean(chat?.workspace && chat.provider),
    retry: false,
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const [config, listings] = await Promise.all([
        servers({
          workspaceId: chat!.workspace!,
          providerId: chat!.provider,
          agentId,
        }),
        inventory({}),
      ]);
      return listings.report && !listings.report.stale
        ? (currentAppSource(
            name,
            uri,
            config.servers,
            listings.report.inventory ?? [],
          ) ?? null)
        : null;
    },
  });
  return (
    <TokensProvider value={tokens}>
      <View style={{ gap: tokens.space.sm }}>
        {source.isFetching ? (
          <Text style={tokens.text.caption}>
            Looking up this chat’s connector…
          </Text>
        ) : !source.isError && source.data ? (
          <>
            <Text style={tokens.text.bodyStrong}>
              {source.data.name} · {source.data.scope} connector
            </Text>
            <Text style={tokens.text.caption}>
              Open a fresh view using this connection. Previous arguments and
              results stay in chat.
            </Text>
            <ConnectorApp
              key={source.data.source.listingKey}
              source={source.data.source}
              name={source.data.name}
            />
          </>
        ) : (
          <>
            <Text style={tokens.text.caption}>
              No verified app for this chat’s current connector. Check its
              advertised tools in Connectors.
            </Text>
            {chat?.workspace && chat.provider && (
              <Button
                variant="ghost"
                label="Check connector again"
                onPress={() => void source.refetch()}
              />
            )}
          </>
        )}
      </View>
    </TokensProvider>
  );
}
