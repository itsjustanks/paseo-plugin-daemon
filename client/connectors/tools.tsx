import { ConnectorApp } from "./mcp-app";
/** Cached MCP tool lists, shared by the composer chip and the surface. */
import { useRpc } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { mcpTools, mcpToolsCached, type McpServerTools, type McpToolInventoryEntry, type McpTool, type McpToolsReport } from "../../shared/connectors/contracts";
import { clockTime, failureStreak } from "../../shared/connectors/schedule";
import { useChipFace } from "./attention-store";
import { cachedReadInterval, type CachedRead } from "./health";
import { Button, Card, Disclosure, ErrorText, Facts, Field, Loading, Row, Section, useTokens, type Status } from "./ui";

export const TOOLS_QUERY_KEY = ["paseo-mcp", "tools"] as const;

/**
 * Reads the host's last known tool lists. The host refreshes on its own timer,
 * so this is a cheap read that never waits on a listing: on a fresh host the
 * host starts one and answers `checking`, and this reads again every few
 * seconds until the lists are in (see useHealth). `refetch` always asks: it
 * backs the Refresh button.
 */
export function useTools() {
  const callCached = useRpc(mcpToolsCached);
  const callTools = useRpc(mcpTools);
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: TOOLS_QUERY_KEY,
    queryFn: async (): Promise<CachedRead<McpToolsReport>> => {
      const cached = await callCached({});
      if (!cached.report && cached.checking === undefined) return { report: await callTools({}), checking: false };
      return { report: cached.report, checking: cached.checking ?? false };
    },
    staleTime: 5 * 60_000,
    // Only while a chip or panel is mounted; slower after failures.
    refetchInterval: (query) => cachedReadInterval(query.state.data, failureStreak(query), 5 * 60_000, 30 * 60_000),
    retry: false,
  });
  const fresh = useQuery({
    queryKey: [...TOOLS_QUERY_KEY, "fresh"],
    queryFn: () => callTools({}),
    enabled: false,
    retry: false,
  });
  const refetch = useCallback(async () => {
    const result = await fresh.refetch();
    if (result.data) queryClient.setQueryData<CachedRead<McpToolsReport>>(TOOLS_QUERY_KEY, { report: result.data, checking: false });
    return result;
  }, [fresh, queryClient]);
  const read = query.data;
  return {
    data: read?.report ?? undefined,
    error: query.error ?? fresh.error,
    isFetching: query.isFetching || fresh.isFetching || Boolean(read?.checking && !read.report),
    refetch,
  };
}

export function toolsStatus(kind: McpServerTools["kind"]): Status {
  if (kind === "listed") return "ok";
  if (kind === "unavailable") return "attention";
  return "neutral";
}

/** The trailing word for a server's tools state: a count when known, otherwise why not. */
export function toolsWord(entry: McpServerTools): string {
  switch (entry.kind) {
    case "listed":
      return `${entry.tools.length} ${entry.tools.length === 1 ? "tool" : "tools"}${entry.stale ? ` (as of ${clockTime(entry.stale.asOf)})` : ""}`;
    case "auth-required":
      return "sign in to list";
    case "stdio":
      return "listed while it runs";
    default:
      return "not listed";
  }
}

export function matchToolNames(tools: readonly McpTool[], query: string): McpTool[] {
  const needle = query.trim().toLowerCase();
  return tools.filter(tool => tool.name.toLowerCase().includes(needle));
}

/** A name is not a key: settings at different scopes can reuse it. */
export function exactToolListings(
  inventory: readonly McpToolInventoryEntry[] | undefined,
  configured: readonly { name: string; listingKey?: string }[],
) {
  const byKey = new Map(inventory?.map(entry => [entry.listingKey, entry]));
  const nameCounts = new Map<string, number>();
  for (const entry of inventory ?? []) nameCounts.set(entry.name, (nameCounts.get(entry.name) ?? 0) + 1);
  const entries = new Map<string, McpToolInventoryEntry>();
  const unambiguous = new Set<string>();
  for (const entry of configured) {
    const exact = entry.listingKey && byKey.get(entry.listingKey);
    if (!exact || exact.name !== entry.name) continue;
    entries.set(entry.name, exact);
    if (nameCounts.get(entry.name) === 1) unambiguous.add(entry.name);
  }
  return { entries, unambiguous };
}

export function ScopedToolListing({ name, entry, appsEnabled = true }: { name: string; entry?: McpToolInventoryEntry; appsEnabled?: boolean }) {
  const t = useTokens();
  return <Disclosure title={`Advertised tools · ${name}`}>
    {entry ? <ServerTools entry={entry} plain appsEnabled={appsEnabled} /> : <Text style={t.text.caption}>Tool list unknown for this configuration.</Text>}
  </Disclosure>;
}

