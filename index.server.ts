import { subscriptionQuotas } from "./shared/subscription-accounts";
import { readSubscriptionQuotas } from "./server/subscription-quotas";
import { registerMcpApps } from "./server/mcp-apps";
import { registerVisualCompare } from "./server/visual-compare";
import { registerDesignReviews } from "./server/design-review";
import { registerRequestMatching } from "./server/request-matching";
import { superpowersSetupSettings } from "./shared/setup-guide";
import { composerPredictionsSettings } from "./shared/composer-predictions";
import { join } from "node:path";
import { paseoHome } from "./server/connectors/settings";
import { registerManagedFolders } from "./server/managed-folders";
import { registerAgentControls } from "./server/agent-controls";
import { registerPredictionDiagnostics } from "./server/prediction-diagnostics";
import { registerProjectFileActions } from "./server/project-file-actions";
import { registerProjectReadme } from "./server/project-readme";
import { registerProjectActions } from "./server/project-actions";
import { createPaseoCli } from "./server/cross-daemon/paseo-cli.server";
import { resolvePaseoCli } from "./server/cross-daemon/paseo-daemon.server";
import { registerProjects } from "./server/project-browser";
import { registerAiPlugins } from "./server/ai-plugins";
import { registerProviderChildren } from "./server/provider-subagents";
import { registerBots } from "./server/bot-ownership";
import { chatFolders } from "./shared/chat-folders";
import { chatPreferences } from "./shared/chat-sidebar-preferences";
import { registerWorkspaceCheckout } from "./server/machine-checkout";
import { registerWorkerProfiles } from "./server/worker-profiles";
import { registerDefaultInstructions } from "./server/agent-instructions";
import { registerChatOperations } from "./server/chat-operations";
import { installedPlugins, recommendedPlugins, installRecommendation } from "./shared/recommendations";
import { createRecommendations } from "./server/recommendations";
import { registerChatMentions } from "./server/chat-mentions";
import { registerChatPages } from "./server/chat-page";
import { createDiskBrowser } from "./server/disk-browser";
import { diskBrowseRoots, diskBrowseList, diskBrowseMeasure, diskBrowseStatus, diskBrowseCancel } from "./shared/disk-browser";
import { registerGuestViews } from "./server/guest";
import { registerSecrets } from "./server/secrets-integration";
import { registerVaultTransfers } from "./server/vault-transfer";
import { registerEnvCatalogue } from "./server/env-catalog";
import { registerSandboxes } from "./server/sandboxes";
import { registerZeroSubUsage } from "./server/zerosub-usage";
import { adoptToolSettings } from "./server/adopt-tool-settings";
import contributeMemories from "./server/memories/entry";
import contributeConnectors from "./server/connectors/register";
import { connectorSummary } from "./shared/connectors";
import { readConnectorSummary } from "./server/connector-summary";
import { contributeRecovery } from "./server/recovery";
import { stopActiveWork } from "./server/shutdown";
import { contributeCrossDaemon } from "./server/cross-daemon/register";
import * as sync from "./shared/sync";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { monitorForceStop, monitorSnapshot, monitorStop } from "./shared/contracts";
import * as rpc from "./shared/link";
import * as peer from "./shared/peers";
import { createRuntime } from "./server/runtime";
import { installCloudflared } from "./server/binaries";
import { chatBudgets } from "./shared/chat-budget";
import { HOSTS_SETTINGS_DEFAULTS, HostsSettingsSchema, hostsSettings, type HostsSettings } from "./shared/settings";
import { hostHealth } from "./shared/health";
import { processLog, processPreview, processReport, processStop } from "./shared/processes";
import { hostSummary, summarize } from "./shared/summary";
import { watchSuggestions } from "./shared/watch";
import { readHostsSettings, registerHooks } from "./server/hooks";
import { registerResourceGuidance } from "./server/resource-guidance";
import { HealthChecker } from "./server/health";
import { summaryWriter } from "./server/summary-file";
import { suggestions } from "./server/watch";
import { askContext, terminalOpen } from "./shared/ask";
import { hostsAttachmentSearch } from "./shared/attachments";
import { createAsk } from "./server/ask";
import { ArchivedWorkspaces } from "./server/archived";
import { homedir } from "node:os";
import { guardState, pluginRestart, pluginRestartStatus } from "./shared/guard";
import { diskClear, diskClearStatus, diskLeftoverDismiss, diskPreview, diskReport } from "./shared/disk";
import { housekeepingStatus, type HousekeepingSettings } from "./shared/housekeeping";

