import * as Lucide from "lucide-react";
import { defaults as modalDefaults } from "../../shared/modal-setup";
export { getPaseoClient, useProjects, useWorkspaces, useAgents, useProject } from "./sidebar-fixture";
import { sidebarAgent, useWorkspace as sidebarWorkspace } from "./sidebar-fixture";
import type { Ref } from "../../client/sidebar-hierarchy";
import { headlessFixture, fixtureHosts } from "./headless-fixtures";
import React, { useCallback, useEffect, useState } from "react";
import { Pressable, Switch, Text, TextInput, View } from "react-native";
export { TextInput, ScrollView } from "react-native";
export function ExternalLink({ href, children, accessibilityLabel }: { href: string; children: React.ReactNode; accessibilityLabel?: string }) {
  return <a href={href} aria-label={accessibilityLabel}>{children}</a>;
}
const createdFolders = new Map<string, Set<string>>(), createdProjectFiles = new Map<string, Set<string>>();
function projectPaths(store: Map<string, Set<string>>, projectId: string) {
  const paths = store.get(projectId) ?? new Set<string>(); store.set(projectId, paths); return paths;
}
const editedFiles = new Map<string,string>(), removedFiles = new Set<string>();
export const copyText = (text:string) => navigator.clipboard.writeText(text);
export const Markdown = ({children}: any) => <Text>{children}</Text>;
export const defineSubscription = <T,>(value:T) => value;
export const defineTranslations = (value:any) => ({...value, message:(key:string)=>value.resources.en[key] || key});
export const useTranslation = (messages:any) => ({t:messages.message, locale:"en"});
export const useComposers = () => [];
export const useSubscription = () => ({status:"live"});
export function defineRpc<T>(contract: T) { return contract; }
export function defineSettings<T>(definition: T) { return definition; }
export function settingsRpc(id: string) { return { read: { name: `settings.${id}.read` }, write: { name: `settings.${id}.write` }, reset: { name: `settings.${id}.reset` } }; }
const peer = { id: "7b5dccce-8405-4681-8278-466501de93c0", label: "Development server" };
let forwards: { id: string; peerId: string; remotePort: number; localPort: number }[] = [];
import { createPortal } from "react-dom";
import { HOUSEKEEPING_DEFAULTS } from "../../shared/housekeeping";
import { matchesProcess, processOrder } from "../../shared/processes";
import { inventory, findings, noteAdd, notePreview } from "../../shared/memories/contracts";
import { skillsCatalog, skillDetail, skillsUsage, skillsInventory, skillsWorkspace } from "../../shared/memories/skill-contracts";
import { DiskReportSchema } from "../../shared/disk";
import { clearItem, workspaceUsage } from "../resource-table-fixtures";
import { composeAskMessage } from "../../shared/ask";
const params = new URLSearchParams(location.search);
const empty = params.has("empty"), failed = params.has("error"), unverified = params.has("unverified"), tunnelFail = params.has("tunnelfail"), busy = params.has("busy"), mac = params.has("mac");
const longnames = params.has("longnames"), nodisk = params.has("nodisk");
const projects = [{ id: "website", name: longnames ? "Website-with-a-deliberately-long-project-name-for-layout-review" : "Website", path: "~/projects/website" }, { id: "api", name: "API service", path: "~/projects/api" }];
const grant = { id: "00000000-0000-4000-8000-000000000001", label: "My laptop", projectIds: [] as string[] };
const preview = { token: "00000000-0000-4000-8000-000000000002", project: projects[0], head: "a1b2c3d4".repeat(5), commits: 24, bytes: 245760, sha256: "a".repeat(64), expiresAt: Date.now() + 600000 };
let history: any[] = [];
(window as any).__fixtureCalls = [];
/** Every URL a reserved tab was sent to; the real `window.open` is stubbed so headless runs stay deterministic. */
(window as any).__fixturePopups = [] as { opened: number; finished: string | null; closed: boolean }[];
(window as any).open = (url: string) => {
  const record = { opened: Date.now(), finished: null as string | null, closed: false };
  (window as any).__fixturePopups.push(record);
  if (url !== "about:blank") { record.finished = url; return { location: { replace() {} }, close() {}, opener: null }; }
  return { location: { replace(next: string) { record.finished = next; } }, close() { record.closed = true; }, opener: null };
};
const processes: any[] = Array.from({ length: 64 }, (_, index) => {
  const app = index < 2, agent = index === 2;
  const project = projects[index % 2];
  return { pid: 1000 + index, ppid: 900, name: agent ? "codex" : app ? (index === 0 ? "next-server" : "vite") : "node", command: agent ? "codex" : "node project-task.js", cwd: project.path,
    state: "sleeping", cpuPercent: 30 - index / 3, rssBytes: (65 - index) * 1e6, memoryPercent: 0.5, ageSeconds: index * 60 + 80,
    ports: app ? [3000 + index] : [], impact: "normal", reasons: [],
    service: app ? { kind: "dev-server", label: index === 0 ? "Next.js" : "Vite", confidence: "high", reasons: ["Recognized framework"] } : null,
    project: { ...project, workspace: longnames ? "Sandbox with a deliberately long workspace name" : "main", kind: agent ? "agent" : app ? "dev-server" : "project-tool", shareable: app, canStop: app },
    actionable: app, actionToken: app ? `synthetic-action-${1000 + index}` : null, protectedReason: app ? null : agent ? "Manage this agent in its Paseo agent tab." : "Only verified project dev servers can be stopped here.",
  };
});
processes.push({ ...processes[0], pid: 8100, name: "python3", command: "python3 -m http.server 8000", project: null, cwd: "~/scratch/http-demo", cpuPercent: 0, rssBytes: 20e6, ports: [8000], service: { kind: "dev-server", label: "Python HTTP server", confidence: "high", reasons: ["Exact -m http.server command"] }, actionable: true, actionToken: "synthetic-http-server", protectedReason: null });
/** Fixture tunnels: starting for ~1.2 s, then connected (or error with ?tunnelfail). The URL never contains the real provider's domain. */
type FixtureTunnel = { id: string; port: number; state: string; message: string; createdAt: number; expiresAt: number; url: string | null };
let tunnels: FixtureTunnel[] = [];
let installed = !empty;
let tunnelSequence = 0;
let budgetValues = { limits: {} };
let predictionsRevision = 1, predictionMode = "automatic";
let budgetRevision = 1;
let settings: any = { closeTunnelsOnArchive: true, panelScope: "workspace", snapshotIntervalSeconds: 30, backgroundHealthChecks: true, showComposerPill: true, tunnelMinutes: Number(params.get("minutes") || 120), maxHeavyJobs: 4, autoStopRunaways: false, housekeeping: { ...HOUSEKEEPING_DEFAULTS, enabled: !params.has("hkoff"), dryRun: !params.has("hklive") },
  watchedServices: busy ? [{ id: "omniroute-ai-router", name: "OmniRoute (AI Router)", url: "http://router.example.test/health", expectedStatus: null }, { id: "status-page", name: "Status page", url: "https://status.example.com/health", expectedStatus: 200 }] : [] };
