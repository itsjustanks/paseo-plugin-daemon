import React, { useMemo, useState, type ComponentType } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import * as clientSdk from "@getpaseo/plugin/client";
import { rowKey, sidebarHierarchy, visibleSidebarRows, type Group, type Ref } from "./sidebar-hierarchy";

type Project = { rootPath: string; displayName: string };
type Workspace = { directory: string; project: Ref<"project">; parentAgent?: Ref<"agent"> | null; parentWorkspace?: Ref<"workspace"> | null; archivingAt: string | null; background: boolean; name: string; title: string | null };
type Agent = { hostId: string; parentAgentId?: string | null; workspace: Ref<"workspace">; parentAgent: Ref<"agent"> | null; background: boolean; title: string | null; provider: string };
type Collection<S, K extends Ref["kind"]> = (query: { orderBy: keyof S; where?(item: S): boolean; groupBy(item: S): string | string[] }) => readonly Group<K>[];
type ViewProps = { theme: PluginTheme; active: { agent: Ref<"agent"> | null; workspace: Ref<"workspace"> | null }; navigation: { openWorkspace(ref: Ref<"workspace">): void; openAgent(ref: Ref<"agent">): void } };

// These public view hooks arrived after the oldest SDK supported by Tools.
const sdk = clientSdk as unknown as {
  useProjects: Collection<Project, "project">; useWorkspaces: Collection<Workspace, "workspace">; useAgents: Collection<Agent, "agent">;
  useProject(ref: Ref<"project">): Project | null; useWorkspace(ref: Ref<"workspace">): Workspace | null; useAgent(ref: Ref<"agent">): Agent | null;
};
type Props = { view: ViewProps; depth: number; expanded: boolean; childrenPresent: boolean; toggle(): void };

function Row({ label, selected, open, view, depth, expanded, childrenPresent, toggle }: Props & { label: string; selected?: boolean; open(): void }) {
  const { colors } = view.theme;
  return <View style={{ flexDirection: "row", alignItems: "center", paddingLeft: 4 + Math.min(depth, 8) * 12, backgroundColor: selected ? colors.surface2 : undefined }}>
    {childrenPresent ? <Pressable accessibilityRole="button" accessibilityLabel={`${expanded ? "Collapse" : "Expand"} ${label}`} accessibilityState={{ expanded }} onPress={toggle} style={{ width: 40, minHeight: 44, justifyContent: "center", alignItems: "center" }}>
      <Text style={{ color: colors.foregroundMuted }}>{expanded ? "▾" : "▸"}</Text>
    </Pressable> : <View style={{ width: 40 }} />}
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={open} style={{ flex: 1, minHeight: 44, justifyContent: "center" }}>
      <Text numberOfLines={1} style={{ color: colors.foreground }}>{label}</Text>
    </Pressable>
  </View>;
}
function ProjectRow({ item, ...props }: Props & { item: Ref<"project"> }) {
  const project = sdk.useProject(item);
  return project ? <Row {...props} label={project.displayName} open={props.toggle} /> : null;
}
function WorkspaceRow({ item, ...props }: Props & { item: Ref<"workspace"> }) {
  const ws = sdk.useWorkspace(item);
  return ws ? <Row {...props} label={ws.title || ws.name} selected={props.view.active.workspace?.key === item.key} open={() => props.view.navigation.openWorkspace(item)} /> : null;
}
function AgentRow({ item, ...props }: Props & { item: Ref<"agent"> }) {
  const agent = sdk.useAgent(item);
  return agent ? <Row {...props} label={agent.title || agent.provider + " chat"} selected={props.view.active.agent?.key === item.key} open={() => props.view.navigation.openAgent(item)} /> : null;
}

function NestedSidebar(view: ViewProps) {
  const projects = sdk.useProjects({ orderBy: "displayName", groupBy: p => p.rootPath });
  const workspaces = sdk.useWorkspaces({ orderBy: "name", where: w => !w.background && !w.archivingAt,
    groupBy: w => [rowKey(w.project), "directory:" + w.directory, ...(w.parentWorkspace ? [rowKey(w.parentWorkspace)] : []), ...(w.parentAgent ? [rowKey(w.parentAgent)] : [])] });
  const agents = sdk.useAgents({ orderBy: "title", where: a => !a.background,
    groupBy: a => {
      const parent = a.parentAgent ?? (a.parentAgentId ? { kind: "agent" as const, hostId: a.hostId, id: a.parentAgentId } : null);
      return parent ? [rowKey(a.workspace), rowKey(parent)] : [rowKey(a.workspace)];
    } });
  const tree = useMemo(() => sidebarHierarchy(projects, workspaces, agents), [projects, workspaces, agents]);
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const rows = useMemo(() => visibleSidebarRows(tree, folded), [tree, folded]);
  function toggle(key: string) {
    setFolded(previous => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }
  return <FlatList accessibilityLabel="Nested chats and workspaces" data={rows} keyExtractor={({ item }) => item.key}
    ListEmptyComponent={<Text style={{ padding: 16, color: view.theme.colors.foregroundMuted }}>No projects or chats on connected hosts.</Text>}
    renderItem={({ item: { item: { key, ref }, depth } }) => {
      const props = { view, depth, expanded: !folded.has(key), childrenPresent: tree.has(key), toggle: () => toggle(key) };
      if (ref.kind === "agent") return <AgentRow {...props} item={ref as Ref<"agent">} />;
      if (ref.kind === "workspace") return <WorkspaceRow {...props} item={ref as Ref<"workspace">} />;
      return <ProjectRow {...props} item={ref as Ref<"project">} />;
    }} />;
}

export function registerNestedSidebar(client: object) {
  const native = client as { addSidebarView?(item: { id: string; title: string; Component: ComponentType<ViewProps> }): () => void };
  if (!native.addSidebarView || typeof sdk.useProjects !== "function" || typeof sdk.useWorkspaces !== "function" || typeof sdk.useAgents !== "function") return;
  return native.addSidebarView({ id: "nested-chats", title: "Nested chats and workspaces", Component: NestedSidebar });
}