type SettingsHandle = { read?: () => Promise<{ status: string; values?: unknown }>; subscribe?: (listener: () => void) => () => void } | undefined;

/**
 * Settings straight from the daemon on Paseo 0.10+ (`registerSettings`
 * returns `{ read, subscribe }`); older daemons return nothing, so the
 * stored file is read instead, exactly as 0.9 did.
 */
function settingsReader(handle: SettingsHandle): () => Promise<HostsSettings> {
  if (typeof handle?.read !== "function") return () => readHostsSettings();
  return async () => {
    const state = await handle.read!();
    if (state.status !== "ready") return { ...HOSTS_SETTINGS_DEFAULTS, closeTunnelsOnArchive: false };
    const parsed = HostsSettingsSchema.safeParse(state.values);
    return parsed.success ? parsed.data : { ...HOSTS_SETTINGS_DEFAULTS, closeTunnelsOnArchive: false };
  };
}

/**
 * Housekeeping's settings, fresh for every decision (0.18.0). A daemon that
 * can't answer, or a document that doesn't parse, is null: Housekeeping then
 * waits and changes nothing. Older daemons read the stored file, where any
 * failure falls back to the defaults, which are preview (no changes).
 */
function housekeepingReader(handle: SettingsHandle): () => Promise<HousekeepingSettings | null> {
  if (typeof handle?.read !== "function") return async () => (await readHostsSettings()).housekeeping;
  return async () => {
    const state = await handle.read!();
    if (state.status !== "ready") return null;
    const parsed = HostsSettingsSchema.safeParse(state.values);
    return parsed.success ? parsed.data.housekeeping : null;
  };
}

