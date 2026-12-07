import React, { useEffect, useMemo, useState, type ComponentType } from "react";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import * as clientSdk from "@getpaseo/plugin/client";
import { RADIUS, SPACE, TYPE, treeIndent } from "./design";
import { rowKey, sidebarHierarchy, sidebarNames, sidebarAncestors, sidebarFolds, searchSidebarRows, visibleSidebarRows, type Group, type Ref } from "./sidebar-hierarchy";

type Project = { ref: Ref<"project">; rootPath: string; displayName: string };
type Workspace = { ref: Ref<"workspace">; directory: string; project: Ref<"project">; parentAgent?: Ref<"agent"> | null; parentWorkspace?: Ref<"workspace"> | null; archivingAt: string | null; background: boolean; name: string; title: string | null };
type Agent = { ref: Ref<"agent">; hostId: string; parentAgentId?: string | null; workspace: Ref<"workspace">; parentAgent: Ref<"agent"> | null; background: boolean; title: string | null; provider: string };
type Collection<S, K extends Ref["kind"]> = (query: { orderBy: keyof S; where?(item: S): boolean; groupBy(item: S): string | (string | { key: string; title: string })[] }) => readonly Group<K>[];
type ViewProps = { theme: PluginTheme; active: { agent: Ref<"agent"> | null; workspace: Ref<"workspace"> | null }; navigation: { openWorkspace(ref: Ref<"workspace">): void; openAgent(ref: Ref<"agent">): void } };

// These public view hooks arrived after the oldest SDK supported by Tools.
const sdk = clientSdk as unknown as {
  useProjects: Collection<Project, "project">; useWorkspaces: Collection<Workspace, "workspace">; useAgents: Collection<Agent, "agent">;
  useProject(ref: Ref<"project">): Project | null; useWorkspace(ref: Ref<"workspace">): Workspace | null; useAgent(ref: Ref<"agent">): Agent | null;
};
type Props = { view: ViewProps; depth: number; expanded: boolean; childrenPresent: boolean; context?: string; toggle(): void };

function Row({ label, kind, selected, open, view, depth, expanded, childrenPresent, context, toggle }: Props & { label: string; kind: string; selected?: boolean; open(): void }) {
  const { colors } = view.theme;
  const project = kind === "Project";
  const info = context || (!project ? kind : undefined);
  return <View style={{ marginHorizontal: SPACE.xs, marginLeft: SPACE.xs + treeIndent(depth), flexDirection: "row",
    alignItems: "stretch", borderLeftWidth: 2, borderLeftColor: selected ? colors.accent : depth ? colors.border : "transparent",
    borderRadius: selected ? RADIUS.control : 0, backgroundColor: selected ? colors.surface2 : "transparent" }}>
    {childrenPresent ? <Pressable accessibilityRole="button" accessibilityLabel={`${expanded ? "Collapse" : "Expand"} ${label}`}
      accessibilityState={{ expanded }} aria-expanded={expanded} onPress={toggle}
      style={({ pressed }) => ({ minWidth: 44, minHeight: 44, justifyContent: "center", alignItems: "center", backgroundColor: pressed ? colors.surface2 : "transparent" })}>
      <Text style={{ ...TYPE.control, color: colors.foregroundMuted }}>{expanded ? "▾" : "▸"}</Text>
    </Pressable> : null}
    <Pressable accessibilityRole="button" accessibilityLabel={label + (context ? ", " + context : "")} accessibilityHint={kind}
      accessibilityState={{ selected, ...(project && childrenPresent ? { expanded } : {}) }} onPress={open}
      style={({ pressed }) => ({ flex: 1, minWidth: 0, minHeight: 44, justifyContent: "center", paddingVertical: SPACE.xs, paddingRight: SPACE.sm,
        paddingLeft: childrenPresent ? 0 : SPACE.row, backgroundColor: pressed ? colors.surface2 : "transparent" })}>
      <Text numberOfLines={2} style={{ ...(project ? TYPE.control : TYPE.secondary), color: selected ? colors.accent : colors.foreground, fontWeight: selected || project ? "600" : "500" }}>{label}</Text>
      {info && <Text numberOfLines={2} style={{ ...TYPE.small, color: colors.foregroundMuted }}>{info}</Text>}
    </Pressable>
  </View>;
}
function ProjectRow({ item, ...props }: Props & { item: Ref<"project"> }) {
  const project = sdk.useProject(item);
  return project ? <Row {...props} kind="Project" label={project.displayName} open={props.toggle} /> : null;
}
function WorkspaceRow({ item, ...props }: Props & { item: Ref<"workspace"> }) {
  const ws = sdk.useWorkspace(item);
  return ws ? <Row {...props} kind="Workspace" label={ws.title || ws.name} selected={props.view.active.workspace?.key === item.key} open={() => props.view.navigation.openWorkspace(item)} /> : null;
}
function AgentRow({ item, ...props }: Props & { item: Ref<"agent"> }) {
  const agent = sdk.useAgent(item);
  return agent ? <Row {...props} kind="Chat" label={agent.title || agent.provider + " chat"} selected={props.view.active.agent?.key === item.key} open={() => props.view.navigation.openAgent(item)} /> : null;
}

const projectQuery = { orderBy: "displayName" as const, groupBy: (p: Project) => [p.rootPath, { key: "name:" + rowKey(p.ref), title: p.displayName }] };
const workspaceQuery = { orderBy: "name" as const, where: (w: Workspace) => !w.background && !w.archivingAt,
    groupBy: (w: Workspace) => [rowKey(w.project), "directory:" + w.directory, ...(w.parentWorkspace ? [rowKey(w.parentWorkspace)] : []), ...(w.parentAgent ? [rowKey(w.parentAgent)] : []), { key: "name:" + rowKey(w.ref), title: w.title || w.name }, { key: "alias:" + rowKey(w.ref), title: w.name }] };
