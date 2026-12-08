import { useMemo, useState, useRef } from "react";
import { Pressable, Text, View } from "react-native";
import type { PaseoApi } from "@getpaseo/client";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { useOptionalPaseo } from "./ask";
import { Button, Meta, Row, SPACE, TYPE } from "./kit";
import { searchTree, workspaceTree, type TreeItem } from "./workspace-tree-model";

import { ResourceToolbar } from "./resource-table";
import { treeIndent } from "./design";
import { WorkspaceSkillFinder } from "./workspace-skill-finder";

const PAGE = 8;
type Page<T> = { entries: T[]; pageInfo: { hasMore: boolean; nextCursor?: string | null } };
async function pages<T>(read: (cursor?: string) => Promise<Page<T>>) {
  const entries: T[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  for (;;) {
    const page = await read(cursor);
    entries.push(...page.entries);
    if (!page.pageInfo.hasMore) return entries;
    const next = page.pageInfo.nextCursor;
    if (!next || seen.has(next)) throw new Error("The host returned an invalid page cursor.");
    seen.add(next);
    cursor = next;
  }
}

export async function listConnectorWorkspaces(api: PaseoApi) {
  const rows = await pages(cursor => api.workspaces.list({ page: { cursor, limit: 200 } }));
  return rows.filter(row => !("background" in row && row.background) && !row.archivingAt)
    .map(row => ({ id: row.id, name: row.title || row.name, projectId: row.projectId, directory: row.workspaceDirectory || row.projectRootPath }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function loadWorkspaceTree(api: PaseoApi, hostId: string) {
  const [projects, workspaces, agents] = await Promise.all([
    api.projects.list(),
    pages(cursor => api.workspaces.list({ page: { cursor, limit: 200 } })),
    pages(cursor => api.agents.list({ filter: { includeArchived: false }, page: { cursor, limit: 100 } })),
  ]);
  return workspaceTree(projects.projects, workspaces, agents.map(entry => entry.agent), hostId);
}

type Props = Pick<PluginSurfaceProps, "theme" | "host" | "navigation">;
export function WorkspaceTree({ theme, host, navigation }: Props) {
  const api = useOptionalPaseo();
  const tree = useQuery({ queryKey: ["tools-workspace-tree", host.id], queryFn: () => loadWorkspaceTree(api!, host.id), enabled: !!api, retry: false });
  const [expanded, setExpanded] = useState(new Set<string>());
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [limits, setLimits] = useState<Record<string, number>>({});
  const [skillWorkspace, setSkillWorkspace] = useState<string | null>(null);
  const searching = Boolean(query.trim());
  const results = useMemo(() => tree.data && searching ? searchTree(tree.data, query) : tree.data?.get(null) ?? [], [tree.data, searching, query]);
  const creating = useRef(false);
  if (!api) return <Meta theme={theme}>Workspace navigation is unavailable on this client.</Meta>;

  async function newChild(item: TreeItem) {
    const chat = item.chat;
    if (!api || !chat?.workspaceId || !chat.model || !navigation?.openAgent || creating.current) return;
    creating.current = true;
    setPending(true);
    setNotice("");
    try {
      const child = await api.workspaces.ref(chat.workspaceId).agents.create({
        parent: chat.id, config: { provider: chat.provider + "/" + chat.model },
      });
      navigation.openAgent({ agentId: child.id, serverId: host.id });
    } catch {
      setNotice("Could not confirm that the subthread opened. Refresh the tree before trying again.");
    } finally {
      await tree.refetch();
      creating.current = false;
      setPending(false);
    }
  }

  function page(items: TreeItem[], key: string, depth: number): React.ReactNode {
    const limit = limits[key] ?? PAGE;
    return <>{items.slice(0, limit).map(item => renderRow(item, depth))}
      {items.length > limit && <Button theme={theme} label={`Show ${Math.min(PAGE, items.length - limit)} more (${items.length - limit} left)`} onPress={() => setLimits(old => ({ ...old, [key]: limit + PAGE }))} />}
    </>;
  }
  function reveal(item: TreeItem) {
    const children = tree.data;
    if (!children) return;
    const byKey = new Map([...children.values()].flat().map(row => [row.key, row]));
    const visible = new Set(expanded);
    const nextLimits = { ...limits };
    let row: TreeItem | undefined = item;
    while (row) {
      visible.add(row.key);
      const siblings = children.get(row.parent) ?? [];
      const key = row.parent ?? "roots";
      nextLimits[key] = Math.max(nextLimits[key] ?? PAGE, siblings.indexOf(row) + 1);
      row = row.parent ? byKey.get(row.parent) : undefined;
    }
    setQuery("");
    setExpanded(visible);
    setLimits(nextLimits);
  }
  function renderRow(item: TreeItem, depth: number): React.ReactNode {
    const nodes = tree.data?.get(item.key) ?? [];
    const open = expanded.has(item.key);
    const icon = item.kind === "chat" ? "Chat" : item.kind === "workspace" ? "Workspace" : "Project";
    return <View key={item.key}>
      <View style={{ marginLeft: treeIndent(depth), borderLeftWidth: depth ? 2 : 0, borderLeftColor: theme.colors.border, paddingLeft: SPACE.sm, gap: SPACE.xs }}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open} style={({ pressed }) => ({ minHeight: 44, paddingVertical: SPACE.sm, flexDirection: "row", gap: SPACE.sm, alignItems: "center", backgroundColor: pressed ? theme.colors.surface2 : "transparent" })} accessibilityLabel={icon + " " + item.title}
          onPress={() => setExpanded(old => { const next = new Set(old); if (open) next.delete(item.key); else next.add(item.key); return next; })}>
          <Text style={{ ...TYPE.control, color: theme.colors.foregroundMuted }}>{open ? "▾" : "▸"}</Text>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ ...TYPE.item, color: theme.colors.foreground }}>{item.title}</Text>
          <Meta theme={theme}>{item.chat ? icon + " · " + item.chat.status : item.directory ? icon + " · " + item.directory : icon}</Meta>
          </View>
        </Pressable>
        {open && <Row>
          {searching && nodes.length > 0 && <Button theme={theme} label="Show in tree" onPress={() => reveal(item)} />}
          {item.kind === "workspace" && navigation?.openWorkspace && <Button theme={theme} label="Open workspace" onPress={() => navigation.openWorkspace!({ workspaceId: item.id, serverId: host.id })} />}
          {item.kind === "workspace" && <Button theme={theme} label={skillWorkspace === item.id ? "Hide skills" : "Find skills"} onPress={() => setSkillWorkspace(skillWorkspace === item.id ? null : item.id)} />}
          {item.chat && navigation?.openAgent && <Button theme={theme} label="Open chat" onPress={() => navigation.openAgent!({ agentId: item.id, serverId: host.id })} />}
          {item.chat?.workspaceId && item.chat.model && navigation?.openAgent && <Button theme={theme} label="New subthread" disabled={pending} onPress={() => void newChild(item)} />}
          {!nodes.length && item.kind === "project" && <Meta theme={theme}>No active workspaces</Meta>}
        </Row>}
        {open && item.kind === "workspace" && skillWorkspace === item.id && <WorkspaceSkillFinder theme={theme} hostId={host.id} workspaceId={item.id} />}
      </View>
      {open && !searching && page(nodes, item.key, depth + 1)}
    </View>;
  }
  const roots = tree.data?.get(null) ?? [];
  return <View style={{ gap: SPACE.sm }}>
    <ResourceToolbar theme={theme} label="Search projects, folders or chats" search={query} onSearch={value => { setQuery(value); setLimits({}); }} />
    <Row><Button theme={theme} label="Refresh tree" busy={tree.isFetching} onPress={() => void tree.refetch()} /></Row>
    {tree.isError && <Meta theme={theme}>Could not load this host’s workspace tree.</Meta>}
    {notice ? <Meta theme={theme}>{notice}</Meta> : null}
    {tree.isSuccess && !roots.length && <Meta theme={theme}>No projects, workspaces or chats on this host.</Meta>}
    {tree.isSuccess && searching && <Meta theme={theme}>{results.length ? `${results.length} ${results.length === 1 ? "match" : "matches"}` : "No matches on this host."}</Meta>}
    {page(results, searching ? "matches" : "roots", 0)}
  </View>;
}