export default function contribute(server: PluginServerContext) {
  registerWorkspaceCheckout(server);
  adoptToolSettings();
  const catalog = createRecommendations();
  server.handle(installedPlugins, () => catalog.installed());
  server.handle(recommendedPlugins, ({ includeLater, includeAiRouter }) => catalog.list(includeLater, includeAiRouter));
  server.handle(installRecommendation, ({ id }) => catalog.install(id));
  const diskBrowser = createDiskBrowser();
  server.handle(diskBrowseRoots, () => diskBrowser.roots());
  server.handle(diskBrowseList, ({ path, offset }) => diskBrowser.list(path, offset));
  server.handle(diskBrowseMeasure, ({ path }) => diskBrowser.measure(path));
  server.handle(diskBrowseStatus, ({ id }) => diskBrowser.status(id));
  server.handle(diskBrowseCancel, ({ id }) => diskBrowser.cancel(id));
  server.handle(connectorSummary, () => readConnectorSummary());
  registerWorkerProfiles(server);
  const removeDefaultInstructions = registerDefaultInstructions(server);
  const removeResourceGuidance = registerResourceGuidance(server);
  server.registerSettings(superpowersSetupSettings);
  server.registerSettings(composerPredictionsSettings);
  server.registerSettings(chatBudgets);
  server.registerSettings(chatPreferences);
  server.registerSettings(chatFolders);
  const handle = server.registerSettings(hostsSettings) as SettingsHandle;
  const stopCrossDaemon = contributeCrossDaemon(server);
  const closeRecovery = contributeRecovery(server);
  const readSettings = settingsReader(handle);
  const runtime = createRuntime({ readSettings, readHousekeeping: housekeepingReader(handle) });
  const removeHooks = registerHooks(server, runtime, readSettings);
  // One cached verdict per host; pills and panels read it instead of probing.
  // 0.15.0: Paseo's workspace.archived hook (newer servers; looked up at runtime). Recording is instant and never throws.
  const archived = new ArchivedWorkspaces(homedir());
  const hooks = server as unknown as { on?: (name: string, handler: (event: { workspace?: { id?: unknown; name?: unknown; cwd?: unknown } }) => void) => (() => void) | void };
  const offArchived = typeof hooks.on === "function" ? hooks.on("workspace.archived", (event) => { try { if (event?.workspace) archived.record(event.workspace); } catch { /* Never blocks archiving. */ } }) : undefined;
  const health = new HealthChecker({ runtime, readSettings, onVerdict: summaryWriter(), guard: runtime.guard ? () => runtime.guard!.state() : undefined, archived });
  // 0.13.0: the check loop starts now, not on the first app visit: it matters most when the daemon is too busy to answer.
  runtime.guard?.start();
  // 0.18.0: Housekeeping starts with the plugin (Linux), in preview until the person confirms live mode.
  runtime.housekeeper.start();
  // 0.10+: a settings change (say, a new watched service) is checked at once, not on the next tick.
  const unsubscribe = typeof handle?.subscribe === "function" ? handle.subscribe(() => { void runtime.housekeeper.settingsChanged().catch(() => undefined); if (health.current()) void health.check(undefined, true).catch(() => undefined); }) : () => {};
  // Refresh (a user action) reads the project registry fresh; polling reuses its 60-second cache.
  server.handle(hostHealth, (input, context) => runtime.withContext(context, async () => {
    if (input.refresh === true) await runtime.scope.refresh(true).catch(() => undefined);
    return health.read(context, input.refresh === true);
  }));
  server.handle(hostSummary, async (_input, context) => summarize(await runtime.withContext(context, () => health.read(context))));
  server.handle(processReport, (input, context) => runtime.withContext(context, () => runtime.processes.report(input)));
  server.handle(processPreview, ({ tokens }, context) => runtime.withContext(context, () => runtime.processes.preview(tokens)));
  server.handle(processStop, ({ tokens }, context) => runtime.withContext(context, () => runtime.processes.stop(tokens)));
  server.handle(processLog, async ({ limit }) => ({ entries: await runtime.log.recent(limit) }));
  // 0.12.0: "Ask an agent", the Hosts attach menu and "Open a terminal here". Each reads through the handler's own Paseo session.
  const ask = createAsk({ report: (input) => runtime.processes.report(input), verdict: () => health.read(), lost: (port) => health.lost(port), folder: (id) => runtime.disk.folderAsk(id), cleanup: (id) => runtime.disk.cleanupAsk(id), diskReport: () => runtime.disk.report(false) });
  server.handle(askContext, ({ subject }, context) => runtime.withContext(context, async () => { await health.read(context); return ask.context(subject, context.paseo); }));
  server.handle(hostsAttachmentSearch, ({ query }, context) => runtime.withContext(context, async () => { await health.read(context); return ask.attachments(query, context.paseo); }));
  server.handle(terminalOpen, ({ pid }, context) => runtime.withContext(context, () => ask.openTerminal(pid, context.paseo)));
  server.handle(guardState, async () => {
    if (!runtime.guard) throw new Error("Plugin and memory checks aren't available on this host.");
    return runtime.guard.state();
  });
  // The verdict should drop the plugin as soon as it answers again, not on the next interval.
  const settled = (outcome: { ok: boolean }) => { if (outcome.ok) void runtime.guard?.tick().then(() => health.check(undefined, true)).catch(() => undefined); };
  server.handle(pluginRestart, async ({ pluginId }) => { const outcome = await runtime.plugins.restart(pluginId); settled(outcome); return outcome; });
  server.handle(pluginRestartStatus, async ({ pluginId }) => { const outcome = runtime.plugins.status(pluginId); settled(outcome); return outcome; });
  // 0.14.0: disk usage, read-only. A scan runs in the background; the app polls. Cleaning up is an agent's job (ask.ts).
  server.handle(diskReport, ({ scan }, context) => runtime.withContext(context, () => runtime.disk.report(scan === true)));
  // 0.16.0: one-press Clear for build folders inside a workspace. Preview re-checks everything; clear runs in the background.
  server.handle(diskPreview, ({ tokens }, context) => runtime.withContext(context, () => runtime.disk.preview(tokens)));
  server.handle(diskClear, ({ tokens }, context) => runtime.withContext(context, async () => runtime.disk.clear(tokens)));
  server.handle(diskClearStatus, async () => runtime.disk.status());
  server.handle(diskLeftoverDismiss, async ({ id }) => runtime.disk.dismissLeftover(id));
  server.handle(housekeepingStatus, async () => runtime.housekeeper.status());
  server.handle(watchSuggestions, async () => ({ suggestions: await suggestions((await readSettings().catch(() => HOSTS_SETTINGS_DEFAULTS)).watchedServices) }));
  server.handle(sync.syncStatus, (_input, context) => runtime!.withContext(context, async () => {
    await runtime!.scope.refresh(); return { projects: runtime!.scope.status().projects.map((p) => ({ id: p.id, name: p.name })), history: await runtime!.transfers.history(), grants: await runtime!.peers.projectGrants() };
  }));
  server.handle(sync.syncShare, (input, context) => runtime!.withContext(context, () => runtime!.peers.shareProjects(input.grantId, input.projectIds)));
  server.handle(sync.syncProjects, (input, context) => runtime!.withContext(context, () => runtime!.peers.projectList(input.peerId)));
  server.handle(sync.syncPreview, (input, context) => runtime!.withContext(context, () => runtime!.transfers.inspect(runtime!.peers, input.peerId, input.projectId)));
  server.handle(sync.syncReceive, (input, context) => runtime!.withContext(context, () => runtime!.transfers.receive(runtime!.peers, input.peerId, input.token)));
  server.handle(monitorSnapshot, runtime.monitor.snapshot);
  server.handle(monitorStop, runtime.monitor.stop);
  server.handle(monitorForceStop, runtime.monitor.forceStop);
  server.handle(rpc.linkStatus, (_input, context) => runtime.withContext(context, () => runtime.links.status()));
  server.handle(rpc.linkSave, (profile, context) => runtime.withContext(context, () => runtime.links.save(profile)));
  server.handle(rpc.linkRemove, ({ id }, context) => runtime.withContext(context, () => runtime.links.remove(id)));
  server.handle(rpc.linkConnect, ({ id }, context) => runtime.withContext(context, () => runtime.links.connect(id)));
  server.handle(rpc.linkDisconnect, ({ id }, context) => runtime.withContext(context, () => runtime.links.disconnect(id)));
  server.handle(rpc.tunnelStart, (input, context) => runtime.withContext(context, () => runtime.links.tunnels.start(input)));
  server.handle(rpc.tunnelExtend, ({ id, minutes }, context) => runtime.withContext(context, () => runtime.links.tunnels.extend(id, minutes)));
  server.handle(rpc.tunnelStop, ({ id }, context) => runtime.withContext(context, () => runtime.links.tunnels.stop(id)));
  server.handle(rpc.tunnelOpen, ({ id }, context) => runtime.withContext(context, () => runtime.links.tunnels.open(id)));
  server.handle(rpc.tunnelInstall, (_input, context) => runtime.withContext(context, () => installCloudflared()));
  server.handle(peer.peerStatus, (_input, context) => runtime.withContext(context, () => runtime.peers.status()));
  server.handle(peer.peerOffer, (input, context) => runtime.withContext(context, () => runtime.peers.offer(input)));
  server.handle(peer.peerPair, ({ invitation }, context) => runtime.withContext(context, () => runtime.peers.pair(invitation)));
  server.handle(peer.peerRevoke, ({ id }, context) => runtime.withContext(context, () => runtime.peers.revoke(id)));
  server.handle(peer.peerRemove, ({ id }, context) => runtime.withContext(context, () => runtime.peers.remove(id)));
  server.handle(peer.peerServices, ({ id }, context) => runtime.withContext(context, () => runtime.peers.services(id)));
  server.handle(peer.peerForward, ({ id, port }, context) => runtime.withContext(context, () => runtime.peers.forward(id, port)));
  server.handle(peer.peerDisconnect, ({ id }, context) => runtime.withContext(context, () => runtime.peers.disconnect(id)));
  registerManagedFolders(server, join(paseoHome(), "managed-projects"));
  registerPredictionDiagnostics(server);
  const closeAgentControls = registerAgentControls(server);
  const closeMatching = registerRequestMatching(server);
  registerProjects(server);
  registerProjectReadme(server);
  registerProjectFileActions(server);
  registerProjectActions(server, {
    runLocal: args => createPaseoCli(resolvePaseoCli(paseoHome())).runLocal(args),
  });
  registerAiPlugins(server);
  registerProviderChildren(server);
  const closeBots = registerBots(server);
  registerEnvCatalogue(server);
  registerVaultTransfers(server);
  const closeSecrets = registerSecrets(server);
  registerChatPages(server);
  const closeMcpApps = registerMcpApps(server);
  registerVisualCompare(server);
  registerDesignReviews(server);
  registerChatMentions(server);
  const closeGuests = registerGuestViews(server);
  const boxes = registerSandboxes(server);
  const closeOperations = registerChatOperations(server, runtime, boxes);
  registerZeroSubUsage(server);
  server.handle(subscriptionQuotas, readSubscriptionQuotas());
  const closeMemories = contributeMemories(server);
  const closeConnectors = contributeConnectors(server);
  return () => stopActiveWork({
    cross: stopCrossDaemon, recovery: closeRecovery,
    housekeeping: () => runtime.housekeeper.close(),
    cancel: [closeMcpApps, closeMatching, closeSecrets, closeAgentControls, closeBots, () => closeOperations?.(), () => diskBrowser.close(), closeGuests, closeMemories, closeConnectors, removeHooks, removeDefaultInstructions, removeResourceGuidance, () => { if (typeof offArchived === "function") offArchived(); }, unsubscribe,
      () => health.close(), () => runtime.guard?.close(), () => runtime.processes.close()],
    close: [ () => runtime.disk.close(), () => runtime.links.close(), () => runtime.peers.close(), () => runtime.transfers.close()],
  }).then(() => undefined);
}
