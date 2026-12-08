import { SectionTabs } from "./section-tabs";
import { ManagedFolders } from "./managed-folders";
import { SandboxesSection } from "./sandboxes";
import { MemoriesSurface } from "./memories/surface";
import { AgentInstructions } from "./instructions";
import { SkillsSurface } from "./memories/skills-surface";
import { ToolsSettings } from "./tools-settings";
import { ContextSettings } from "./context-settings";
import { ToolsFrame } from "./tools-frame";
import { ConnectorWorkspaces, type OpenConnectors } from "./connectors";
import { RecoverySection } from "./recovery";
import { WorkspaceTree } from "./workspace-tree";
import { ServiceTable } from "./service-table";
import { CrossDaemonSection, refreshMachines } from "./cross-daemon/section";
import { type PluginSurfaceProps, useRpc, useSettings } from "@getpaseo/plugin/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { hostHealth } from "../shared/health";
import * as rpc from "../shared/link";
import * as peerRpc from "../shared/peers";
import { processReport } from "../shared/processes";
import { hostsSettings } from "../shared/settings";
import { TUNNEL_MINUTES_DEFAULT, formatMinutes, type TunnelMinutes } from "../shared/tunnel-lease";
import { resolveTab, TAB_LABELS, FOLD_TAB, type Fold } from "../shared/tabs";
import { SayRoot, usePageSay } from "./feedback";
import { HostsNavigationProvider } from "./ask";
import { McpSurface } from "./connectors/mcp";
import { HelpTab, type SetupCheck } from "./guide";
import { HostUsage } from "./usage";
import { HostTab } from "./home";
import { ToolsOverview } from "./overview";
import { Accordion, AccordionItem, MessageBar, QuietLine, SectionTitle, SPACE, type Tone } from "./kit";
import { CacheList, DiskCard, WorkspaceList, idleClearable, useClearJob, useDiskReport } from "./workspaces";
import { DeleteDialog } from "./clear";
import { formatSize } from "../shared/disk";
import { PageHeading } from "./page-heading";
import type { TabId } from "./navigation";
import { OpenRow } from "./open-row";
import { errorMessage, useOpenService } from "./open-service";
import { Peers } from "./peers";
import { ProcessesTab, processesKey } from "./processes";
import { useMonitorRpc, processKey } from "./rpc";
import { Connections } from "./ssh";
import { ForceStopModal, usePendingStops, useProcessActions } from "./surface";
import { TunnelCard } from "./tunnel-row";
import { Button, Notice, StatusPill, TokensProvider, formatBytes, useTokens, useUi } from "./ui";

/**
 * The Tools screen (Paseo 0.11) or sidebar surface (older apps).
 *
 * Overview checks health; Processes reviews resource use; Workspaces lists apps
 * and disk use; Connections guides access across computers; Help answers questions.
 * shared/tabs.ts preserves links to moved sections.
 */
/** `params.tab` (and `params.open`) arrive with Paseo 0.11 screens; `initialTab` is for the preview. */
type DaemonProps = PluginSurfaceProps & { onNavigate?(tab: TabId, fold: Fold | null): void; shortcuts?: boolean; openConnectors?: OpenConnectors; params?: Record<string, string>; initialTab?: string; workspaceId?: string; visible?: boolean; onWatchBrowser?(workspaceId: string): void };

export function DaemonSurface(props: DaemonProps) {
  return <TokensProvider value={useUi(props.theme, props.layout.compact)}><HostsNavigationProvider navigation={props.navigation} hostId={props.host.id}><SayRoot><DaemonBody key={props.host.id} {...props} /></SayRoot></HostsNavigationProvider></TokensProvider>;
}

export function PageHeader({ title, host, tone, line, onRefresh, refreshing }: {
  title: string; host: string; tone?: Tone; line?: string; onRefresh(): void; refreshing: boolean;
}) {
  const t = useTokens();
  const statusColor = tone === "success" ? t.color.success : tone === "warning" ? t.color.warning
    : tone === "danger" ? t.color.danger : tone ? t.color.muted : undefined;
  return <PageHeading title={title} compact={t.compact} colors={t.color} statusColor={statusColor}
    caption={[host, line].filter(Boolean).join(" · ")}
    action={<Button label="Refresh" variant="ghost" icon="RefreshCw" loading={refreshing} onPress={onRefresh} />} />;
}

