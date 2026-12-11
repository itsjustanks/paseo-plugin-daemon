import { registerSubscriptionControls } from "./client/subscription-accounts";
import { registerVisualComparison } from "./client/visual-comparison";
import { registerMatchingClient } from "./client/request-matching";
import { registerInspectionImages } from "./client/inspection-images";
import { registerSetupGuideSettings } from "./client/setup-guide";
import type { SetupDestination } from "./shared/setup-guide";
import { registerChatMentionComposer } from "./client/chat-mentions";
import { ComposerPredictionsSettings } from "./client/composer-predictions-settings";
import { registerReplyDraft } from "./client/reply-draft";
import { registerProviderNavigation, registerSessionActions } from "./client/provider-subagents";
import { registerBots } from "./client/bot-ownership";
import { Projects } from "./client/projects";
import { PluginsDirectory } from "./client/plugins-directory";
import { registerChatThemes } from "./client/chat-themes";
import { MachineSetup } from "./client/machine-setup";
import { registerMachinePicker } from "./client/machine-picker";
import { ChatPage } from "./client/chat-page";
import { registerNestedSidebar } from "./client/nested-sidebar";
import { GuestPanel } from "./client/guest";
import { frameScreens } from "./client/tools-frame";
import contributeMemories from "./client/memories/entry";
import contributeConnectors from "./client/connectors/register";
import { contributeCrossDaemonClient } from "./client/cross-daemon/register";
import type { PluginClientContext, PluginSurfaceProps } from "@getpaseo/plugin/client";
import { hostHealth } from "./shared/health";
import { diskReport } from "./shared/disk";
import { hostsAttachmentSearch } from "./shared/attachments";
import { workspaceConnectorOpener } from "./client/connectors";
import { DaemonSurface } from "./client/daemon";
import { openMainScreen, registerMainScreen } from "./client/native";
import { registerHealthPills } from "./client/pill";
import { makeQuickHealth, makeStatusTrailing } from "./client/quick";
import { HostsSettings, settingsCategories } from "./client/settings";
import { WorkspacePanel } from "./client/workspace-panel";

import { EnvCatalogueScreen } from "./client/vault-screen";
import { registerVaultAccessCommands } from "./client/vault-commands";
import { AgentControlsPanel } from "./client/agent-controls";
import { ChatBurn } from "./client/chat-burn";
import { toolsIntro } from "./shared/tools-guide";
import { openSkillEditor } from "./client/memories/skills-nav";

const MAIN_SCREEN = "daemon-link";