const GB = 1024 ** 3, MB = 1024 ** 2;
/** Fixture processes for the Processes tab: a fleet container (or a Mac with ?mac); ?busy adds a runaway and a crowd of jobs. */
const owner = (kind: string, label: string, project: string | null = null, workspace: string | null = null) => ({ kind, label, project, workspace });
const prow = (pid: number, name: string, extra: any = {}) => ({ pid, ppid: 1, name, command: name, cwd: "~/projects/website", state: "sleeping", cpuPercent: 1, cpuSustained: 1, hotSeconds: 0, rssBytes: 80 * MB, memoryPercent: 1, ageSeconds: 3600, ports: [], job: null, jobRoot: false, tree: { count: 1, cpuPercent: 1, rssBytes: 80 * MB }, owner: owner("other", "Outside Paseo"), flags: [], stoppable: !extra.protectedReason, protectedReason: null, actionToken: extra.protectedReason ? null : `synthetic-action-${pid}`, outsidePaseo: true, ...extra });
const stoppable = { stoppable: true, protectedReason: null };
const website = owner("project", "Website · main", "Website", "main"), api = owner("project", "API service · fix-auth", "API service", "fix-auth");
const fixtureChat = (api = false) => ({ id: api ? "00000000-0000-4000-8000-000000000005" : "00000000-0000-4000-8000-000000000004", title: api ? "Test the API service" : "Build the Website", status: "running", workspaceId: api ? "ws-api-fixture" : "ws-fixture", workspace: api ? "fix-auth" : "main", project: api ? "API service" : "Website", workspacePath: api ? "/home/fixture/projects/api" : "/home/fixture/projects/website", where: api ? "API service · fix-auth" : "Website · main" });
function processRows() {
  const rows = [
    prow(4402, "tsc", { ...stoppable, chat: fixtureChat(), command: "node ~/projects/website/node_modules/.bin/tsc --noEmit", cpuPercent: busy ? 99.4 : 3, cpuSustained: busy ? 98 : 3, hotSeconds: busy ? 260 : 0, rssBytes: (busy ? 2100 : 640) * MB, memoryPercent: busy ? 27 : 8, ageSeconds: busy ? 420 : 40, job: { kind: "typecheck", label: "TypeScript" }, jobRoot: true, owner: website, tree: { count: 1, cpuPercent: busy ? 99.4 : 3, rssBytes: (busy ? 2100 : 640) * MB }, flags: busy ? [{ code: "cpu-runaway", text: "Has used a full CPU core for 4 min" }] : [] }),
    prow(4310, "next", { ...stoppable, chat: fixtureChat(), command: "node ~/projects/website/node_modules/.bin/next dev", cpuPercent: 12, rssBytes: 910 * MB, memoryPercent: 11.6, ports: [3000], job: { kind: "dev-server", label: "Next.js" }, jobRoot: true, owner: website, ageSeconds: 7400, tree: { count: 3, cpuPercent: 14, rssBytes: 1300 * MB } }),
    prow(4520, "vitest", { ...stoppable, chat: fixtureChat(true), command: "node ~/projects/api/node_modules/.bin/vitest run", cwd: "~/projects/api", cpuPercent: busy ? 64 : 0.4, rssBytes: 420 * MB, memoryPercent: 5.3, job: { kind: "test", label: "Vitest" }, jobRoot: busy, owner: api, ageSeconds: 95, tree: { count: 5, cpuPercent: busy ? 230 : 1, rssBytes: 1600 * MB } }),
    prow(4600, "vite", { ...stoppable, chat: fixtureChat(true), command: "node ~/projects/api/node_modules/.bin/vite", cwd: "~/projects/api", cpuPercent: 4, rssBytes: 300 * MB, memoryPercent: 3.8, ports: [5173], job: { kind: "dev-server", label: "Vite" }, jobRoot: true, owner: api, ageSeconds: 5000 }),
    prow(100, "Paseo Daemon", { command: "Paseo Daemon", cwd: "~", cpuPercent: 2.1, rssBytes: 306 * MB, memoryPercent: 3.9, ageSeconds: 83868, owner: owner("paseo", "Paseo daemon"), protectedReason: "Part of Paseo, so it can't be stopped here." }),
    prow(170, "plugin-process", { command: "node …/@getpaseo/server/dist/server/server/plugins/plugin-process.js", cwd: "~", rssBytes: 200 * MB, memoryPercent: 2.5, owner: owner("paseo", "Paseo plugin"), protectedReason: "Part of Paseo, so it can't be stopped here." }),
    prow(4400, "claude", { command: "claude", rssBytes: 380 * MB, memoryPercent: 4.8, owner: owner("agent", "Agent · Website · main", "Website", "main"), protectedReason: "An agent. Stop it from its chat in Paseo." }),
    prow(36, "stream-bridge", { command: "python3 /usr/local/bin/stream-bridge.py", cwd: "/", rssBytes: 10 * MB, memoryPercent: 0.1 }),
  ];
  if (busy) rows.push(prow(4700, "npm", { ...stoppable, command: "npm run build", cwd: "~/projects/website", cpuPercent: 0.5, job: { kind: "build", label: "Build" }, jobRoot: true, owner: owner("paseo-started", "Started from Paseo"), tree: { count: 6, cpuPercent: 180, rssBytes: 1900 * MB } }));
  return rows;
}
let actions: any[] = busy ? [{ at: Date.now() - 600_000, action: "stop", source: "processes", pid: 4211, name: "next", owner: "Website · main", status: "signaled", signaled: 3, message: "" }, { at: Date.now() - 590_000, action: "auto-force-stop", source: "processes", pid: 4211, name: "next", owner: "Website · main", status: "signaled", signaled: 1, message: "" }] : [];
function report(input: any) {
  let rows = processRows();
  rows = rows.filter((row) => matchesProcess(row, input));
  rows.sort(processOrder(input.sort ?? "memory", input.filter === "jobs", input.direction));
  const limitBytes = 7.33 * GB, used = busy ? 6.9 * GB : 3.1 * GB;
  const container = mac ? null : { memoryLimitBytes: limitBytes, memoryUsedBytes: used, memoryPercent: Math.round((used / limitBytes) * 1000) / 10, cpuLimitCores: null, cpuCoresUsed: busy ? 5.4 : 1.2, cpuPercent: busy ? 67 : 15, psiMemorySome10: 0, psiCpuSome10: 0, oomKills: 0, pressure: busy ? "critical" : "normal", reasons: busy ? ["using 94% of this container's 7.3 GB memory limit"] : [] };
  const runaways = busy ? [
    { code: "memory-near-limit", severity: "critical", title: "This container's memory is nearly full: 6.9 GB of its 7.3 GB limit.", pids: [], cwd: null },
    { code: "too-many-jobs", severity: "warning", title: "5 heavy jobs are running, above your warning threshold of 4. Builds, tests and dev servers compete for the same CPU. This warning never stops jobs.", pids: [4402, 4310, 4520, 4600, 4700], cwd: null },
    { code: "cpu-runaway", severity: "warning", title: "tsc (PID 4402) has used a full CPU core for 4 min.", pids: [4402], cwd: "~/projects/website" },
  ] : [];
  return {
    checkedAt: Date.now(), platform: mac ? "darwin" : "linux", supported: true, sampling: false,
    host: { cores: 8, cpuPercent: busy ? 91 : 18, load1: busy ? 9.4 : 1.1, memoryTotalBytes: mac ? 32 * GB : 64 * GB, memoryUsedBytes: mac ? 19 * GB : 21 * GB, cpuPressure: busy ? "high" : "normal", memoryPressure: busy ? "critical" : "normal" },
    container, memoryBasis: container ? "container" : "machine", memoryBasisBytes: container ? limitBytes : 32 * GB,
    heavyJobs: { count: busy ? 5 : 3, limit: settings.maxHeavyJobs, pids: [] }, runaways,
    processes: rows.slice(input.offset || 0, (input.offset || 0) + (input.limit || 25)), total: processRows().length, matched: rows.length,
    paseoBytes: 506 * MB, projectsVerified: !unverified, warnings: [], recentActions: actions.slice(0, 5),
  };
}
const watched = () => busy ? [
  { id: "omniroute-ai-router", name: "OmniRoute (AI Router)", target: "router.example.test/health", state: "slow", latencyMs: 4200, usualMs: 110, status: 200, checkedAt: Date.now(), message: "OmniRoute (AI Router) is slow: 4.2 s, usually 110 ms.", history: [110, 95, 120, 105, 130, 2900, 4200].map((latencyMs, i) => ({ at: i, state: latencyMs > 2000 ? "slow" : "up", latencyMs })) },
  { id: "status-page", name: "Status page", target: "status.example.com/health", state: "up", latencyMs: 180, usualMs: 170, status: 200, checkedAt: Date.now(), message: "Status page answered in 180 ms.", history: [160, 170, 180, 175, 180].map((latencyMs, i) => ({ at: i, state: "up", latencyMs })) },
] : [];
const demoPlugins = new Set(params.has("disabledZeroSub") ? ["tree-sidebar"] : ["tree-sidebar", "zerosub"]);
let revision = 1;
let controlsRevision = 1;
let controlsValues = { contextWarningPercent: 80, classifierProvider: "", classifierModel: "", categories: {} };
let instructionRevision = 1, defaultPrompt = "", inventoryReads = 0;
let modalPrefs = modalDefaults, modalRevision: string | null = null;
const stub = async (name: string, input: any) => {
  if (name === "daemon-link.pages.read") {
    const html = sessionStorage.getItem("fixture-chat-page-" + input.agentId);
    return { html, revision: html ? "fixture-saved" : null, path: "/fixture/pages/index.html" };
  }
  if (name === "assistants") {
    if (input.op === "list") return {bots:[{id:"primary",name:"Assistant",primary:true,role:"Assistant",memoryEnabled:true,portrait:"riverStone",color:"#80B9E8",hostId:"Studio",agentId:"review"}],registeredHostIds:["Studio"],reachableHostIds:["Studio"]};
    if (input.op === "open") return {agent:{kind:"agent",id:"review",hostId:"Studio",key:JSON.stringify(["Studio","review"])}};
  }
  (window as any).__fixtureCalls.push({ name, input: name === "daemon-link.modal.account" ? "[masked]" : input });
  if (name === "daemon-link.chat-checkout" || name === "daemon-link.peer-checkout") {
    const remote = name === "daemon-link.peer-checkout";
    if (remote && params.has("offline")) throw Error("Offline");
    return { directory: remote ? "/Users/demo/projects/design" : "/srv/projects/design",
      state: "git", branch: remote ? "main" : "feature/forms", commit: (remote ? "b" : "a").repeat(40),
      setupFiles: ["paseo.json", "pnpm-lock.yaml"], tracked: remote ? 0 : 2, untracked: 0 };
  }
  if (params.has("managed") && name.startsWith("daemon-link.browser.managed.")) {
    const response = await fetch("/__managed-browser/rpc", { method: "POST", headers: { "Content-Type": "application/json", "x-hosts-fixture": "owned-browser-test" }, body: JSON.stringify({ name, input }) });
    const result = await response.json(); if (!response.ok) throw new Error(result.error); return result;
  }
  if (name === "daemon-link.recommendations.list" && params.has("inventoryRetry") && inventoryReads++ === 0) throw new Error("Host unavailable");
  if (name === "daemon-link.recommendations.list") return ["tree-sidebar", "zerosub", "genui"].map(id => ({
    id, state: demoPlugins.has(id) ? "running" : id === "zerosub" ? "disabled" : "available",
  }));
  if (name === "daemon-link.recommendations.install") {
    demoPlugins.add(input.id);
    return { id: input.id, state: "running" };
  }
  if (name === "daemon-link.modal.setup") return { prefs: modalPrefs, revision: modalRevision, tokenRevision: null };
  if (name === "daemon-link.modal.preferences") {
    modalPrefs = input.prefs; modalRevision = String(++revision);
    return { prefs: modalPrefs, revision: modalRevision };
  }
  if (name === "daemon-link.modal.account") throw Error("The preview does not connect to Modal.");
  if (name === "daemon-link.sandboxes.list") return params.has("populated") ? [
    { name: "build-worker", size: "standard", phase: "running", generation: 1, id: "sb-fixture", image: null, previousImages: [] },
    { name: "ui-checks", size: "small", phase: "paused", generation: 1, id: null, image: "im-fixture", previousImages: [] },
  ] : [];
  if (name === "daemon-link.sandboxes.account") return { connected: true };
  if (name === "daemon-link.credentials.list") return { available: true, entries: [{ name: "DEMO_LOGIN", kind: "login" }] };
  if (name === "daemon-link.guest.status") return { active: false, directAvailable: true, state: "closed", url: null, prompts: [] };
  const checkedAt = "2026-12-06T10:00:00Z";
  if (name === skillsWorkspace.name) return { directory: "/projects/website", used: [], agents: [{ agent: "claude", skills: [
    { skillId: "sk_0123456789abcdef01234567", name: "layout-review", description: "Review spacing and usability", scope: "project", state: "on", shadows: [] },
  ] }], notes: [] };
  if (name === skillsCatalog.name) return skillsCatalog.output.parse({ bbSkills: ["guided-product-ui", "layout-review"], entries: [] });
  if (name === notePreview.name) return notePreview.output.parse({ title: "Layout review", targets: [
    { id: "fixture", agent: "codex", kind: "append", label: "Design library instructions", path: "/projects/library/AGENTS.md" },
  ] });
  if (name === noteAdd.name) throw new Error("Saving notes is disabled in the fictional preview.");
  if (name === skillsUsage.name) return skillsUsage.output.parse({
    days: input.days, firstDay: "2026-11-07", lastDay: "2026-12-06", rows: [],
    totals: { uses: 0, claude: 0, codex: 0, typed: 0 }, state: { state: "off" },
  });
  if (name === "daemon-link.projects.index") return {projects:[{id:"design",name:"Design library",root:"/projects/library"},{id:"studio",name:"Studio",root:"/projects/studio"}]};
  if (name === "daemon-link.projects.create-folder" || name === "daemon-link.projects.create-file") {
    const leaf=String(input.name).trim(), parent=String(input.path);
    if (!leaf || leaf === "." || leaf === ".." || /[/\\\x00-\x1f]/u.test(leaf)) throw Error("Enter one name without path separators.");
    const path=[parent,leaf].filter(Boolean).join("/");
    const folders=projectPaths(createdFolders,input.projectId), files=projectPaths(createdProjectFiles,input.projectId);
    if (folders.has(path) || files.has(path) || ["src","README.md","src/tokens.ts"].includes(path)) throw Error("A file or folder already uses this name.");
    (name.endsWith("create-file") ? files : folders).add(path);
    return {path};
  }
  if (name === "daemon-link.projects.directory") {
    const folders=projectPaths(createdFolders,input.projectId), files=projectPaths(createdProjectFiles,input.projectId);
    const children=(paths:Set<string>,kind:string)=>[...paths].filter(path=>path.split("/").slice(0,-1).join("/")===input.path).map(path=>({name:path.split("/").pop()!,kind}));
    const entries=(folders.has(String(input.path))?[]:input.path?[{name:"tokens.ts",kind:"file"}]:[{name:"src",kind:"folder"},{name:"README.md",kind:"file"}])
      .concat(children(folders,"folder"),children(files,"file"))
      .filter(item=>!removedFiles.has([input.path,item.name].filter(Boolean).join("/")));
    return {entries,total:entries.length,next:null};
  }
  if (name === "daemon-link.projects.search") return {paths: ["src/tokens.ts","README.md",...projectPaths(createdProjectFiles,input.projectId)].filter(path=>path.toLowerCase().includes(String(input.query).toLowerCase()) && !removedFiles.has(path)),partial:false};
  if (name === "daemon-link.projects.change") {
    const path=String(input.path), change=input.change as {kind:string;text?:string;confirmedPath?:string};
    if(change.kind==="remove" && change.confirmedPath===path) removedFiles.add(path);
    else if(change.kind==="save") editedFiles.set(path,change.text??"");
    return {backup:".memories-backup/fixture/copy.bak"};
  }
  if (name === "daemon-link.projects.file" && projectPaths(createdProjectFiles,input.projectId).has(String(input.path)) && !editedFiles.has(String(input.path))) return {text:"",truncated:false,bytes:0,revision:"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"};
  if (name === "daemon-link.projects.file") return {text:editedFiles.get(String(input.path))??"export const spacing = 12;",truncated:false,bytes:26,revision:"a".repeat(64)};
  if (name === "daemon-link.projects.mcp") return {servers:[{name:"Design database",source:".mcp.json"}],unavailable:[]};
  if (name === "daemon-link.ai-plugins.list") return {plugins:[{id:"claude-layout",name:"Layout review",description:"layout-review@studio",status:"Claude Code · Installed"}],unavailable:[]};
  if (name === "daemon-link.plugins.installed") return [{ id: "daemon-link", name: "Superpowers", description: "Host tools", status: "running" }];
  if (name === skillsInventory.name || name === skillDetail.name) {
    const path = "/projects/library/.agents/skills/layout-review";
    const skill = { id: "sk_0123456789abcdef01234567", name: "layout-review", folder: "layout-review", path,
      description: "Review long labels, touch targets and focus order across layouts.", locations: [{ path, root: "project-agents" }],
      provenance: "local", scope: "project", projectPath: "/projects/library", access: "read-only", readBy: ["codex"],
      modifiedAt: Date.UTC(2026, 10, 2), files: 1, bytes: 140, listing: { claude: 0, codex: 44 }, can: {} };
    if (name === skillDetail.name) return skillDetail.output.parse({ skill, body: "# Layout review\n\nCheck keyboard focus before approving the layout.",
      fileList: [{ path: "SKILL.md", bytes: 140, kind: "text", executable: false }] });
    const populated = params.has("populated");
    return skillsInventory.output.parse({ checkedAt, skills: populated ? [skill] : [], usage: { state: "off" },
      counts: { skills: Number(populated), places: Number(populated), projects: Number(populated), accounts: 0 } });
  }
  if (name === inventory.name) return inventory.output.parse({
    checkedAt, accounts: [], sources: [], counts: { claudeMemoryFolders: 0, claudeMemoryFiles: 0, codexHomes: 0, projects: 0, sources: 0, bytes: 0 },
  });
  if (name === findings.name) return findings.output.parse({
    checkedAt, findings: [], nextStep: { title: "No findings", detail: "" }, symbolScan: { state: "off" },
  });
  if (name.startsWith("paseo-mcp.")) {
    switch (name) {

      case "paseo-mcp.matrix": return params.has("populated") ? {
        servers: ["Design library", "Project tracker", "Release notes"].map(name => ({ name, transport: "http", detail: "https://example.test/mcp", authStyle: "oauth-or-none", inlineCredentialsIn: [], presentIn: ["example"] })),
        destinations: [{ id: "example", provider: "claude", label: "Claude", account: "", providerId: "claude", configPath: "/example/config", format: "json-mcp" }],
      } : { servers: [], destinations: [] };
      case "paseo-mcp.auth": return { accounts: [], projectServers: params.get("view") === "plugins" ? [{ name: "Mobile library", project: "Studio" }] : [] };
      case "paseo-mcp.login-status": return { sessions: [], daemonIsLocal: true, hostname: "fixture" };
      case "paseo-mcp.health-cached": return { report: { results: [], checkedAt }, checking: false };
      case "paseo-mcp.tools-cached": return { report: { servers: [], checkedAt }, checking: false };
      case "paseo-mcp.health": return { results: [], checkedAt };
      case "paseo-mcp.tools": return { servers: [], checkedAt };
      case "paseo-mcp.paseo-tools": return { injected: true, mcpEnabled: true, injectIntoAgents: true, blocker: "", browserTools: false, providers: [], tools: [], defaultTools: 0, asOf: checkedAt, checkedAt };
      case "paseo-mcp.catalog": {
        const { curatedCard } = await import("../../shared/connectors/catalog");
        const { CURATED_CATALOG } = await import("../../shared/connectors/catalog-curated");
        return { cards: CURATED_CATALOG.map(curatedCard), libraries: [], projects: [],
          team: { source: "", state: "off", refused: [], count: 0, fetchedAt: null, note: "" },
          registry: { query: "", state: "idle", count: 0, fetchedAt: null, note: "" } };
      }
      default: throw new Error("Connector operation unavailable in the read-only preview");
    }
  }
  const headless = await headlessFixture(name, input); if (headless !== undefined) return headless;
  if (name.startsWith("daemon-link.disk-browser.")) {
    const root = "/fixture/disk";
    const entries = [
      { name: "project-cache", path: root + "/project-cache", kind: "directory", allocated: 4096, measured: false, partial: false, note: "Directory metadata only" },
      { name: "build-output.tar", path: root + "/build-output.tar", kind: "file", allocated: 123731968, measured: true, partial: false, note: null },
      { name: "notes.txt", path: root + "/notes.txt", kind: "file", allocated: 4096, measured: true, partial: false, note: null },
      { name: "linked-history", path: root + "/linked-history", kind: "symlink", allocated: 0, measured: true, partial: false, note: "Link allocation only; never followed" },
    ];
    if (name.endsWith("roots")) return [{label:"Home", path:root}];
    if (name.endsWith("list")) return {path:input.path, parent:input.path === root ? "/fixture" : root, entries:input.path === root ? entries : [], partial:false, nextOffset:null, note:"Synthetic fixture metadata only"};
    return {id:"fixture-job", path:input.path || root, phase:name.endsWith("cancel") ? "cancelled" : "partial", startedAt:"2026-12-07T12:00:00Z", visited:310, note:"Fixture depth bound reached; totals are lower bounds", entries:entries.map(row=>row.kind === "directory" ? {...row,allocated:536870912, measured:true,partial:true,note:"Depth limit reached"} : row)};
  }
  if (name === "daemon-link.housekeeping.status") {
    const state = mac ? "unsupported" : params.has("hkpassive") ? "passive" : params.has("hkblocked") ? "blocked" : !settings.housekeeping.enabled ? "off" : settings.housekeeping.dryRun ? "preview" : "live";
    return { state, enabled: settings.housekeeping.enabled, dryRun: settings.housekeeping.dryRun, message: state === "unsupported" ? "Housekeeping works on Linux hosts. This daemon runs on macOS, so it does nothing here." : state === "passive" ? "Standalone housekeeper active: Hosts stays passive." : state === "blocked" ? "The process table couldn't be read completely, so nothing was closed." : state === "off" ? "Housekeeping is off." : state === "preview" ? "Preview: logs what it would tidy. Nothing on this host is changed until you confirm live mode." : "Tidying this host. Running, open idle and unknown chats stay protected.", lastRuns: Object.fromEntries(["renice", "reap", "turbo", "helpers"].map((job) => [job, empty ? null : { at: Date.now() - 60000, outcome: settings.housekeeping.dryRun ? "preview" : "done", summary: job === "reap" ? "Kept an open idle chat's browser." : "Checked; see recent results." }])), actions: empty || mac ? [] : [{ at: Date.now() - 60000, job: "reap", outcome: "kept", what: "agent-browser daemon (PID 5001)", why: "Its chat is idle, so it was left alone" }, { at: Date.now() - 60000, job: "renice", outcome: "preview", what: "3 builds and tests", why: "Would lower main-process priority to nice 10" }], machine: mac ? null : { freeBytes: 6 * GB, totalBytes: 8 * GB, basis: "container", load1: 2.45, cores: 8 }, checkedAt: Date.now() };
  }
  if (name === "daemon-link.disk.report") return DiskReportSchema.parse({
    disks: [{ label: "This computer's disk", totalBytes: 100 * GB, usedBytes: 65 * GB, freeBytes: 35 * GB, percent: 65, level: "ok", sentence: null }], scan: { state: empty || nodisk ? "never" : "done", startedAt: null, finishedAt: empty ? null : Date.now() - 60000, done: empty ? 0 : 3, total: 3, partial: false, message: null },
    workspaces: empty || nodisk ? [] : [
      workspaceUsage({ id: "website", workspaceIds: longnames ? ["ws-fixture", "ws-fixture-review", "ws-fixture-long"] : ["ws-fixture"], names: longnames ? ["Sandbox", "Review workspace with a deliberately long name", "Release verification workspace with another long name"] : ["main"], folder: "~/projects/website", path: "/home/fixture/projects/website", totalBytes: 8 * GB, clearableBytes: 0, state: "working", busy: "A chat and dev server are running here.", items: [clearItem({ name: "node_modules", where: "~/projects/website/node_modules", bytes: 3 * GB, blocked: "Workspace is in use" })] }),
      workspaceUsage({ id: "api", names: ["fix-auth"], project: "API service", folder: "~/projects/api", path: "/home/fixture/projects/api", totalBytes: 3 * GB, clearableBytes: 0, state: "working", branch: "fix-auth", busy: "A dev server is running here.", items: [] }),
      workspaceUsage({ id: "docs", names: ["docs"], project: "Documentation", folder: "~/projects/docs", path: "/home/fixture/projects/docs", totalBytes: 2 * GB, clearableBytes: GB, items: [clearItem({ name: "node_modules", what: "Installed packages", where: "~/projects/docs/node_modules", path:"/home/fixture/projects/docs/node_modules", bytes: GB, safe: true, token: "fixture-delete-docs" })] }),
    ], caches: empty ? [] : [
      { id: "packages", title: "Package downloads", totalBytes: 4 * GB, items: [clearItem({ name: "pnpm store", where: "~/.local/share/pnpm/store", path:"/home/fixture/.local/share/pnpm/store", bytes: 4 * GB, sharedBytes: 2 * GB, partial: true })] },
      { id: "temporary", title: "Temporary files", totalBytes: 2 * GB, items: [clearItem({ name: "old-build", what: "Temporary", where: "/tmp/old-build", path:"/tmp/old-build", bytes: 2 * GB, askId: "fixture-temp" })] },
    ], clearableBytes: GB, warnings: [],
  });
  if (name === "daemon-link.disk.preview") return { items: [{ workspace: "docs", where: "node_modules", path: "/home/fixture/projects/docs/node_modules", what: "Installed packages", cost: "Run the package install again.", bytes: GB, ok: true, reason: null }], bytes: GB, count: 1, checkedAt: Date.now() };
  if (name === "daemon-link.disk.clear-status") return { state: "idle", freedBytes: 0, results: [], message: null };
  if (name === "daemon-link.disk.clear") throw new Error("Deletion is disabled in this fictional preview.");
  if (name.startsWith("daemon-link.sync.") && failed) throw new Error("Source host is unavailable. Keep both plugins running and retry.");
  if (name === "daemon-link.sync.status") return { projects, grants: empty ? [] : [grant], history };
  if (name === "daemon-link.sync.projects") return { projects: empty ? [] : projects };
  if (name === "daemon-link.sync.preview") return { ...preview, project: projects.find((p) => p.id === input.projectId), expiresAt: Date.now() + 600000 };
  if (name === "daemon-link.sync.share") { grant.projectIds = input.projectIds; return { ok: true }; }
  if (name === "daemon-link.sync.receive") {
    const entry = { id: "00000000-0000-4000-8000-000000000003", peerId: peer.id, projectName: "Website", head: preview.head, startedAt: Date.now(), finishedAt: Date.now(), state: "done", bytes: preview.bytes, directory: "~/.paseo/daemon-link/transfers/received/example/repository", message: "Received into a separate checkout. Add this directory as a Paseo project when you are ready." };
    history = [entry]; return entry;
  }
  if (name === "daemon-link.status") return { ssh: true, cloudflared: installed, profiles: [], connections: [], tunnels: tunnels.map((tunnel) => ({ ...tunnel })) };
  if (name === "daemon-link.tunnel.install") { installed = true; return { ok: true }; }
  if (name === "daemon-link.tunnel.start") {
    const existing = tunnels.find((tunnel) => tunnel.port === input.port && ["starting", "connected"].includes(tunnel.state));
    if (existing) return { ...existing };
    const now = Date.now();
    const tunnel: FixtureTunnel = { id: `00000000-0000-4000-8000-00000000010${tunnelSequence++}`, port: input.port, state: "starting", message: "Starting a temporary link…", createdAt: now, expiresAt: now + input.minutes * 60_000, url: null };
    tunnels = [...tunnels, tunnel];
    setTimeout(() => {
      if (tunnelFail) { tunnel.state = "error"; tunnel.message = "Tunnel could not connect. Check outbound TCP port 7844, or use an SSH connection."; }
      else { tunnel.state = "connected"; tunnel.message = "Ready to open. Access expires automatically."; tunnel.url = "https://fixture-link.example"; }
    }, 1200);
    return { ...tunnel };
  }
  if (name === "daemon-link.tunnel.extend") {
    const tunnel = tunnels.find((item) => item.id === input.id);
    if (!tunnel || !["starting", "connected"].includes(tunnel.state)) throw new Error("This link is no longer live. Open the service again for a fresh link.");
    tunnel.expiresAt = Math.max(tunnel.expiresAt, Date.now() + input.minutes * 60_000);
    return { ...tunnel };
  }
  if (name === "daemon-link.tunnel.open") {
    const tunnel = tunnels.find((item) => item.id === input.id);
    if (!tunnel || tunnel.state !== "connected") throw new Error("This link is not ready. Check its status and retry.");
    return { url: `${tunnel.url}/__daemon_link#fixture-session` };
  }
  if (name === "daemon-link.tunnel.stop") { tunnels = tunnels.filter((item) => item.id !== input.id); return { ok: true }; }
  if (name === "daemon-link.health") {
    const r = report({ limit: 1 });
    const issues = busy ? [
      { code: "memory-pressure", severity: "critical", scope: "host", message: r.runaways[0]!.title, ports: [], cwd: null },
      { code: "too-many-jobs", severity: "warning", scope: "host", message: r.runaways[1]!.title, ports: [], cwd: null },
      { code: "runaway", severity: "warning", scope: "process", message: r.runaways[2]!.title, ports: [], cwd: "~/projects/website", subject: "tsc", pid: 4402 },
      { code: "port-gone", severity: "warning", scope: "process", message: "storybook on port 6006 stopped serving.", ports: [6006], cwd: "~/projects/website" },
      { code: "service-slow", severity: "warning", scope: "host", message: watched()[0]!.message, ports: [], cwd: null, subject: "OmniRoute (AI Router)" },
    ] : [];
    return { status: busy ? "critical" : "ok", checkedAt: Date.now(), background: true, issues, watched: watched(),
      load: { memoryUsedBytes: r.container ? r.container.memoryUsedBytes : r.host.memoryUsedBytes, memoryLimitBytes: r.memoryBasisBytes, memoryBasis: r.memoryBasis, cpuPercent: r.host.cpuPercent, heavyJobs: r.heavyJobs.count, heavyJobLimit: r.heavyJobs.limit },
      services: processes.filter((p) => p.service).map((p) => ({ name: p.name, cwd: p.cwd, ports: p.ports, project: p.project ? { path: p.project.path, workspace: p.project.workspace } : null })) };
  }
  if (name === "daemon-link.processes.report") return report(input);
  if (name === "daemon-link.ask.context") {
    const port = input.subject.kind === "port";
    const text = composeAskMessage(port
      ? { code: "port-gone", problem: "storybook on port 6006 stopped serving.", hostLine: "memory 6.9 GB of 7.3 GB (container limit), CPU 91%, 5 of 4 heavy jobs", devServer: { name: "storybook", port: 6006, cwd: "~/projects/website", stoppedMinutesAgo: 2 }, where: "Website · main", output: { from: "the terminal \"storybook\"", lines: ["info => Starting manager..", "info => Starting preview..", "ERR! Error: Cannot find module './preview.ts'", "ERR!     at Module._resolveFilename (node:internal/modules/cjs/loader:1145:15)", "WARN Broken build, fix the error above."] } }
      : { code: "cpu-runaway", problem: "tsc (PID 4402): has used a full CPU core for 4 min.", hostLine: "memory 6.9 GB of 7.3 GB (container limit), CPU 91%, 5 of 4 heavy jobs", where: "Website · main", process: { name: "tsc", pid: 4402, job: "TypeScript", owner: "Website · main", cwd: "~/projects/website", cpuPercent: 99.4, rssBytes: 2100 * MB, memoryPercent: 27, memoryWhere: "this container's limit", ageSeconds: 420, command: "node ~/projects/website/node_modules/.bin/tsc --noEmit", ports: [] } });
    return { title: port ? "storybook on :6006 stopped" : "tsc is stuck at full CPU", text, workspaceId: "ws-fixture", workspaceName: "main", outputFrom: port ? "the terminal \"storybook\"" : null };
  }
  if (name === "daemon-link.terminal.open") return { ok: true, message: "Opened a terminal in ~/projects/website, in main.", workspaceId: "ws-fixture", terminalId: "term-1" };
  if (name === "daemon-link.processes.preview") {
    const targets = [...processRows(), ...processes.filter((row) => row.actionable)].filter((row) => input.tokens.includes(row.actionToken));
    return { graceSeconds: 10, targets: targets.map((row) => ({ pid: row.pid, name: row.name, ok: true, reason: null, rssBytes: row.rssBytes, cpuPercent: row.cpuPercent, outsidePaseo: row.outsidePaseo ?? true, workspaceWarnings: row.project ? [`Inside ${row.project.workspace}, but Paseo didn't start it`] : [], children: row.tree?.count > 1 ? Array.from({ length: row.tree.count - 1 }, (_, i) => ({ pid: row.pid + i + 1, name: i === 0 ? "node" : "esbuild" })) : [] })) };
  }
  if (name === "monitor.stop" || name === "monitor.force-stop") return { ok: true, status: "signaled", message: "Fictional request only. No process was signalled." };

  if (name === "daemon-link.processes.stop") {
    const targets = processRows().filter((row) => row.stoppable && input.tokens.includes(row.actionToken));
    actions = [...targets.map((row) => ({ at: Date.now(), action: "stop", source: "processes", pid: row.pid, name: row.name, owner: row.owner.label, status: "signaled", signaled: 1, message: "" })), ...actions];
    return { escalateAfterSeconds: 10, results: targets.map((row) => ({ pid: row.pid, name: row.name, ok: true, status: "signaled", signaled: 1, message: `Asked ${row.name} to stop. Anything still running in 10 seconds is stopped forcefully.` })) };
  }
  if (name === "daemon-link.processes.log") return { entries: actions };
  if (name === "daemon-link.watch.suggestions") return { suggestions: settings.watchedServices.length || mac ? [] : [{ name: "OmniRoute (AI Router)", url: "http://router.example.test/health", source: "ai-router", why: "The AI Router plugin on this daemon sends every request through it." }] };
  if (name === "daemon-link.agent-controls.diagnostics") return { settingsReady: true, limits: [], running: 0, runningCountComplete: true, gitThrottle: null, context: null, errors: [] };
  if (name === "settings.agent-controls.read") return { status: "ready", revision: String(controlsRevision), values: controlsValues };
  if (name === "settings.agent-controls.write") {
    if (input.revision !== String(controlsRevision)) throw Error("Settings changed");
    controlsValues = { ...controlsValues, ...input.values };
    return { status: "saved", revision: String(++controlsRevision), values: controlsValues };
  }
  if (name === "predictions.diagnostics") return { generator: "running", claudeInstalled: true };
  if (name === "instructions.diagnostics") return { defaultChars: defaultPrompt.length, appendedChars: 48, profiles: 1, profilesWithPrompts: 0 };
  if (name === "settings.composer-predictions.read") {
    return { status: "ready", revision: String(predictionsRevision), values: { mode: predictionMode } };
  }
  if (name === "settings.composer-predictions.write") {
    if (input.revision !== String(predictionsRevision)) throw Error("Settings changed");
    predictionMode = input.values.mode;
    return { status: "saved", revision: String(++predictionsRevision), values: { mode: predictionMode } };
  }
  if (name === "settings.chats-sidebar-folders.read") return {status:"ready",revision:"1",values:JSON.parse(localStorage.getItem("fixture.chat-folders") || (params.has("folderDemo") ? JSON.stringify({folders:[{id:"demo",name:"Design review",workspaces:[JSON.stringify(["Studio","main"])]}]}) : '{"folders":[]}'))};
  if (name === "settings.chats-sidebar-folders.write") {localStorage.setItem("fixture.chat-folders",JSON.stringify(input.values));return {status:"saved"};}
  if (name === "settings.chats-sidebar-display.read") return {status:"ready", revision:"1", values: JSON.parse(localStorage.getItem("fixture.chat-display") || '{"group":"Activity","avatars":{}}')};
  if (name === "settings.chats-sidebar-display.write") { localStorage.setItem("fixture.chat-display", JSON.stringify(input.values)); return {status:"saved"}; }
  if (name === "settings.chat-spend-warnings.read") return { status: "ready", revision: String(budgetRevision), values: budgetValues };
  if (name === "settings.chat-spend-warnings.write") {
    if (String(budgetRevision) !== input.revision) throw Error("Settings changed");
    budgetRevision++;
    budgetValues = input.values;
    return { status: "saved", revision: String(budgetRevision), values: budgetValues };
  }
  if (name === "settings.agent-instructions.read") return { status: "ready", revision: String(instructionRevision), values: { defaultPrompt } };
  if (name === "settings.agent-instructions.write") {
    if (input.revision !== String(instructionRevision)) throw new Error("Settings changed");
    defaultPrompt = input.values.defaultPrompt; instructionRevision++;
    return { status: "saved", revision: String(instructionRevision), values: { defaultPrompt } };
  }
  if (name === "paseo-memories.prompt-get") return { value: "", masked: false, providers: [], note: "", secrets: 0, bytes: 0, tokens: 0 };
  if (name === "settings.hosts.read") return { status: "ready", revision: String(revision), values: settings };
  if (name === "settings.hosts.write") { settings = input.values; revision++; return { status: "saved", revision: String(revision), values: settings }; }
  if (name === "daemon-link.peers.status") return { relayState: "off", grants: [], peers: empty ? [] : [peer], forwards };
  if (name === "daemon-link.peers.services") {
    if (failed) throw new Error("Peer did not respond. Check that Daemon Link is running on both machines and the relay is reachable.");
    return { services: [{ port: 3000, label: "Next.js", project: "Website" }, { port: 5173, label: "Vite", project: "Component library" }] };
  }
  if (name === "daemon-link.peers.forward") { forwards = [{ id: "demo-forward", peerId: peer.id, remotePort: input.port, localPort: input.port }]; return { localPort: input.port, url: "https://example.com" }; }
  if (name === "daemon-link.peers.disconnect") { forwards = []; return { ok: true }; }
  if (name === "monitor.snapshot") {
    const all = empty || unverified ? [] : processes;
    const filtered = all.filter((process) => `${process.name} ${process.project?.name ?? ""} ${process.pid}`.toLowerCase().includes(input.query?.toLowerCase() || ""));
    const ascending = input.direction ? input.direction === "asc" : ["name", "pid"].includes(input.sort);
    const field = input.sort === "memory" ? "rssBytes" : input.sort === "cpu" ? "cpuPercent" : input.sort;
    filtered.sort((a: any, b: any) => (typeof a[field] === "string" ? a[field].localeCompare(b[field]) : a[field] - b[field]) * (ascending ? 1 : -1));
    const offset = input.offset || 0;
    return {
      timestamp: Date.now(), sampling: "live", platform: "linux", supported: true, warnings: [], uptimeSeconds: 3600,
      scope: { status: unverified ? "unavailable" : "ready", projects: empty ? [] : projects, message: unverified ? "Paseo projects could not be verified. Refresh this host; sharing and process controls are paused." : "Verified against this host's Paseo projects and workspaces." }, hiddenProcesses: 48,
      cpu: { percent: 12, cores: 8, load1: 0.8, load5: 1.2, load15: 1, psiSome10: 0, pressure: "normal", reasons: [] },
      memory: { totalBytes: 16e9, usedBytes: 5e9, availableBytes: 11e9, swapTotalBytes: 4e9, swapUsedBytes: 0, swapInPagesPerMinute: 12, psiSome10: 0, pressureSignal: "normal", pressure: "normal", reasons: [] },
      services: all.filter((process) => process.service), processes: filtered.slice(offset, offset + input.limit), totalProcesses: all.length, matchedProcesses: filtered.length, truncated: filtered.length > input.limit,
    };
  }
  return { ok: true };
};
/** A fake Paseo session for "Ask an agent": three chats, one busy in this workspace. ?noagents hides the feature, as on an app without it. */
const fakeAgents = [
  { id: "a1", metadata: params.get("view") === "machine-setup" && !params.has("local")
    ? { "daemon-link.threadMachine": params.has("modal") ? { kind: "modal", size: null, image: null }
      : { serverId: "mini", name: "Mac mini", workspace: { id: "destination", name: "Design" } } } : {}, sessionMetrics: [{ label: "Cost", value: "$4.25" }], title: "Fix the checkout flow", status: "running", provider: "claude", model: "opus-5.5", workspaceId: "ws-fixture", updatedAt: "2026-10-06T06:00:00Z", archivedAt: null },
  { id: "a2", title: "Tidy the API tests", status: "idle", provider: "codex", model: "gpt-6.1-sol", workspaceId: "ws-fixture", updatedAt: "2026-10-06T05:00:00Z", archivedAt: null },
  { id: "a3", title: "Release notes", status: "idle", provider: "claude", model: "opus-5.5", workspaceId: "ws-other", updatedAt: "2026-10-06T04:00:00Z", archivedAt: null },
];
const sent: unknown[] = [];
(window as any).__fixtureSent = sent;
const paseo = params.has("noagents") ? null : {
  projects: { list: async () => ({ projects: Array.from({ length: 14 }, (_, i) => ({ projectId: String(i), projectDisplayName: i ? "Project " + i : "Website", projectRootPath: "/projects/" + (i || "website") })) }) },
  agents: { list: async () => ({ entries: fakeAgents.map((agent) => ({ agent: { ...agent, labels: {} } })), pageInfo: { hasMore: false } }), ref: (id: string) => ({ timeline: { refetch: async () => ({ agent: fakeAgents.find(a => a.id === id), entries: [], hasOlder: false }) }, send: async (text: string, options: unknown) => { sent.push({ id, text, options }); } }) },
  workspaces: { list: async () => ({ entries: [{ id: "ws-fixture", projectId: "0", name: "Checkout", workspaceDirectory: "/projects/website" }], pageInfo: { hasMore: false } }), ref: (id: string) => ({ agents: { create: async (input: unknown) => { sent.push({ workspace: id, input }); return { id: "new" }; } } }) },
  terminals: { create: async () => ({ id: "term-1" }) },
};
export function useHosts() { return fixtureHosts; }
type FixtureAgent = (typeof fakeAgents)[number] | NonNullable<ReturnType<typeof sidebarAgent>>;
export function useAgent<T>(id: string | Ref, selector?: (agent: FixtureAgent) => T) {
  const agent = typeof id === "string" ? fakeAgents.find(entry => entry.id === id) : sidebarAgent(id);
  if (!agent) return undefined;
  return selector ? selector(agent) : agent;
}
export function usePaseo() { return paseo; }
export function useRpc(contract: { name: string }) { return useCallback((input: unknown) => stub(contract.name, input), [contract.name]); }
const toasts: string[] = [];
(window as any).__fixtureToasts = toasts;
const toast = { show: (message: string) => { toasts.push(message); console.info(message); }, error: (message: string) => { toasts.push(`error: ${message}`); console.info(message); } };
export function useToast() { return toast; }
export function SidebarSeparator() {
  return <View style={{ marginVertical: 4, borderBottomWidth: 1, borderBottomColor: "currentColor" }} />;
}
export function SidebarRow({ label, icon, active, onPress, trailing }: {
  label: string; icon: string; active?: boolean; onPress(): void; trailing?: React.ReactNode;
}) {
  return <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 8 }}>
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected:active}}
      onPress={onPress} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8, minHeight: 44, paddingHorizontal: 8 }}>
      <Icon name={icon} color="#a2adbc" size={18} /><Text style={{ color: "#eef1f6" }}>{label}</Text>
    </Pressable>{trailing}
  </View>;
}
export function Icon({ color, name, size = 24 }: { color: string; name: string; size?: number }) {
  const Glyph = (Lucide as unknown as Record<string, Lucide.LucideIcon>)[name];
  return Glyph ? <Glyph color={color} size={size} aria-hidden /> : null;
}
/** Like Paseo's own Modal, a sheet above the page (a portal), so later rows never paint over it. */
export const Modal = Object.assign(({ children, open, title }: any) => open ? createPortal(<View style={{ position: "fixed" as any, top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", paddingTop: 48, paddingHorizontal: 12, backgroundColor: "rgba(0,0,0,0.35)", zIndex: 10 }}><View style={{ width: "100%", maxWidth: 560, maxHeight: "90vh" as any, overflow: "auto" as any, backgroundColor: params.has("light") ? "#ffffff" : "#1a2029", borderWidth: 1, borderColor: "#8886", borderRadius: 16, boxShadow: "0 12px 40px rgba(0,0,0,0.35)" as any }}><Text style={{ padding: 16, paddingBottom: 0, fontSize: 17, fontWeight: "700", color: params.has("light") ? "#20252d" : "#eef1f6" }}>{title}</Text>{children}</View></View>, document.body) : null, { Content: ({ children, contentContainerStyle }: any) => <View style={[{padding:24,gap:16},contentContainerStyle]}>{children}</View> });
/** Settings hook: reads the fixture document through the same stub the pill uses, saves synchronously. */
export function useSettings(definition?: any) {
  if (definition?.id === "browser-display-preferences") return { status: "ready", values: { captureQuality: "medium", favoritePresetIds: [] }, revision: "1", saving: false, saveError: null, save: async () => true, reload: async () => {}, reset: async () => true };
  const [state, setState] = useState<any>({ status: "loading", saving: false, saveError: null });
  const id = ["chat-spend-warnings", "agent-instructions", "chats-sidebar-display", "chats-sidebar-folders", "composer-predictions", "agent-controls"].includes(definition?.id) ? definition.id : "hosts";
  const load = useCallback(async () => { const result = await stub("settings." + id + ".read", {}); setState({ ...result, saving: false, saveError: null }); }, [id]);
  useEffect(() => { void load(); }, [load]);
  return { ...state, save: async (values: unknown, rev: string) => { await stub("settings." + id + ".write", { revision: rev, values }); await load(); return true; }, reset: async () => true, reload: load };
}
/** The fixture workspace is the Website project; its directory matches the `~/projects/website` cwd rows. */
export function useWorkspace(_id: string | Ref, selector: (workspace: any) => unknown) {
  if (typeof _id !== "string") return sidebarWorkspace(_id);
  return selector({ id: "ws-fixture", directory: "/home/fixture/projects/website", projectRootPath: "/home/fixture/projects/website", name: "Main" });
}
// Fixture colours only: the real SDK supplies its own styles in the app.
const settingsColors = params.has("light") ? { text: "#20252d", muted: "#606b78", accent: "#4f46e5", border: "#d7dbe1" } : { text: "#eef1f6", muted: "#a2adbc", accent: "#a5b4fc", border: "#394352" };
export const SettingsSection = ({ title, info, children }: any) => <View style={{ gap: 8, padding: 12 }}><Text style={{ fontWeight: "600", color: settingsColors.text }}>{title}</Text>{info ? <Text style={{ color: settingsColors.text }}>{info}</Text> : null}{children}</View>;
export const SettingsGroup = SettingsSection;
export const SettingsCard = ({ children }: any) => <View style={{ gap: 8, padding: 12, borderWidth: 1, borderColor: settingsColors.border }}>{children}</View>;
export const SettingsRow = ({ label, hint, children }: any) => <View style={{ gap: 4 }}><Text style={{ color: settingsColors.text }}>{label}</Text>{hint ? <Text style={{ color: settingsColors.muted }}>{hint}</Text> : null}{children}</View>;
export const SettingsSwitch = ({ label, hint, value, onValueChange, disabled }: any) => <SettingsRow label={label} hint={hint}><Switch accessibilityLabel={label} value={value} onValueChange={onValueChange} disabled={disabled} /></SettingsRow>;
export function SettingsSelect({ label, hint, value, options, onValueChange, disabled }: any) {
  return <SettingsRow label={label} hint={hint}><select aria-label={label} value={value} disabled={disabled} onChange={(event) => onValueChange(event.target.value)} style={{ minHeight: 36, width: "100%", minWidth: 0, maxWidth: "100%", padding: 6, color: settingsColors.text, background: params.has("light") ? "#ffffff" : "#1a2029", border: `1px solid ${settingsColors.border}`, borderRadius: 6 }}>{options.map((option: any) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></SettingsRow>;
}
export const SettingsInput = ({ label, hint, initialValue, onChangeText, placeholder, disabled }: any) => <SettingsRow label={label} hint={hint}><TextInput accessibilityLabel={label} defaultValue={initialValue} placeholder={placeholder} placeholderTextColor={settingsColors.muted} style={{ color: settingsColors.text, borderColor: settingsColors.border }} onChangeText={onChangeText} editable={!disabled} /></SettingsRow>;
export const SettingsAction = ({ label, actionLabel, onPress, disabled }: any) => <SettingsRow label={label}><Pressable accessibilityRole="button" accessibilityLabel={actionLabel} disabled={disabled} onPress={onPress}><Text style={{ color: settingsColors.accent }}>{actionLabel}</Text></Pressable></SettingsRow>;
