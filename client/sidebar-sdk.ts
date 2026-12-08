import type { PluginTheme } from "@getpaseo/plugin";
import * as clientSdk from "@getpaseo/plugin/client";
import type { Group, Ref } from "./sidebar-hierarchy";

export type Project = { ref: Ref<"project">; rootPath: string; displayName: string };
export type Workspace = { pinnedAt?: string | null; projectDisplayName?: string; branch?: string | null; ref: Ref<"workspace">; directory: string; project: Ref<"project">; parentAgent?: Ref<"agent"> | null; parentWorkspace?: Ref<"workspace"> | null; archivingAt: string | null; background: boolean; name: string; title: string | null };
export type Agent = { metadata?: Readonly<Record<string, unknown>>; lastActivityAt?: string; createdAt?: string; status?: string; attentionReason?: string | null; requiresAttention?: boolean; backgroundWork?: { count: number }; ref: Ref<"agent">; hostId: string; parentAgentId?: string | null; workspace: Ref<"workspace">; parentAgent: Ref<"agent"> | null; background: boolean; title: string | null; provider: string };
type Collection<S, K extends Ref["kind"]> = (query: { orderBy: keyof S | readonly [keyof S, "desc"]; where?(item: S): boolean; groupBy(item: S): string | (string | { key: string; title: string })[] }) => readonly (Group<K> & { title?: string | null })[];
export type ViewProps = { theme: PluginTheme; layout?: {compact: boolean; platform: "ios" | "android" | "web"}; active: { agent: Ref<"agent"> | null; workspace: Ref<"workspace"> | null }; navigation: { openProject?(ref: Ref<"project">): void; openWorkspace(ref: Ref<"workspace">): void; openAgent(ref: Ref<"agent">): void } };

// These public view hooks arrived after the oldest SDK supported by Tools.
export const sidebarSdk = clientSdk as unknown as {
  useProjects: Collection<Project, "project">; useWorkspaces: Collection<Workspace, "workspace">; useAgents: Collection<Agent, "agent">;
  useProject(ref: Ref<"project">): Project | null; useWorkspace(ref: Ref<"workspace">): Workspace | null; useAgent(ref: Ref<"agent">): Agent | null;
};
