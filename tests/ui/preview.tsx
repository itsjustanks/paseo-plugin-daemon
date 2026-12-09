import { Projects } from "../../client/projects";
import { PluginsDirectory } from "../../client/plugins-directory";
import { SkillsSurface } from "../../client/memories/skills-surface";
import { McpSurface } from "../../client/connectors/mcp";
import { MachineSetup } from "../../client/machine-setup";
import { registerProviderNavigation } from "../../client/provider-subagents";
import { renameFixtureChat } from "./sidebar-fixture";
import { registerNestedSidebar } from "../../client/nested-sidebar";
import type { Ref } from "../../client/sidebar-hierarchy";
import { DiskBrowserSection } from "../../client/disk-browser";
import { TokensProvider, tokens } from "../../client/ui";
import { ChatPage } from "../../client/chat-page";
import { ChatBurn } from "../../client/chat-burn";
import { GuestPanel } from "../../client/guest";
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WorkspaceBrowserPanel } from "../../client/managed-browser/panel";
import { BrowserChatPreview } from "./browser-chat-preview";
import { BrowserWorkspacePanel } from "../../client/browser-sessions";
import { registerPreviewDaemons } from "./headless-fixtures";
import { DaemonSurface } from "../../client/daemon";
import { HostsSettings } from "../../client/settings";
import { WorkspacePanel } from "../../client/workspace-panel";
import { makeQuickHealth } from "../../client/quick";
const QuickHealth = makeQuickHealth("daemon-link");
const queryClient = new QueryClient();
const stopPreviewDaemons = registerPreviewDaemons();
const params = new URLSearchParams(location.search);
if (params.has("providerChildren")) {
  const stop = registerProviderNavigation({
    paseo: { hosts: { list: async () => ({ self: { serverId: "Studio" } }) } },
    rpc: async (contract: {name:string}, input: { agentId: string; title:string }) => contract.name === "daemon-link.sidebar.rename-chat" ? renameFixtureChat(input.agentId,input.title) : ({ children: input.agentId === "review"
      ? ["Review links", "Check styles", "Check spacing", "Review labels", "Check contrast", "Check keyboard"].map((title, i) =>
        ({ id: "fixture-child-" + i, parent: i === 5 ? "fixture-child-3" : null, title: "Explore", description: title, status: "completed" })) : [] }),
    workspaceLayout: () => ({ open: (target: { panelId: string; params: Record<string,string> }) => {
      const url = new URL(location.href); url.searchParams.set("panel", target.panelId); url.searchParams.set("child", target.params.subagentId);
      history.pushState(null, "", url);
    } }),
  } as never);
  import.meta.hot?.dispose(stop);
}
const light = params.has("light");
/** `?view=panel` mounts the workspace tab, `?view=settings` the Hosts settings screen; the default is the sidebar surface. */
const view = params.get("view") || "surface";
const colors = light ? {
  surface0: "#f5f6f8", surface1: "#ffffff", surface2: "#edf0f4", border: "#d7dbe1", foreground: "#20252d",
  foregroundMuted: "#606b78", accent: "#4f46e5", accentForeground: "#ffffff", statusSuccess: "#15803d", statusWarning: "#a16207", statusDanger: "#b91c1c",
} : {
  surface0: "#11151b", surface1: "#1a2029", surface2: "#252d38", border: "#394352", foreground: "#eef1f6",
  foregroundMuted: "#a2adbc", accent: "#a5b4fc", accentForeground: "#14192c", statusSuccess: "#6ee7a0", statusWarning: "#facc6b", statusDanger: "#fda4af",
};
let Sidebar: React.ComponentType<any>;
registerNestedSidebar({ addSidebarView(view: { Component: typeof Sidebar }) { Sidebar = view.Component; } });
const FixtureBots = React.lazy(() => import("./bots-header"));
function Preview() {
  const [selection, setSelection] = useState<Ref | null>(null);
  useEffect(() => { if (view !== "disk-browser") return; const previous = document.body.style.backgroundColor; document.body.style.backgroundColor = colors.surface0; return () => { document.body.style.backgroundColor = previous; }; }, []);
  const [route, setRoute] = useState(() => new URLSearchParams(location.search));
  useEffect(() => { const update = () => setRoute(new URLSearchParams(location.search)); addEventListener("popstate", update); return () => removeEventListener("popstate", update); }, []);
  const [compact, setCompact] = useState(innerWidth < 640);
  useEffect(() => stopPreviewDaemons, []);
  useEffect(() => { const resize = () => setCompact(innerWidth < 640); addEventListener("resize", resize); return () => removeEventListener("resize", resize); }, []);
  const host = { theme: { colors }, host: { id: "preview", label: "Always-on helper" }, layout: { compact, platform: "web" as const } };
  const onWatchBrowser = (workspaceId: string) => { location.href = `/?view=browser&workspace=${encodeURIComponent(workspaceId)}${light ? "&light" : ""}`; };
  const routeTo = (screen:string,target?:Record<string,string>) => {
    const next = new URLSearchParams({view, populated:"1", screen, ...target});
    history.pushState(null,"","?"+next); setRoute(next);
  };
  return <QueryClientProvider client={queryClient}>
    <div style={{ width: params.has("nested") ? Math.min(Number(params.get("nested")) || 680, innerWidth) : "100%", maxWidth: view === "disk-browser" ? 1100 : "100%", padding: view === "disk-browser" ? 12 : 0, boxSizing: "border-box", margin: "0 auto", background: colors.surface0, minHeight: "100vh", ...(view === "surface" || view === "projects" || view === "plugins" || view === "tree" || params.has("managed") ? { height: "100vh", display: "flex", flexDirection: "column" as const } : {}), color: colors.foreground }}>
    {view === "tree" && params.has("bots") && <React.Suspense fallback={null}>
      <FixtureBots theme={host.theme as never} layout={host.layout} />
    </React.Suspense>}
    {view === "plugins" || view === "projects" ? route.get("screen") === "skills" ? <SkillsSurface {...host} params={Object.fromEntries(route)} /> :
      route.get("screen") === "mcp" ? <McpSurface {...host} params={Object.fromEntries(route)} /> :
      view === "projects" ? <Projects {...host} params={Object.fromEntries(route)} open={routeTo}
        navigateProject={(project,section)=>routeTo("projects",project?{project,...(section?{section}:{})}:{})}/> :
      <PluginsDirectory {...host} params={Object.fromEntries(route)} navigate={params=>routeTo("plugins",params)} open={routeTo} /> :
      view === "machine-setup" ? <MachineSetup {...host} context="agent" agentId="a1" workspaceId="ws-fixture"
      openCopy={() => location.assign("/?tab=overview&open=sync")} openModal={() => location.assign("/?tab=connections&open=sandboxes")} /> : view === "tree" ? <Sidebar theme={host.theme} layout={host.layout} active={{ agent: selection?.kind === "agent" ? selection : null, workspace: selection?.kind === "workspace" ? selection : null }} navigation={{ openAgent: setSelection, openWorkspace: setSelection, openProject: setSelection }} /> : view === "disk-browser" ? <TokensProvider value={tokens(host.theme as never, compact)}><DiskBrowserSection hostId="preview" initiallyOpen /></TokensProvider> : view === "chat-page" ? <ChatPage {...host} context="agent" workspaceId="fixture" agentId="fixture-page" /> : view === "burn" ? <ChatBurn {...host} context="agent" workspaceId="ws-fixture" agentId="a1" /> : view === "guest" ? <GuestPanel {...host} context="agent" workspaceId="fixture" agentId="fixture" /> : view === "chat" ? <BrowserChatPreview {...host} theme={host.theme as never} /> : params.has("managed") ? <WorkspaceBrowserPanel {...host} context="workspace" workspaceId="ws-fixture" /> : view === "browser" ? <BrowserWorkspacePanel {...host} context="workspace" workspaceId={params.get("workspace") ?? "ws-fixture"} /> : view === "panel" ? <WorkspacePanel {...host} context="workspace" workspaceId="ws-fixture" onWatchBrowser={onWatchBrowser} /> : view === "settings" ? <HostsSettings {...host} category={params.get("category") === "sidebar" ? "sidebar" : undefined} /> : view === "popover" ? <div style={{ maxWidth: 380, margin: 24, background: colors.surface1, border: `1px solid ${colors.border}`, borderRadius: 12 }}><QuickHealth theme={host.theme as never} close={() => {}} openScreen={() => {}} /></div> : <DaemonSurface {...host} shortcuts onWatchBrowser={onWatchBrowser} params={{ tab: route.get("tab") ?? "overview", open: route.get("open") ?? "" }} onNavigate={(tab, fold) => { const url = new URL(location.href); url.searchParams.set("tab", tab); if (fold) url.searchParams.set("open", fold); else url.searchParams.delete("open"); history.pushState(null, "", url); setRoute(new URLSearchParams(url.search)); }} />}
    </div>
  </QueryClientProvider>;
}
createRoot(document.getElementById("root")!).render(<Preview />);