export function ConnectedToolsInventory({ read }: { read: ReturnType<typeof useTools> }) {
  const [query, setQuery] = useState("");
  const t = useTokens();
  const searching = Boolean(query.trim());
  const entries = read.data?.inventory ?? read.data?.servers.map(entry => ({
    ...entry, id: entry.name, scope: undefined, source: undefined,
  })) ?? [];
  const visible = entries.flatMap((entry) => {
    if (!searching) return [entry];
    if (entry.kind !== "listed") return [];
    const tools = matchToolNames(entry.tools, query);
    return tools.length ? [{ ...entry, tools }] : [];
  });
  return (
    <Section title="Advertised MCP tools"
      trailing={<Button label="Refresh tools" variant="ghost" loading={read.isFetching} onPress={() => void read.refetch()} />}>
      <Text style={t.text.caption}>
        Tools are listed when a connector answers this host. A host listing does not verify what a running chat can use.
      </Text>
      {entries.length > 0 && <Field label="Search tool names" placeholder="e.g. search" value={query} onChangeText={setQuery} />}
      {read.error && <ErrorText>{read.data ? "Couldn’t refresh tools. Showing the previous report." : "Couldn’t load tool lists. Try Refresh tools."}</ErrorText>}
      {!read.data && !read.error && (read.isFetching
        ? <Loading label="Checking advertised tools…" />
        : <Text style={t.text.caption}>Tool lists are unavailable. Try Refresh tools.</Text>)}
      {read.data && entries.length === 0 && <Text style={t.text.caption}>No MCP connectors were found to list.</Text>}
      {searching && entries.length > 0 && visible.length === 0 && <Text style={t.text.caption}>No advertised tool names match your search.</Text>}
      {visible.map((entry) => (
        <Card key={entry.id}>
          <Text style={t.text.bodyStrong}>{entry.name}</Text>
          <Text style={t.text.caption}>{entry.scope === "user" ? "User settings" : entry.scope === "local"
            ? "Project-local settings" : entry.scope === "project" ? "Project settings" : "Scope unavailable"}
            {entry.source ? ` · ${entry.source}` : ""}
          </Text>
          <ServerTools entry={entry} plain={searching} />
        </Card>
      ))}
    </Section>
  );
}

// ------------------------------------------------------------------- rows

/**
 * One tool. The row is slotted so a per-tool control (allow / deny / ask) can
 * take the `trailing` slot later without the layout moving; `control` is that
 * slot, empty for now. Description text is server-controlled and already
 * flattened to one capped line on the host; `numberOfLines` keeps it there.
 */
export function ToolRow({ tool, first, control }: { tool: McpTool; first?: boolean; control?: React.ReactNode }) {
  const t = useTokens();
  const args = tool.takesArguments
    ? tool.arguments.map((name) => (tool.required.includes(name) ? `${name}*` : name)).join(", ")
    : "";
  return (
    <Row
      first={first}
      title={
        <View style={{ flexDirection: "row", alignItems: "center", gap: t.space.sm, minWidth: 0 }}>
          <Text numberOfLines={1} style={[t.text.mono, { color: t.color.fg, flexShrink: 1 }]}>
            {tool.name}
          </Text>
          {tool.title && tool.title !== tool.name ? (
            <Text numberOfLines={1} style={[t.text.caption, { flexShrink: 1 }]}>
              {tool.title}
            </Text>
          ) : null}
        </View>
      }
      subtitle={tool.description || undefined}
      meta={
        <Facts
          items={[
            tool.takesArguments ? { value: `arguments: ${args}` } : { value: "no arguments" },
          ]}
        />
      }
      trailing={control}
    />
  );
}

/** A server's tool list, or the honest reason there is none. */
/** `plain` (0.19.0, a connector's page): just the list, no version line and no fold-out of its own; it already sits in one. */
export function ServerTools({ entry, open = false, plain = false, appsEnabled = true }: { entry: McpServerTools; open?: boolean; plain?: boolean; appsEnabled?: boolean }) {
  const t = useTokens();
  const info = entry.serverInfo ? `${entry.serverInfo.name}${entry.serverInfo.version ? ` ${entry.serverInfo.version}` : ""}` : "";
  const facts = plain ? null : (
    <Facts
      items={[
        info ? { value: info } : null,
        entry.protocolVersion ? { value: `protocol ${entry.protocolVersion}` } : null,
      ]}
    />
  );
  if (entry.kind !== "listed") {
    return (
      <View style={{ gap: t.space.xs }}>
        <Text style={t.text.caption}>{reasonText(entry)}</Text>
        {facts}
      </View>
    );
  }
  if (entry.tools.length === 0) {
    return (
      <View style={{ gap: t.space.xs }}>
        <Text style={t.text.caption}>The connector answered and listed no tools.</Text>
        {facts}
      </View>
    );
  }
  const listingKey = "listingKey" in entry && typeof entry.listingKey === "string" ? entry.listingKey : undefined;
  const rows = entry.tools.map((tool, index) => <View key={tool.name}>
    <ToolRow tool={tool} first={index === 0} />
    {appsEnabled && listingKey && tool.appUri && !entry.stale && <ConnectorApp key={JSON.stringify([listingKey,tool.name,tool.appUri])}
      name={entry.name} source={{listingKey,tool:tool.name,uri:tool.appUri}} />}
  </View>);
  return (
    <View style={{ gap: t.space.sm }}>
      {facts}
      {entry.stale ? (
        <Text style={t.text.caption}>
          {entry.stale.restored
            ? `This list is from ${clockTime(entry.stale.asOf)}, ${entry.stale.reason}. It is replaced once the connector answers again.`
            : `This list is from ${clockTime(entry.stale.asOf)}; the latest ask did not get an answer (${entry.stale.reason}). It is kept until the connector answers again.`}
        </Text>
      ) : null}
      {plain ? (
        <Card level={2} padded={false}>
          {rows}
        </Card>
      ) : (
        <Disclosure title={toolsWord(entry)} open={open}>
          <Card level={2} padded={false}>
            {rows}
          </Card>
        </Disclosure>
      )}
    </View>
  );
}

function reasonText(entry: McpServerTools): string {
  switch (entry.kind) {
    case "auth-required":
      return "This connector lists its tools once you've signed in. Choose Connect under Sign-in; the list then appears in the AI app.";
    case "stdio":
      return "This connector is a program on this computer that starts only while an assistant uses it, so its tools are listed then. Nothing is listed here rather than guessed.";
    default:
      return `Tools could not be listed: ${entry.note || "the connector gave no answer"}.`;
  }
}
