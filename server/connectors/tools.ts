import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { existsSync } from "node:fs";
import { basename, join } from "node:path";
import { toolListingKey, toolSourceId } from "./tools-source";
import type { McpServerTools, McpToolInventoryEntry, McpToolsReport } from "../../shared/connectors/contracts";
import { TOOLS_CONCURRENCY, keepLastGoodTools, listToolsMcp, mapLimit, stdioOutcome, summarizeTools } from "../../shared/connectors/tools";
import { backgroundPass } from "./background";
import { buildDestinations, destRead, discoverProjects, findDef, jsonMcpRead, type McpDef } from "./handlers";
import { readJsonCached } from "./files";
import { readHealthSettings } from "./health";
import { onShutdown, onStart } from "./lifecycle";
import { definitionKey, loadSavedReports, restoredTools, saveToolsReport } from "./report-cache";

const TAG = "[paseo-mcp]";
/** A listing a panel read started that failed is not started again from a read for this long. */
const READ_RETRY_MS = 60_000;

// ------------------------------------------------------------------- listing

/**
 * One pass over every server defined in any editor config or registered
 * project's `.mcp.json`, the same set the health check covers. HTTP servers are
 * asked for their tools a few at a time; stdio servers are reported as such
 * without being run. Nothing here spawns a process. `keys` is filled with each
 * server's definition key (server/report-cache.ts).
 */
type ToolSource = Pick<McpToolInventoryEntry, "name" | "scope" | "source"> & { origin: string; definition: McpDef };

const sourceId = (entry: ToolSource) => toolSourceId(entry.scope, entry.origin, entry.name);

async function listDefinition(definition: McpDef, list = listToolsMcp): Promise<Omit<McpServerTools, "name">> {
  if (definition.command) return { transport: "stdio", ...stdioOutcome(definition.command) };
  if (definition.url) return { transport: "http", ...(await list(definition.url, definition.headers)) };
  return { transport: "unknown", ...stdioOutcome(undefined), kind: "unavailable", note: "no command or URL" };
}

export async function listConfiguredToolSources(
  sources: readonly ToolSource[], keys: Map<string, string>, list = listToolsMcp,
): Promise<McpToolInventoryEntry[]> {
  const probes = new Map<string, ReturnType<typeof listDefinition>>();
  return mapLimit([...sources], TOOLS_CONCURRENCY, async entry => {
    const id = sourceId(entry);
    const fingerprint = definitionKey(entry.definition);
    keys.set("scope:" + id, fingerprint);
    let probe = probes.get(fingerprint);
    if (!probe) {
      probe = listDefinition(entry.definition, list);
      probes.set(fingerprint, probe);
    }
    return {
      id, name: entry.name, scope: entry.scope, source: entry.source,
      listingKey: toolListingKey(entry.scope, entry.origin, entry.name, entry.definition), ...await probe,
    };
  });
}

async function configuredSources(paseo: PluginHandlerContext["paseo"] | null) {
  const destinations = await buildDestinations(paseo);
  const defsByDest = new Map(destinations.map((dest) => [dest.id, destRead(dest)] as const));
  const sources: ToolSource[] = [];
  function add(definitions: Record<string, McpDef>, scope: ToolSource["scope"], source: string, origin: string) {
    for (const [name, definition] of Object.entries(definitions)) {
      if (definition && typeof definition === "object") sources.push({ name, scope, source, origin, definition });
    }
  }

  for (const dest of destinations) {
    add(defsByDest.get(dest.id) ?? {}, "user", dest.label, dest.configPath);
    if (dest.provider !== "claude" || dest.format !== "json-mcp") continue;
    const config = readJsonCached(dest.configPath) as { projects?: Record<string, { mcpServers?: Record<string, McpDef> }> } | null;
    for (const [directory, project] of Object.entries(config?.projects ?? {})) {
      add(project?.mcpServers ?? {}, "local", basename(directory) || "Claude Code", JSON.stringify([dest.configPath, directory]));
    }
  }

  const projectDefs = new Map<string, McpDef>();
  for (const project of await discoverProjects(paseo)) {
    const file = join(project.path, ".mcp.json");
    if (!existsSync(file)) continue;
    const definitions = jsonMcpRead(file);
    add(definitions, "project", project.name, file);
    for (const [name, definition] of Object.entries(definitions)) {
      if (!projectDefs.has(name)) projectDefs.set(name, definition);
    }
  }

  const uniqueSources = [...new Map(sources.map(source => [sourceId(source), source])).values()]
    .sort((a, b) => a.name.localeCompare(b.name) || a.source.localeCompare(b.source));
  return { destinations, defsByDest, projectDefs, uniqueSources };
}

export async function appDefinition(paseo: PluginHandlerContext["paseo"], key: string) {
  const { uniqueSources } = await configuredSources(paseo);
  return uniqueSources.find(s => toolListingKey(s.scope, s.origin, s.name, s.definition) === key)?.definition;
}

export async function listAll(
  paseo: PluginHandlerContext["paseo"] | null,
  keys: Map<string, string> = new Map(),
): Promise<McpToolsReport> {
  const { destinations, defsByDest, projectDefs, uniqueSources } = await configuredSources(paseo);
  const inventory = await listConfiguredToolSources(uniqueSources, keys);
  const outcomes = new Map(inventory.map(entry => [keys.get("scope:" + entry.id), entry]));
  // Existing consumers select by name. Preserve their historical precedence,
  // but give the full inventory one record per independently configured source.
  const names = new Set([...defsByDest.values()].flatMap(definitions => Object.keys(definitions)));
  for (const name of projectDefs.keys()) names.add(name);
  const servers = [...names].sort().map((name): McpServerTools => {
    const def = findDef(destinations, name, defsByDest) ?? projectDefs.get(name) ?? null;
    const fingerprint = definitionKey(def);
    keys.set(name, fingerprint);
    const entry = outcomes.get(fingerprint);
    if (!entry) return { name, transport: "unknown", ...stdioOutcome(undefined), kind: "unavailable", note: "no readable definition" };
    const { id: _id, scope: _scope, source: _source, listingKey: _listingKey, ...outcome } = entry;
    return { ...outcome, name };
  });
  return { servers, inventory, checkedAt: new Date().toISOString() };
}