export default function contribute(client: PluginClientContext) {
  const openDestination = (destination: SetupDestination) => openMainScreen(client, destination);
  const nativeVault = typeof client.addScreen === "function" && typeof client.openScreen === "function";
  const openCopy = () => openMainScreen(client, MAIN_SCREEN, { tab: "overview", open: "sync" });
  const openModal = () => openMainScreen(client, MAIN_SCREEN, { tab: "connections", open: "sandboxes" });
  client.addWorkspacePanel({ id: "machine-setup", title: "Machine setup", icon: "Monitor", context: "agent",
    locations: ["workspace", "explorer"], Component: props => <MachineSetup {...props} openCopy={openCopy} openModal={openModal} /> });
  client.addCommandCenterItem({ id: "machine-setup", title: "Review machine setup", icon: "Monitor", context: "agent",
    keywords: ["checkout", "repository", "branch", "files", "machine", "worker"], onSelect({ openPanel }) { openPanel("machine-setup"); } });
  const removeReplyDraft = registerReplyDraft(client);
  const removeMatching = registerMatchingClient(client);
  const removeMachinePicker = registerMachinePicker(client, () => openMainScreen(client, MAIN_SCREEN, { tab: "connections", open: "add-machine" }), openCopy);
  const closeSubscriptions = registerSubscriptionControls(client);
  const closeBots = registerBots(client);
  const removeNestedSidebar = registerNestedSidebar(client);
  registerChatThemes(client);
  const stopCrossDaemonSync = contributeCrossDaemonClient(client);
  const shortcuts = typeof client.addSlashCommand === "function";
  client.addWorkspacePanel({ id: "chat-page", title: "Chat page", icon: "FileText", context: "agent", locations: ["workspace", "explorer"], Component: ChatPage });
  client.addCommandCenterItem({ id: "chat-page", title: "Open this chat’s page", icon: "FileText", context: "agent", keywords: ["pages", "artifact", "genui"], onSelect({ openPanel }) { openPanel("chat-page"); } });
  client.addWorkspacePanel({ id: "guest-view", title: "Guest view", icon: "Users", context: "agent", locations: ["workspace", "explorer"], Component: GuestPanel });
  client.addCommandCenterItem({ id: "guest-view", title: "Share this chat with a guest", icon: "Users", context: "agent", keywords: ["guest", "share", "pin"], onSelect({ openPanel }) { openPanel("guest-view"); } });
  client.addWorkspacePanel({ id: "agent-controls", title: "Agent controls", icon: "SlidersHorizontal", context: "agent",
    locations: ["workspace", "explorer"], Component: AgentControlsPanel });
  client.addWorkspacePanel({ id: "chat-burn", title: "Chat usage", icon: "Flame", context: "agent", locations: ["workspace", "explorer"], Component: ChatBurn });
  client.addCommandCenterItem({ id: "chat-burn", title: "Show this chat's usage", icon: "Flame", context: "agent", keywords: ["burn", "tokens", "cost"], onSelect({ openPanel }) { openPanel("chat-burn"); } });
  client.addCommandCenterItem({ id: "tools-usage", title: "Compare chat usage", icon: "Flame", context: "global",
    keywords: ["tools", "usage", "burn", "cost", "tokens"], onSelect(command) { openMainScreen(command, MAIN_SCREEN, { tab: "usage" }); },
  });
  client.addCommandCenterItem({ id: "tools-guide", title: "Search the Tools guide", icon: "BookOpen", context: "global",
    keywords: ["help", "author", "skills"], onSelect(command) { openMainScreen(command, MAIN_SCREEN, { tab: "help" }); },
  });
  client.addCommandCenterItem({ id: "tools-introduction", title: "Send the Tools introduction to this chat", icon: "BookOpen", context: "agent",
    async onSelect({ paseo, agent }) { await paseo.agents.ref(agent.id).send(toolsIntro); },
  });
  if (shortcuts) {
    client.addSlashCommand({ name: "machine-setup", description: "Compare the chat and destination checkouts", argumentHint: "", context: "agent", onSubmit({ openPanel }) { openPanel("machine-setup"); } });
    client.addSlashCommand({ name: "pages", description: "Open this chat’s persistent page", argumentHint: "", context: "agent", onSubmit({ openPanel }) { openPanel("chat-page"); } });
    client.addSlashCommand({ name: "burn", description: "Show provider cost and tokens for this chat", argumentHint: "", context: "agent", onSubmit({ openPanel }) { openPanel("chat-burn"); } });
    client.addSlashCommand({ name: "guest", description: "Share replies and review guest prompts for this chat", argumentHint: "", context: "agent", onSubmit({ openPanel }) { openPanel("guest-view"); } });
    client.addSlashCommand({ name: "create-skill", description: "Write and preview a reusable skill", argumentHint: "", context: "agent", onSubmit() { openSkillEditor(); } });
    client.addSlashCommand({ name: "tools-intro", description: "Send the Tools introduction to this chat", argumentHint: "", context: "agent",
      async onSubmit({ paseo, agent }) { await paseo.agents.ref(agent.id).send(toolsIntro); },
    });
  }
  const openConnectors = workspaceConnectorOpener(client);
  const Surface = (props: PluginSurfaceProps & { params?: Record<string, string> }) => <DaemonSurface {...props} onNavigate={typeof client.openScreen === "function" ? (tab, fold) => tab === "env-catalog" && nativeVault ? openMainScreen(client, "env-catalog") : openMainScreen(client, MAIN_SCREEN, { tab, ...(fold ? { open: fold } : {}) }) : undefined} openConnectors={openConnectors} shortcuts={shortcuts} />;
  // A screen and the app's own sidebar row on Paseo 0.11 apps; the surface and sidebar item before.
  // On 0.11 the row also carries a status dot; pressing it opens a quick health check.
  registerMainScreen(client, { id: MAIN_SCREEN, title: "Tools", icon: "Network", Component: Surface, Trailing: makeStatusTrailing(makeQuickHealth(MAIN_SCREEN)) });
  registerMainScreen(client, { id: "env-catalog", title: "Secrets", icon: "KeyRound", Component: EnvCatalogueScreen });
  if (nativeVault && typeof client.addSlashCommand === "function") registerVaultAccessCommands(client);
  const layouts = client as unknown as {workspaceLayout?(id:string):{open(target:{panelId:string;params?:{path:string}}):unknown}};
  registerMainScreen(client, { id: "projects", title: "Projects", icon: "Folders",
    Component: props => <Projects key={props.host.id} {...props} openPanel={layouts.workspaceLayout ? (id,panelId,path)=>layouts.workspaceLayout!(id).open({panelId,...(path?{params:{path}}:{})}) : undefined}
      navigateProject={typeof client.openScreen === "function" ? (project, section) => openMainScreen(client, "projects", project ? {project, ...(section ? {section} : {})} : {}) : undefined}
      open={(id, params) => openMainScreen(client, id, params)} /> });
  client.addCommandCenterItem({ id: "browse-projects", title: "Browse projects", icon: "Folders", context: "global",
    keywords: ["files", "folders", "projects", "skills", "connectors"], onSelect(command) { openMainScreen(command, "projects"); } });
  registerMainScreen(client, { id: "plugins", title: "Plugins", icon: "Puzzle",
    Component: props => <PluginsDirectory key={props.host.id} {...props} navigate={typeof client.openScreen === "function" ? params => openMainScreen(client, "plugins", params) : undefined} open={(id, params) => openMainScreen(client, id, params)} /> });
  client.addCommandCenterItem({ id: "open-plugins-directory", title: "Open Plugins", icon: "Puzzle", context: "global",
    keywords: ["skills", "connectors", "MCP", "catalog", "directory"], onSelect(command) { openMainScreen(command, "plugins"); } });
  client.addWorkspacePanel({
    id: "daemon-link", title: "Tools", icon: "Network", context: "workspace",
    // `locations` defaults to ["workspace"] alone; without "explorer" the tab never shows in Projects.
    locations: ["workspace", "explorer"],
    Component: (props) => <WorkspacePanel {...props} />,
  });
  if ("addSidebarView" in client && typeof client.addSidebarView === "function" && "subscribe" in client && typeof client.subscribe === "function") {
    settingsCategories.forEach(category => client.addSettingsScreen({
      id: category.id === "workspace" ? "hosts" : "tools-" + category.id, title: category.label, icon: category.icon,
      Component: props => <HostsSettings {...props} category={category.id} openModal={openModal} />,
    }));
  } else {
    client.addSettingsScreen({ id: "hosts", title: "Tools", icon: "Network", Component: props => <HostsSettings {...props} openModal={openModal} /> });
  }
  client.addSettingsScreen({ id: "composer-predictions", title: "Composer predictions", icon: "Sparkles", Component: ComposerPredictionsSettings });
  const closeSetupSettings = registerSetupGuideSettings(client, openDestination);
  client.addCommandCenterItem({ id: "tools-settings", title: "Open Superpowers settings", icon: "Settings", context: "global",
    onSelect(command) { openMainScreen(command, MAIN_SCREEN, { tab: "settings" }); } });
  client.addCommandCenterItem({ id: "composer-predictions-settings", title: "Configure composer predictions", icon: "Sparkles", context: "global",
    onSelect(command) { openMainScreen(command, MAIN_SCREEN, { tab: "settings", open: "composer-predictions" }); } });
  client.addCommandCenterItem({
    id: "configure-hosts", title: "Configure Tools", icon: "Settings", context: "global",
    keywords: ["hosts", "settings", "daemon link", "panel", "tunnel", "archive", "interval", "watch", "health url", "heavy jobs"],
    onSelect({ openSettings }) { openSettings("hosts"); },
  });
  client.addCommandCenterItem({
    id: "open-daemon-link", title: "Open Tools", icon: "Network", context: "global",
    keywords: ["overview", "hosts", "sync", "daemon link", "daemon-link", "monitor", "ports", "dev server", "tunnel", "ssh"],
    onSelect(command) { openMainScreen(command, MAIN_SCREEN); },
  });
  client.addCommandCenterItem({
    id: "open-host", title: "Open Tools Host", icon: "Activity", context: "global",
    keywords: ["health", "memory", "disk", "monitor"],
    onSelect(command) { openMainScreen(command, MAIN_SCREEN, { tab: "host" }); },
  });
  client.addCommandCenterItem({
    id: "open-paseo-enhancements", title: "Open Paseo Enhancements", icon: "PanelLeft", context: "global",
    keywords: ["tools", "sidebar", "search", "command center", "navigation"],
    onSelect(command) { openMainScreen(command, MAIN_SCREEN, { tab: "enhancements" }); },
  });
  client.addCommandCenterItem({ id: "open-env-catalog", title: "Open Secrets", icon: "KeyRound", context: "global",
    keywords: ["credentials", "vault", "secrets", "keys", "logins"],
    onSelect(command) { if (nativeVault) openMainScreen(command, "env-catalog"); else openMainScreen(command, MAIN_SCREEN, { tab: "env-catalog" }); } });
  client.addCommandCenterItem({
    id: "open-recommended-plugins", title: "Recommended plugins", icon: "Puzzle", context: "global",
    keywords: ["tools", "gallery", "install"],
    onSelect(command) { openMainScreen(command, MAIN_SCREEN, { tab: "recommended" }); },
  });
  client.addCommandCenterItem({
    id: "open-instructions", title: "Edit agent instructions", icon: "NotebookPen", context: "global",
    keywords: ["system prompt", "defaults", "profiles", "knowledge"],
    onSelect(command) { openMainScreen(command, MAIN_SCREEN, { tab: "instructions" }); },
  });
  client.addCommandCenterItem({
    id: "open-zerosub", title: "Manage ZeroSub", icon: "Users", context: "global",
    keywords: ["accounts", "subscriptions", "preferences"],
    onSelect(command) { openMainScreen(command, MAIN_SCREEN, { tab: "zerosub" }); },
  });
  client.addCommandCenterItem({
    id: "show-machines", title: "Show machines", icon: "Network", context: "global",
    keywords: ["tools", "hosts", "computers", "machines", "connections", "agent access"],
    onSelect(command) { openMainScreen(command, MAIN_SCREEN, { tab: "connections" }); },
  });
  client.addCommandCenterItem({
    id: "workspace-tree", title: "Find a project or workspace", icon: "FolderTree", context: "global",
    keywords: ["tools", "workspaces", "projects", "folders", "search", "workspace tree", "subthreads", "children", "nested workspaces"],
    onSelect(command) { openMainScreen(command, MAIN_SCREEN, { tab: "workspaces", open: "tree" }); },
  });
  client.addCommandCenterItem({ id: "add-machine", title: "Add machine", icon: "Monitor", context: "global",
    keywords: ["computer", "pair", "modal", "sandbox", "token", "worker"],
    onSelect(command) { openMainScreen(command, MAIN_SCREEN, { tab: "connections", open: "add-machine" }); } });
  client.addCommandCenterItem({ id: "recover-host", title: "Recover another host", icon: "LifeBuoy", context: "global", keywords: ["hosts", "recovery", "offline", "ssh", "restart"], onSelect(command) { openMainScreen(command, MAIN_SCREEN, { tab: "connections", open: "recovery" }); } });
  client.addCommandCenterItem({
    id: "open-heavy-processes", title: "Show heavy processes", icon: "Cpu", context: "global",
    keywords: ["tools", "processes", "cpu", "memory", "runaway", "kill", "stop", "slow", "build", "limit", "container", "hosts"],
    onSelect(command) { openMainScreen(command, MAIN_SCREEN, { tab: "processes" }); },
  });
  client.addCommandCenterItem({
    id: "check-host-now", title: "Check host now", icon: "RefreshCw", context: "global",
    keywords: ["hosts", "health", "check", "memory", "cpu", "status", "watched", "omniroute"],
    async onSelect(command) {
      await checkNow(command);
      openMainScreen(command, MAIN_SCREEN, { tab: "host" });
    },
  });
  client.addCommandCenterItem({ id: "browse-host-disk", title: "Browse host disk", icon: "HardDrive", context: "global", keywords: ["filesystem", "folders", "home", "tmp", "histories", "allocated", "disk"], onSelect(command) { openMainScreen(command, MAIN_SCREEN, { tab: "host", open: "disk-browser" }); } });
  // 0.14.0: disk space in the Command Center. Checking is the one place besides Refresh that starts a scan.
  client.addCommandCenterItem({
    id: "check-disk-space", title: "Check disk space", icon: "HardDrive", context: "global",
    keywords: ["disk", "space", "storage", "full", "node_modules", "cache", "workspaces", "hosts"],
    async onSelect(command) {
      await checkDisk(command);
      openMainScreen(command, MAIN_SCREEN, { tab: "workspaces" });
    },
  });
  client.addCommandCenterItem({
    id: "clean-up-disk-space", title: "Clean up disk space", icon: "Bot", context: "global",
    keywords: ["disk", "space", "clean", "clear", "free", "node_modules", "build files", "agent", "hosts"],
    onSelect(command) { openMainScreen(command, MAIN_SCREEN, { tab: "workspaces", open: "cleanup" }); },
  });
  // Slash commands (feature-detected): the same common actions from a chat's message box.
  if (shortcuts) {
    // 0.12.1: named after what people see ("Hosts"). The SDK has no hidden aliases, so `/daemon-link` is gone.
    client.addSlashCommand({
      name: "hosts", description: "Open Tools for this workspace: its dev servers, links and problems",
      argumentHint: "", context: "workspace",
      onSubmit({ openPanel }) { openPanel("daemon-link"); },
    });
    client.addSlashCommand({
      name: "heavy-processes", description: "Show what is using this host's CPU and memory",
      argumentHint: "", context: "workspace",
      onSubmit(command) { openMainScreen(command, MAIN_SCREEN, { tab: "processes" }); },
    });
    client.addSlashCommand({
      name: "check-host", description: "Check this host's health now, then show this workspace's Tools tab",
      argumentHint: "", context: "workspace",
      async onSubmit(command) {
        await checkNow(command);
        command.openPanel("daemon-link");
      },
    });
    // Separate from /check-host: that one is quick and lands on this workspace; this one checks every workspace's folders (heavy, in the background) and lands on Workspaces.
    client.addSlashCommand({
      name: "disk", description: "Check disk space now and show what each workspace uses. Add \"clean\" to ask an agent to clean up",
      argumentHint: "[clean]", context: "workspace",
      async onSubmit(command) {
        if (command.args.trim().toLowerCase().startsWith("clean")) { openMainScreen(command, MAIN_SCREEN, { tab: "workspaces", open: "cleanup" }); return; }
        await checkDisk(command);
        openMainScreen(command, MAIN_SCREEN, { tab: "workspaces" });
      },
    });
  }
  // 0.12.0: "Hosts" in the message box's attach menu (Paseo 0.8+, feature-detected).
  const removeAttachments = typeof client.addAttachmentSource === "function"
    ? client.addAttachmentSource({
      id: "hosts", title: "Tools", icon: "Network", pickerTitle: "Attach from Tools",
      searchPlaceholder: "Heavy processes, a dev server's output, a watched service, the disk report…", search: hostsAttachmentSearch,
    })
    : () => {};
  // A chip only when a chat needs attention (0.11.0). Host health at a glance is the sidebar row's dot and
  // popover; no sidebar footer item, since on every app that has one the row already shows the same thing.
  const removeChatMentions = typeof client.addAttachmentSource === "function" ? registerChatMentionComposer(client) : undefined;
  const removeInspectionImages = registerInspectionImages(client);
  const removeVisualComparison = registerVisualComparison(client);
  const removePills = registerHealthPills(client);
  const closeSessionActions = registerSessionActions(client);
  const closeProviderNavigation = registerProviderNavigation(client);
  const frame = frameScreens(tab => openMainScreen(client, MAIN_SCREEN, tab === "overview" ? {} : { tab }), openDestination);
  const closeMemories = contributeMemories(client, frame);
  const closeConnectors = contributeConnectors(client, frame);
  return () => { closeSubscriptions(); removeMatching(); removeVisualComparison(); removeInspectionImages(); closeSetupSettings?.(); removeChatMentions?.(); closeSessionActions(); closeProviderNavigation(); closeBots(); removeMachinePicker?.(); removeReplyDraft?.(); void removeNestedSidebar?.(); closeMemories(); closeConnectors(); stopCrossDaemonSync(); removePills(); void removeAttachments(); };
}

/** Asks the daemon for a fresh health check; the screen, panel and sidebar dot then read it. A failure just opens the page as it is. */
async function checkNow(command: { rpc?: unknown }): Promise<void> {
  if (typeof command.rpc !== "function") return;
  const rpc = command.rpc as (contract: typeof hostHealth, input: { refresh: boolean }) => Promise<unknown>;
  try { await rpc.call(command, hostHealth, { refresh: true }); } catch { /* Shown on the page instead. */ }
}

/** Starts a fresh disk check in the background (one at a time on the daemon); the Workspaces tab shows its progress. */
async function checkDisk(command: { rpc?: unknown }): Promise<void> {
  if (typeof command.rpc !== "function") return;
  const rpc = command.rpc as (contract: typeof diskReport, input: { scan: boolean }) => Promise<unknown>;
  try { await rpc.call(command, diskReport, { scan: true }); } catch { /* Shown on the page instead. */ }
}