function DaemonBody(props: DaemonProps) {
  const t = useTokens();
  const { theme, layout } = props;
  const queryClient = useQueryClient();
  const asked = props.initialTab ?? props.params?.tab;
  const start = resolveTab(asked, props.params?.open);
  const [tab, setTab] = useState<TabId>(start.tab);
  // Which fold-out a button (or an old link) asked to open; `asked` remounts it so a second press re-opens it.
  const [fold, setFold] = useState<{ id: Fold | null; asked: number }>({ id: start.fold, asked: 0 });
  // 0.15.0: replies are Paseo toasts where the app has them; the message bar stays only for older apps.
  const [message, setMessage] = usePageSay();
  const [pairingRequested, setPairingRequested] = useState(start.fold === "private" && asked === "pair");
  const [sshRemotePort, setSshRemotePort] = useState<number | undefined>();
  const settings = useSettings(hostsSettings);
  const minutes: TunnelMinutes = settings.status === "ready" ? settings.values.tunnelMinutes : TUNNEL_MINUTES_DEFAULT;
  const status = useRpc(rpc.linkStatus), peerStatus = useRpc(peerRpc.peerStatus), healthRpc = useRpc(hostHealth), reportRpc = useRpc(processReport);
  const monitor = useMonitorRpc();
  const links = useQuery({ queryKey: ["daemon-link", props.host.id, "status"], queryFn: () => status({}), refetchInterval: 3000, retry: 1 });
  const peers = useQuery({ queryKey: ["daemon-link", props.host.id, "peers"], queryFn: () => peerStatus({}), refetchInterval: 3000, retry: 1 });
  const local = useQuery({ queryKey: ["daemon-link", props.host.id, "services"], queryFn: () => monitor.snapshot({ query: "", sort: "name", limit: 200 }), refetchInterval: 5000, retry: 1 });
  const health = useQuery({ queryKey: ["daemon-link", props.host.id, "health"], queryFn: () => healthRpc({}), refetchInterval: 20_000, retry: 1 });
  const summary = useQuery({ queryKey: [...processesKey(props.host.id), "summary"], queryFn: () => reportRpc({ limit: 1 }), refetchInterval: 20_000, retry: 1, enabled: tab === "host" });
  const check = useMutation({ mutationFn: async () => {
    const [verdict] = await Promise.all([healthRpc({ refresh: true }), tab === "connections" && refreshMachines(queryClient)]);
    return verdict;
  }, onSuccess: (verdict) => { queryClient.setQueryData(["daemon-link", props.host.id, "health"], verdict); if (tab === "host") void summary.refetch(); } });
  const apps = useMemo(() => local.data?.services.filter((process) => process.project?.shareable && !process.protectedReason) || [], [local.data]);
  const available = links.data?.cloudflared === true;
  const tunnels = links.data?.tunnels ?? [];
  const opener = useOpenService({ links, minutes });
  const refresh = () => { void local.refetch(); void links.refetch(); void peers.refetch(); void health.refetch(); };
  const pendingStops = usePendingStops(local.data);
  const { actions, stopReview, liveForceTarget, forcePlan, forceMutation, setForceTarget } = useProcessActions({ theme, rpc: monitor, snapshot: local.data, pendingStops, refresh });
  const go = (requested: TabId, nextFold: Fold | null = null, pairing = false) => {
    const next = nextFold ? FOLD_TAB[nextFold] : requested;
    if (next === tab && !nextFold && !fold.id) return;
    setMessage(null);
    setTab(next);
    setFold((previous) => ({ id: nextFold, asked: previous.asked + 1 }));
    setPairingRequested(pairing);
    props.onNavigate?.(next, nextFold);
  };
  // A link that opens this screen again while it's showing (the dot's "See heavy processes") moves it to that tab.
  const paramTab = props.params?.tab, paramOpen = props.params?.open;
  const appliedRoute = useRef({ paramTab, paramOpen });
  useLayoutEffect(() => {
    if (appliedRoute.current.paramTab === paramTab && appliedRoute.current.paramOpen === paramOpen) return;
    appliedRoute.current = { paramTab, paramOpen };
    const target = resolveTab(paramTab, paramOpen);
    if (tab === target.tab && fold.id === target.fold) return;
    setTab(target.tab);
    setFold((previous) => ({ id: target.fold, asked: previous.asked + 1 }));
  }, [paramTab, paramOpen, tab, fold.id]);
  // 0.14.0: the disk report is read (and polled) only while Workspaces shows. A check never starts by itself:
  // "Check disk space" there, Refresh on Workspaces, or the Command Center's "Check disk space" starts one.
  const disk = useDiskReport(props.host.id, tab === "workspaces");
  // 0.16.0: Workspaces is the hub: each row shows what runs there (same list as Processes) and can delete its build folders.
  const hubProcesses = useQuery({ queryKey: [...processesKey(props.host.id), "hub"], queryFn: () => reportRpc({ filter: "all", sort: "memory", limit: 200 }), refetchInterval: 20_000, retry: 1, enabled: tab === "workspaces" });
  const clearJob = useClearJob(props.host.id);
  const [deleting, setDeleting] = useState<{ tokens: string[]; asked: number } | null>(null);
  const askDelete = (tokens: string[]) => setDeleting((previous) => ({ tokens, asked: (previous?.asked ?? 0) + 1 }));
  const refreshAll = () => { check.mutate(); void queryClient.invalidateQueries({ queryKey: ["daemon-link", props.host.id] }); if (tab === "workspaces") disk.scan.mutate(); };
  // 0.15.0: a check takes a minute or two, so say when it's done (a toast, or the message bar on older apps).
  const scanState = disk.report?.scan.state;
  const lastScanState = useRef(scanState);
  useEffect(() => {
    const before = lastScanState.current;
    lastScanState.current = scanState;
    if (before !== "running" || scanState !== "done" || !disk.report) return;
    const safe = idleClearable(disk.report);
    setMessage({ tone: "success", text: safe.bytes > 0 ? `Disk check finished: about ${formatSize(safe.bytes)} looks safe to clear in ${safe.workspaces} idle workspace${safe.workspaces === 1 ? "" : "s"}.` : "Disk check finished: nothing looks safe to clear in your idle workspaces right now." });
  }, [scanState]);
  const toHelp = (next: TabId, nextFold?: Fold) => go(next, nextFold ?? null, nextFold === "private");
  const privateRoute = (port: number) => { setSshRemotePort(port); go("workspaces", "ssh"); };
  const ready = local.data?.scope?.status === "ready" && !local.isError;

  const checks: SetupCheck[] = [
    { state: links.isError ? "error" : links.data ? "ready" : "pending", title: "Tools connection", detail: links.isError ? "Could not reach the plugin on this host." : links.data ? "Connected to Tools on this host." : "Checking the connection…" },
    { state: local.isError ? "error" : ready ? "ready" : "pending", title: "Project access", detail: local.isError ? "Could not read this host’s projects. Refresh to try again." : local.data?.scope?.message || "Loading the selected host's project list…" },
    // Optional (0.12.1): a calm host with no dev server running has nothing left to do.
    { state: apps.length ? "ready" : "optional", title: apps.length ? `${apps.length} dev server${apps.length === 1 ? "" : "s"} found` : "Start a dev server", detail: "Open and port sharing need a verified Paseo project or workspace port. The running-app inventory also includes outside-project listeners." },
    { state: peers.isError ? "error" : peers.data?.peers.length || peers.data?.grants.length ? "ready" : "optional", title: peers.data?.peers.length ? `${peers.data.peers.length} paired computer${peers.data.peers.length === 1 ? "" : "s"} saved` : peers.data?.grants.length ? "Pairing code created on this host" : "Pair your own computer", detail: "Only needed for private links. A saved pairing doesn't prove the other computer is online; open its app list to check." },
    ...(peers.data?.grants.length ? [{ state: peers.data.relayState === "connected" ? "ready" : "pending", title: "Incoming private connection", detail: `Current connection: ${peers.data.relayState}. Hosts must keep running on both computers.` } satisfies SetupCheck] : []),
    { state: available ? "ready" : "optional", title: "Browser links", detail: available ? "The link helper is installed. Press Open beside a server." : "One-time setup for the Open button; skip it if you only use private links." },
  ];
  const verdict = health.data;
  const container = summary.data?.container ?? null;
  const liveLinks = tunnels.filter((tunnel) => tunnel.state === "connected").length;
  const forwards = peers.data?.forwards ?? [];
  const profiles = links.data?.profiles ?? [];
  const headerTone: Tone = links.isError ? "danger" : !verdict ? "neutral" : verdict.status === "ok" ? "success" : verdict.status === "critical" ? "danger" : verdict.status === "warning" ? "warning" : "neutral";
  // The memory basis is said here once (0.12.1), not again on Overview's Memory row.
  const headerLine = links.isError ? "Tools isn't answering" : container?.memoryLimitBytes ? `Container with a ${formatBytes(container.memoryLimitBytes)} memory limit` : summary.data?.platform === "darwin" ? "macOS, whole machine" : links.data ? "Connected" : "Connecting…";
  const showHealth = tab === "host" || links.isError;
  const pad = layout.compact ? SPACE.md : SPACE.section;
  const foldOpen = (id: Fold) => fold.id === id;
  const foldKey = (id: Fold) => `${id}-${fold.id === id ? fold.asked : "closed"}`;

  return (
    <ToolsFrame theme={theme} compact={layout.compact} hostId={props.host.id} hostLabel={props.host.label} workspacePanel={!!props.workspaceId} tab={tab} go={go}>
    {tab === "settings" ? <ToolsSettings {...props} selected={fold.id} go={go} /> :
      tab === "skills" ? <SkillsSurface theme={theme} host={props.host} layout={layout} /> :
      tab === "instructions" ? <AgentInstructions key={props.host.id} hostId={props.host.id} hostLabel={props.host.label} theme={theme} compact={layout.compact} /> :
      tab === "memories" ? <MemoriesSurface theme={theme} host={props.host} layout={layout} /> :
      tab === "connectors" ? <McpSurface theme={theme} host={props.host} layout={layout} embedded workspaceLinks={<ConnectorWorkspaces {...props} />} /> :
    <ScrollView style={{ flex: 1, minWidth: 0 }} contentContainerStyle={{ padding: pad, paddingBottom: SPACE.section * 2, width: "100%", alignSelf: "center" }}>
      <PageHeader title={TAB_LABELS[tab]} host={props.host.label} tone={showHealth ? headerTone : undefined} line={showHealth ? headerLine : undefined} onRefresh={refreshAll} refreshing={check.isPending} />
      <View style={{ height: SPACE.md }} />
      {(tab === "host" || tab === "processes" || tab === "usage") && <ContextSettings {...props} surface={tab} go={go} />}
      {message ? <MessageBar theme={theme} tone={message.tone} text={message.text} /> : null}
      <View style={{ gap: t.space.xl }}>
        {links.isError && tab !== "processes" && tab !== "help" && <Notice icon="WifiOff" tone="danger" action={<Button label="Retry connection" onPress={refresh} />}>{errorMessage(links.error)}</Notice>}
        {local.isError && tab === "workspaces" && <Notice icon="CircleAlert" tone="danger" action={<Button label="Refresh projects" onPress={refresh} />}>{errorMessage(local.error)}</Notice>}
        {local.data?.scope?.status === "unavailable" && tab === "workspaces" && <Notice icon="ShieldAlert" tone="warning" action={<Button label="Refresh project access" onPress={refresh} />}>{local.data.scope.message}</Notice>}
      </View>
      {tab === "overview" ? <ToolsOverview theme={theme} compact={layout.compact} hostId={props.host.id}
        checks={checks} go={toHelp} fold={fold} openPairing={() => go("connections", "private", true)} /> : null}
      {tab === "host" ? <HostTab theme={theme} compact={layout.compact} hostId={props.host.id} verdict={verdict} report={summary.data} physicalMemory={local.data?.system.memory}
        openDiskBrowser={fold.id === "disk-browser"} devServers={apps.length} liveLinks={liveLinks} setupDone={ready && !links.isError} go={toHelp} say={setMessage} /> : null}
      {tab === "usage" ? <HostUsage {...props} go={go} /> : null}
      {tab === "processes" ? <ProcessesTab theme={theme} compact={layout.compact} hostId={props.host.id} say={setMessage} issues={verdict?.issues ?? []} onChanged={() => void health.refetch()} /> : null}
      {tab === "help" ? <HelpTab theme={theme} compact={layout.compact} go={toHelp} minutes={formatMinutes(minutes)} shortcuts={!!props.shortcuts} /> : null}
      {tab === "connections" ? <View style={{ gap: SPACE.section }}>
        <SectionTabs name="Machine inventory" compact={layout.compact} colors={t.color}
          tabs={[{ id: "computers", label: "Computers", icon: "Monitor" }, { id: "sandboxes", label: "Sandboxes", icon: "Box" }]}
          active={fold.id === "sandboxes" ? "sandboxes" : "computers"}
          onSelect={id => go("connections", id === "sandboxes" ? "sandboxes" : null)} />
        {fold.id === "sandboxes" ? <SandboxesSection key={props.host.id} hostId={props.host.id} /> : <>
          <CrossDaemonSection theme={theme} layout={layout} />
          <ManagedFolders key={props.host.id} hostId={props.host.id} />
          <Text style={t.text.body}>Choose Machine beside a chat’s composer. Open Review machine setup in its Command Center to compare folders and revisions.</Text>
          <Accordion theme={theme}>
            <AccordionItem key={foldKey("add-machine")} open={foldOpen("add-machine")} theme={theme} compact={layout.compact} icon="Monitor" title="Add machine" summary="Pair a computer or start a cloud worker">
              <Text style={t.text.bodyStrong}>Connect a computer</Text>
              <Text style={t.text.body}>Run <Text selectable>paseo daemon pair</Text> on the new computer. In Paseo’s host picker choose Add host → Paste pairing link. Then turn on agent access under Your computers.</Text>
              <Text style={t.text.bodyStrong}>Add a Modal worker</Text>
              <Text style={t.text.body}>Choose the account, CPU, memory and image for a Linux command worker on {props.host.label}.</Text>
              <Button label="Open Modal sandboxes" onPress={() => go("connections", "sandboxes", true)} />
            </AccordionItem>
          </Accordion>
          <View style={{ gap: SPACE.sm }}>
            <SectionTitle theme={theme} icon="ShieldCheck">Other ways to connect</SectionTitle>
            <Text style={t.text.caption}>Private app and file grants and SSH forwards are separate from agent access above. SSH recovery is for an offline computer and always asks first.</Text>
          </View>
          <Accordion theme={theme}>
            <AccordionItem key={foldKey("private")} theme={theme} compact={layout.compact} icon="Laptop" title="Private apps and project files" summary={forwards.length ? `${forwards.length} private link${forwards.length === 1 ? "" : "s"} open · nothing is published` : "Pair with your own computer; nothing is published"} open={foldOpen("private")}>
              <Text style={t.text.body}>Switch Paseo's host picker to your own computer, then pair it with {props.host.label}. Its dev servers then open at 127.0.0.1 on your computer.</Text>
              {apps.length ? apps.map((app) => (
                <View key={processKey(app)} style={{ gap: t.space.xs }}>
                  <Text style={t.text.bodyStrong}>{app.project?.name || app.name}</Text>
                  <PrivateRow ports={app.ports} forwards={forwards} onSsh={privateRoute} onPair={() => go("workspaces", "private", true)} />
                </View>
              )) : null}
              <Peers initialView={pairingRequested ? "pair" : "apps"} hostId={props.host.id} hostLabel={props.host.label} onBrowserLink={() => go("workspaces")} onGuide={() => go("help")} />
            </AccordionItem>
            <AccordionItem key={foldKey("ssh")} theme={theme} compact={layout.compact} icon="KeyRound" title="SSH port forwards" summary={profiles.length ? `${profiles.length} saved forward${profiles.length === 1 ? "" : "s"}` : "For a host you already reach with SSH"} open={foldOpen("ssh")}>
              <Text style={t.text.body}>Save a forward on your own computer's daemon: the server then answers at 127.0.0.1 on your laptop and nothing is published. Pairing is simpler when both computers run Paseo.</Text>
              <Connections profiles={profiles} states={links.data?.connections || []} refresh={() => { void links.refetch(); }} initialRemotePort={sshRemotePort} />
            </AccordionItem>
            <AccordionItem key={foldKey("recovery")} theme={theme} compact={layout.compact} icon="LifeBuoy" title="SSH recovery for an offline computer" summary="Saved SSH connections on this runner · no automatic recovery" open={foldOpen("recovery")}><RecoverySection {...props} /></AccordionItem>
          </Accordion>
        </>}
      </View> : null}
      {tab === "workspaces" && <View style={{ gap: t.space.xl }}>
        <Accordion theme={theme}>
          <AccordionItem key={foldKey("tree")} theme={theme} compact={layout.compact} icon="FolderTree" title="Workspace tree" open={foldOpen("tree")}>
            <WorkspaceTree key={props.host.id} theme={theme} host={props.host} navigation={props.navigation} />
          </AccordionItem>
        </Accordion>
        <ServiceTable theme={theme} compact={layout.compact} services={local.data?.services ?? []} processes={hubProcesses.data?.processes ?? []} workspaces={disk.report?.workspaces ?? []} actions={actions} loading={local.isPending} failed={local.isError} renderOpen={(app) => {
          const ports = app.project?.shareable && !app.protectedReason ? app.ports.filter((port) => !app.project?.shareablePorts || app.project.shareablePorts.includes(port)) : [];
          return ports.length ? <OpenRow concise theme={theme} ports={ports} tunnels={tunnels} minutes={minutes} available={available} opener={opener} onSetup={() => opener.installLinks()} installing={opener.installing} onPrivate={privateRoute} /> : <Text style={t.text.caption}>Opening is unavailable: this app has no verified shareable project port.</Text>;
        }} />
        <DiskCard theme={theme} report={disk.report} loading={disk.query.isPending} scanning={disk.scan.isPending} onScan={() => disk.scan.mutate()} onCaches={() => go("workspaces", "caches")} onDelete={clearJob.running ? undefined : askDelete} askNow={fold.id === "cleanup"} onAsked={() => go("workspaces")} />
        <WorkspaceList theme={theme} compact={layout.compact} report={disk.report} processes={hubProcesses.data?.processes ?? []} onWatchBrowser={props.onWatchBrowser} say={setMessage} onDelete={clearJob.running ? undefined : askDelete} job={clearJob.job} />
        {deleting ? <DeleteDialog key={deleting.asked} theme={theme} tokens={deleting.tokens} open onClose={() => setDeleting(null)} onStarted={(job) => clearJob.follow(job)} /> : null}
        <Accordion theme={theme}>
          {disk.report && disk.report.scan.state !== "never" ? (
            <AccordionItem key={foldKey("caches")} theme={theme} compact={layout.compact} icon="Archive" title="Shared caches and temporary files" summary={disk.report.caches.length ? `${formatSize(disk.report.caches.reduce((sum, group) => sum + group.totalBytes, 0))} · package downloads, tool caches, old browser downloads, /tmp leftovers` : disk.report.scan.state === "running" ? "Checking…" : "Nothing found"} open={foldOpen("caches")}>
              <CacheList theme={theme} groups={disk.report.caches} compact={layout.compact} />
            </AccordionItem>
          ) : null}
          {tunnels.length > 0 ? (
            <AccordionItem key={foldKey("links")} theme={theme} compact={layout.compact} icon="Globe" title="Browser links you've opened" summary={`${tunnels.length} on this host · ${liveLinks} live · Open adds ${formatMinutes(minutes)}`} open={foldOpen("links")}>
              {tunnels.map((tunnel) => <TunnelCard key={tunnel.id} tunnel={tunnel} minutes={minutes} onExtend={opener.extendLink} onClose={opener.closeLink} busy={opener.extending || opener.closing} />)}
            </AccordionItem>
          ) : null}
        </Accordion>
        <QuietLine theme={theme} icon="Info">App links remain restricted to verified project ports. Stop is reviewed separately. Link length is under Settings → Tools.</QuietLine>
      </View>}
      {stopReview}
      <ForceStopModal theme={theme} target={liveForceTarget} plan={forcePlan} busy={forceMutation.isPending} onCancel={() => setForceTarget(null)} onConfirm={(process) => forceMutation.mutate(process)} />
    </ScrollView>}
    </ToolsFrame>
  );
}