// --------------------------------------------------------------------- cache

let cached: McpToolsReport | null = null;
let inFlight: Promise<McpToolsReport> | null = null;
let lastPaseo: PluginHandlerContext["paseo"] | null = null;
// Each server's definition key (URL, headers, command, hashed) at the last
// pass: a stale list is only kept for a definition that has not changed since
// it was read. Restored with the lists after a restart.
let lastKeys = new Map<string, string>();
let restored = false;
let readPassFailedAt = 0;

/** The lists the last run saved, each "as of" its time, until this run asks again. */
function restoreSaved(): void {
  if (restored) return;
  restored = true;
  const saved = loadSavedReports().tools;
  if (!saved || cached) return;
  cached = restoredTools(saved.report);
  lastKeys = saved.keys;
}

/** List now, sharing one pass between concurrent callers, cache the result and save it for the next run. */
export function refreshTools(paseo: PluginHandlerContext["paseo"] | null): Promise<McpToolsReport> {
  if (paseo) lastPaseo = paseo;
  restoreSaved();
  if (inFlight) return inFlight;
  const keys = new Map<string, string>();
  inFlight = listAll(paseo ?? lastPaseo, keys)
    .then((report) => {
      const previousKeys = lastKeys;
      const next = keepLastGoodTools(cached, report, (name) => previousKeys.get(name) === keys.get(name));
      const previous = new Map(cached?.inventory?.map(entry => [entry.id, entry]));
      if (next.inventory && cached) {
        const checkedAt = cached.checkedAt;
        next.inventory = next.inventory.map(entry => {
          const earlier = previous.get(entry.id);
          if (!earlier) return entry;
          const key = "scope:" + entry.id;
          const retained = keepLastGoodTools({ checkedAt, servers: [earlier] },
            { checkedAt: report.checkedAt, servers: [entry] }, () => previousKeys.get(key) === keys.get(key));
          return { ...entry, ...retained.servers[0] };
        });
      }
      cached = next;
      lastKeys = keys;
      saveToolsReport(next, keys);
      return next;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

/** Start a listing for a panel read without waiting for it; a failed one is not retried from a read for a minute. */
function refreshForRead(paseo: PluginHandlerContext["paseo"] | null): void {
  if (inFlight || Date.now() - readPassFailedAt < READ_RETRY_MS) return;
  void refreshTools(paseo).catch((error: unknown) => {
    readPassFailedAt = Date.now();
    console.warn(`${TAG} tools listing failed: ${error instanceof Error ? error.message : String(error)}`);
  });
}

/** The lists as they stand, for the context meter; never starts a listing (the chip's tools read does that). */
export function toolsReportNow(): McpToolsReport | null {
  restoreSaved();
  return cached;
}

/** For tests: forget this run's lists and what was restored. */
export function resetToolsCache(): void {
  cached = null;
  lastKeys = new Map();
  restored = false;
  readPassFailedAt = 0;
}

/** For tests: wait for the listing in flight, if any. */
export async function toolsSettled(): Promise<void> {
  await inFlight?.catch(() => undefined);
}

// --------------------------------------------------------------------- timer

// Tool lists move far less often than reachability does, so the refresh runs
// on a multiple of the health interval, and only while background checks are
// on. The first pass comes later than the health pass so the two do not hit
// every server at once on start-up.
const TOOLS_INTERVAL_FACTOR = 6;

function toolsIntervalMs(): number | null {
  const settings = readHealthSettings();
  return settings.backgroundChecks ? settings.intervalMinutes * 60_000 * TOOLS_INTERVAL_FACTOR : null;
}

const pass = backgroundPass({
  name: "tools listing",
  firstDelayMs: 45_000,
  intervalMs: toolsIntervalMs,
  run: async () => {
    const report = await refreshTools(null);
    const totals = summarizeTools(report.servers);
    const stale = report.servers.filter((entry) => entry.stale).length;
    console.log(
      `${TAG} tools: ${totals.listed} of ${totals.servers} servers listed, ${totals.tools} tools, ${totals.signIn} need sign-in, ${totals.stdio} stdio` +
        (stale ? `, ${stale} kept from an earlier pass` : ""),
    );
  },
});

export function stopToolsTimer(): void {
  pass.stop();
}

onStart(() => {
  restoreSaved();
  pass.start();
});
onShutdown(stopToolsTimer);

// ------------------------------------------------------------------ handlers

export async function handleMcpTools(_input: Record<string, never>, { paseo }: PluginHandlerContext) {
  return refreshTools(paseo);
}

/**
 * Never waits on a listing. With lists, it answers with them; with none yet,
 * ones saved by the last run, or ones older than the listing interval (back
 * from a pause), it also starts a listing in the background and says
 * `checking`, as the health read does.
 */
export async function handleMcpToolsCached(_input: Record<string, never>, { paseo }: PluginHandlerContext) {
  lastPaseo = paseo;
  restoreSaved();
  const interval = toolsIntervalMs();
  const age = cached ? Date.now() - Date.parse(cached.checkedAt) : 0;
  if (!cached || cached.stale || (interval !== null && age > interval)) refreshForRead(paseo);
  return { report: cached, inFlight: inFlight !== null, checking: inFlight !== null };
}