const agentQuery = { orderBy: "title" as const, where: (a: Agent) => !a.background,
    groupBy: (a: Agent) => {
      const parent = a.parentAgent ?? (a.parentAgentId ? { kind: "agent" as const, hostId: a.hostId, id: a.parentAgentId } : null);
      return [rowKey(a.workspace), ...(parent ? [rowKey(parent)] : []), { key: "name:" + rowKey(a.ref), title: a.title || a.provider + " chat" }];
    } };

function NestedSidebar(view: ViewProps) {
  const projects = sdk.useProjects(projectQuery);
  const workspaces = sdk.useWorkspaces(workspaceQuery);
  const agents = sdk.useAgents(agentQuery);
  const tree = useMemo(() => {
    const topology = <K extends Ref["kind"]>(groups: readonly Group<K>[]) => groups.filter(group => !group.key.startsWith("name:") && !group.key.startsWith("alias:"));
    return sidebarHierarchy(topology(projects), topology(workspaces), topology(agents));
  }, [projects, workspaces, agents]);
  const names = useMemo(() => sidebarNames([...projects, ...workspaces, ...agents]), [projects, workspaces, agents]);
  const ancestors = useMemo(() => sidebarAncestors(tree), [tree]);
  const [expanded, setExpanded] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [query, setQuery] = useState("");
  const searching = query.trim().length > 0;
  const activeKey = view.active.agent ? rowKey(view.active.agent) : view.active.workspace ? rowKey(view.active.workspace) : "";
  // Only reveal when selection/path changes: renames and status updates must not undo manual folds.
  const activePath = JSON.stringify(ancestors(activeKey).map(row => row.key));
  useEffect(() => {
    const path = JSON.parse(activePath) as string[];
    setExpanded(previous => new Map([...previous, ...path.map(key => [key, true] as const)]));
  }, [activeKey, activePath]);
  const folded = useMemo(() => sidebarFolds(tree, expanded), [tree, expanded]);
  const rows = useMemo(() => searching ? searchSidebarRows(tree, names, query) : visibleSidebarRows(tree, folded), [tree, names, query, searching, folded]);
  function toggle(key: string) {
    setExpanded(previous => {
      const next = new Map(previous);
      next.set(key, !next.get(key));
      return next;
    });
  }
  function browse(key: string) {
    setQuery("");
    setExpanded(previous => new Map([...previous, ...ancestors(key).map(row => [row.key, true] as const), [key, true]]));
  }
  return <View style={{ flex: 1, minHeight: 0 }}>
    <View style={{ padding: SPACE.sm, gap: SPACE.xs, borderBottomWidth: 1, borderColor: view.theme.colors.border }}>
      <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: view.theme.colors.surface0, borderWidth: 1, borderRadius: RADIUS.control, borderColor: view.theme.colors.border }}>
        <TextInput accessibilityLabel="Search projects, workspaces and chats" placeholder="Find a project, workspace or chat" placeholderTextColor={view.theme.colors.foregroundMuted}
          value={query} onChangeText={setQuery} onKeyPress={event => { if (event.nativeEvent.key === "Escape") setQuery(""); }}
          autoCorrect={false} autoCapitalize="none" style={{ ...TYPE.secondary, flex: 1, minWidth: 0, minHeight: 44, paddingHorizontal: SPACE.sm, color: view.theme.colors.foreground }} />
        {query.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel="Clear sidebar search" onPress={() => setQuery("")}
          style={{ width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}><Text style={{ ...TYPE.item, color: view.theme.colors.foregroundMuted }}>×</Text></Pressable>}
      </View>
      {searching && <Text accessibilityLiveRegion="polite" style={{ ...TYPE.small, color: view.theme.colors.foregroundMuted }}>{rows.length} {rows.length === 1 ? "result" : "results"}</Text>}
    </View>
    <FlatList accessibilityLabel="Nested chats and workspaces" keyboardShouldPersistTaps="handled" style={{ flex: 1 }} data={rows} keyExtractor={({ item }) => item.key}
    ListEmptyComponent={<Text style={{ padding: 16, color: view.theme.colors.foregroundMuted }}>{searching ? "No matching projects, workspaces or chats. Try another name or clear search." : "No projects or chats available yet. Connected hosts appear as they load."}</Text>}
    renderItem={({ item: result }) => {
      const { item: { key, ref }, depth } = result;
      const props = { view, depth, context: "context" in result ? String(result.context) : undefined, expanded: !folded.has(key), childrenPresent: !searching && tree.has(key), toggle: () => searching ? browse(key) : toggle(key) };
      if (ref.kind === "agent") return <AgentRow {...props} item={ref as Ref<"agent">} />;
      if (ref.kind === "workspace") return <WorkspaceRow {...props} item={ref as Ref<"workspace">} />;
      return <ProjectRow {...props} item={ref as Ref<"project">} />;
    }} />
  </View>;
}

export function registerNestedSidebar(client: object) {
  const native = client as { addSidebarView?(item: { id: string; title: string; Component: ComponentType<ViewProps> }): () => void };
  if (!native.addSidebarView || typeof sdk.useProjects !== "function" || typeof sdk.useWorkspaces !== "function" || typeof sdk.useAgents !== "function") return;
  return native.addSidebarView({ id: "nested-chats", title: "Nested chats and workspaces", Component: NestedSidebar });
}