/** The private-route footer: what to forward, and where to go to do it. */
function PrivateRow({ ports, forwards, onSsh, onPair }: { ports: readonly number[]; forwards: readonly { remotePort: number; localPort: number }[]; onSsh(port: number): void; onPair(): void }) {
  const t = useTokens();
  return (
    <View style={{ gap: t.space.sm, borderTopWidth: 1, borderTopColor: t.color.borderSubtle, paddingTop: t.space.sm }}>
      {ports.map((port) => {
        const forward = forwards.find((item) => item.remotePort === port);
        return (
          <View key={port} style={{ gap: t.space.xs }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.sm, flexWrap: "wrap" }}>
              <Text style={t.text.bodyStrong}>remote :{port} → your 127.0.0.1:{forward ? forward.localPort : port}</Text>
              <StatusPill tone={forward ? "ok" : "neutral"} label={forward ? "Forward active" : "Not forwarded"} />
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.space.sm }}>
              <Button label="SSH forward…" variant="primary" icon="Terminal" accessibilityLabel={`Save an SSH forward for port ${port}`} onPress={() => onSsh(port)} />
              <Button label="Paired-host link…" icon="Laptop" accessibilityLabel={`Open port ${port} through a paired host`} onPress={onPair} />
            </View>
          </View>
        );
      })}
    </View>
  );
}
