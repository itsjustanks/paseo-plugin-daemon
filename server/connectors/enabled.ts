import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { homedir } from "node:os";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { readStamped, replaceGuarded } from "./safe-write";
import { dirname, join } from "node:path";
import { loadFor, scopeForProvider, type LoadedServer } from "../../shared/connectors/budget";
import { unexplainedServers } from "../../shared/connectors/agent-record";
import type { AgentServer, McpAuthAccount, PluginServer } from "../../shared/connectors/contracts";
import {
  EMPTY_INJECTION_STORE,
  SWITCH_EFFECT_NOTE,
  assertUnrelatedKeysKept,
  injectionDisabledFor,
  leverFor,
  parseInjectionStore,
  readClaudeEnabled,
  setClaudeEnabled,
  setInjectionEnabled,
  switchVerdict,
  type ClaudeConfig,
  type ClaudeProjectEntry,
  type InjectionDisabledStore,
} from "../../shared/connectors/enabled";
import { addedToolCount, readAgentServers } from "./agent-record";
import { readJsonCached } from "./files";
import {
  backupFile,
  buildDestinations,
  collectAccounts,
  destRead,
  hasInlineCredentials,
  jsonMcpRead,
  readJson,
  redactDetail,
  jsonLike,
  writeJsonAtomic,
} from "./handlers";
import { paseoToolsLoad } from "./paseo-tools";
import { toolSearchVerdicts } from "./tool-search";
import { settingsPath } from "./settings";
import { buildProfile, claudeLocalServers, readInjection } from "./workspace";
import { findDaemonWorkspace } from "./daemon-cache";
import { toolListingKey } from "./tools-source";

/**
 * The per-workspace switches behind the workspace and agent panels. Reading
 * always goes back to the editor's config file, never to a cached copy, so a
 * toggle made in a terminal (`/mcp disable`) is what the panel shows next.
 *
 * Writing `~/.claude.json` is the riskiest thing this plugin does: it is the
 * user's live Claude Code state with dozens of unrelated keys. So a write is
 * refused unless the file parses, the new document differs from the old one
 * only inside `projects[<directory>]`, and the file read back after the atomic
 * rename parses and holds the state just written.
 */

type WorkspaceEntry = { id: string; name: string; workspaceDirectory?: string; projectRootPath: string };

/** The workspace, from the shared copy of the daemon's list (0.18.3); a write (`fresh`) asks the daemon. */
async function findWorkspace(paseo: PluginHandlerContext["paseo"], workspaceId: string, fresh = false): Promise<WorkspaceEntry> {
  return findDaemonWorkspace(paseo, workspaceId, { fresh });
}

/**
 * The directory Claude Code keys its project entry by: the directory a
 * session starts in. Paseo launches an agent in the workspace directory, so a
 * worktree workspace gets its own entry, separate from the project root's.
 */
export function projectKeyFor(workspace: Pick<WorkspaceEntry, "workspaceDirectory" | "projectRootPath">): string {
  return workspace.workspaceDirectory || workspace.projectRootPath;
}

// ----------------------------------------------------------- injection store

/** The plugin's own file of injected servers to leave out, per directory. Never a file another program writes. */
export function injectionStorePath(): string {
  return settingsPath("workspace-disabled");
}

export function readInjectionStore(path = injectionStorePath()): InjectionDisabledStore {
  if (!existsSync(path)) return EMPTY_INJECTION_STORE;
  return parseInjectionStore(readJson(path));
}

/** Set one injected server's per-directory state; returns what the file reads back. */
export function writeInjectionEnabled(path: string, directory: string, name: string, enabled: boolean): { state: "enabled" | "disabled"; changed: boolean } {
  const before = readInjectionStore(path);
  const next = setInjectionEnabled(before, directory, name, enabled);
  const changed = JSON.stringify(before) !== JSON.stringify(next);
  if (changed) {
    mkdirSync(dirname(path), { recursive: true });
    writeJsonAtomic(path, next);
  }
  const after = readInjectionStore(path);
  const state = injectionDisabledFor(after, directory).includes(name) ? "disabled" : "enabled";
  if (state !== (enabled ? "enabled" : "disabled")) throw new Error(`${path} was written but reads back as '${state}'`);
  return { state, changed };
}

// -------------------------------------------------------------------- reading

export function readClaudeConfig(path: string): ClaudeConfig {
  if (!existsSync(path)) throw new Error(`${path} does not exist`);
  return parseClaudeConfig(path, readFileSync(path, "utf8"));
}

function parseClaudeConfig(path: string, text: string): ClaudeConfig {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`${path} is not valid JSON (${error instanceof Error ? error.message : String(error)}); refusing to touch it`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error(`${path} is not a JSON object; refusing to touch it`);
  return parsed as ClaudeConfig;
}

/** Read-only, through the file cache: the switch state shown, not the document a write starts from. */
function projectEntry(configPath: string, directory: string): ClaudeProjectEntry | undefined {
  const config = readJsonCached(configPath) as ClaudeConfig | null;
  return config && typeof config === "object" && !Array.isArray(config) ? config.projects?.[directory] : undefined;
}

/**
 * `probe: false` (the context meter behind the composer chip) answers from what
 * is cached only: no `tools/list` to an added server or to Paseo's own
 * endpoint, and no `codex mcp list`. The panels leave it on.
 */
export async function handleMcpAgentServers(
  { workspaceId, providerId, agentId }: { workspaceId: string; providerId: string; agentId?: string },
  { paseo }: PluginHandlerContext,
  { probe = true, fresh = false }: { probe?: boolean; fresh?: boolean } = {},
) {
  const workspace = await findWorkspace(paseo, workspaceId, fresh);
  const directory = projectKeyFor(workspace);
  const candidates = [...new Set([directory, workspace.projectRootPath].filter(Boolean))];
  const projectConfigPath = candidates.map((candidate) => join(candidate, ".mcp.json")).find(existsSync) ?? "";
  const projectDefs = projectConfigPath ? jsonMcpRead(projectConfigPath) : {};
  const destinations = await buildDestinations(paseo, { fresh });
  const { profile } = buildProfile(destinations, projectDefs, projectConfigPath, candidates);
  const scope = scopeForProvider(profile, providerId);
  const paseoTools = await paseoToolsLoad(paseo, providerId ? [providerId] : [], { live: probe });
  const toolSearch = providerId ? (await toolSearchVerdicts(paseo, [{ id: providerId, base: scope?.provider ?? "" }], { directory }))?.[providerId] : undefined;
  const load = loadFor(profile, scope, readInjection(), paseoTools ?? null, toolSearch ? { [providerId]: toolSearch } : null);
  const dest = scope ? destinations.find((entry) => entry.id === scope.id) : undefined;
  const entry = scope?.provider === "claude" ? projectEntry(scope.configPath, directory) : undefined;
  const injectionDisabled = injectionDisabledFor(readInjectionStore(), directory);

  const userDefs = dest ? destRead(dest) : {};
  const locals = dest?.provider === "claude" ? candidates.map(path => ({
    path, definitions: claudeLocalServers(dest.configPath, [path]),
  })) : [];
  const servers: AgentServer[] = load.servers.map((server: LoadedServer) => {
    const local = server.scope === "local" ? locals.find(copy => copy.definitions[server.name]) : undefined;
    const def = server.scope === "local" ? local?.definitions[server.name]
      : server.scope === "project" ? projectDefs[server.name] : userDefs[server.name];
    const origin = local && dest ? JSON.stringify([dest.configPath, local.path]) : server.configPath;
    return {
      name: server.name,
      transport: server.transport,
      detail: redactDetail(def ?? null).slice(0, 80),
      scope: server.scope,
      configPath: server.configPath,
      inlineCredentials: hasInlineCredentials(def ?? null),
      ...(def && origin ? { listingKey: toolListingKey(server.scope, origin, server.name, def) } : {}),
      enabled: switchVerdict(scope?.provider ?? "", server.scope, entry, server.name, injectionDisabled),
      ...(server.shadows?.length ? { shadows: server.shadows } : {}),
    };
  });

  // What the agent was actually started with, after every plugin's hook:
  // anything no editor config above explains is listed as added when the agent was created (a plugin hook or the creator).
  const recorded = agentId ? readAgentServers(agentId, candidates) : null;
  const explained = new Set(load.servers.map((entry) => entry.name));
  const pluginServers: PluginServer[] | undefined = recorded
    ? unexplainedServers(recorded, explained).map((entry) => {
        const count = addedToolCount(entry, Date.now(), { probe });
        return { name: entry.name, transport: entry.transport, ...(count.tools !== undefined ? { tools: count.tools } : {}), ...(count.definitionTokens !== undefined ? { definitionTokens: count.definitionTokens } : {}), note: count.note };
      })
    : undefined;

  // Only this agent's own account, and only its own Codex check (answered
  // from memory; a background refresh starts when the last answer is old).
  let account: McpAuthAccount | null = null;
  if (dest && (dest.provider === "claude" || dest.provider === "codex")) {
    const accounts = collectAccounts({ askCodex: probe && dest.provider === "codex", only: { provider: dest.provider, email: dest.account } });
    account = accounts[0] ?? null;
  }

  return {
    directory,
    scope: scope ? { id: scope.id, label: scope.label, provider: scope.provider, providerId: scope.providerId, configPath: scope.configPath } : null,
    projectIncluded: load.projectIncluded,
    projectNote: load.projectNote,
    servers,
    account,
    // Paseo's built-in server is not an editor definition, so it has no switch
    // row here; it rides alongside with its count and why it is off, if it is.
    ...(paseoTools && providerId
      ? { paseoTools: { tools: paseoTools.tools[providerId] ?? 0, blocker: paseoTools.blocker, asOf: paseoTools.asOf, ...(paseoTools.source ? { source: paseoTools.source } : {}) } }
      : {}),
    ...(toolSearch ? { toolSearch } : {}),
    ...(pluginServers ? { pluginServers } : {}),
    home: homedir(),
  };
}

// -------------------------------------------------------------------- writing

/**
 * Set one server's per-directory state in a `.claude.json`. Backs the file up,
 * refuses any change outside `projects[<directory>]`, writes through a temp
 * file and rename, then reads the result back and checks it. Exported with the
 * path as a parameter so a test can run it against a copy in a temp directory.
 */
export function writeClaudeEnabled(
  configPath: string,
  directory: string,
  lever: "disabledMcpServers" | "mcpjsonServers",
  name: string,
  enabled: boolean,
): { state: ReturnType<typeof readClaudeEnabled>; changed: boolean } {
  // Stamped at the read (0.20.0): Claude Code rewrites this file often, so the write goes ahead only if it is unchanged.
  const read = readStamped(configPath);
  if (read.text === null) throw new Error(`${configPath} does not exist`);
  const before = parseClaudeConfig(configPath, read.text);
  const next = setClaudeEnabled(before, directory, lever, name, enabled);
  assertUnrelatedKeysKept(before, next, directory);
  const changed = JSON.stringify(before.projects?.[directory] ?? null) !== JSON.stringify(next.projects?.[directory] ?? null);
  if (!changed) return { state: readClaudeEnabled(before, directory, lever, name), changed };
  const backup = backupFile(configPath);
  replaceGuarded(configPath, jsonLike(read.text, next), read.stamp, { backup });
  const after = readClaudeConfig(configPath);
  assertUnrelatedKeysKept(before, after, directory);
  const state = readClaudeEnabled(after, directory, lever, name);
  const wanted = enabled ? "enabled" : "disabled";
  if (state !== wanted) throw new Error(`${configPath} was written but reads back as '${state}', not '${wanted}'`);
  return { state, changed };
}

export async function handleMcpSetEnabled(
  { workspaceId, providerId, name, enabled }: { workspaceId: string; providerId: string; name: string; enabled: boolean },
  context: PluginHandlerContext,
) {
  // A write: the provider settings are read fresh, never from the cached copy.
  const current = await handleMcpAgentServers({ workspaceId, providerId }, context, { fresh: true });
  const server = current.servers.find((entry) => entry.name === name);
  if (!server) return { ok: false, message: `'${name}' is not a connector this agent loads` };
  if (!current.scope) return { ok: false, message: "No editor config is wired to this provider" };
  const lever = leverFor(current.scope.provider, server.scope);
  // Read-only rows (Claude's "just for you" copies, 0.20.0) are refused here too, not only hidden in the panel.
  if (lever === "none" || !server.enabled.writable) return { ok: false, message: server.enabled.reason };
  try {
    if (lever === "injection") {
      const { state, changed } = writeInjectionEnabled(injectionStorePath(), current.directory, name, enabled);
      return {
        ok: true,
        state,
        message: changed
          ? `${name} ${enabled ? "added from .mcp.json again" : "no longer added from .mcp.json"} for this workspace only. ${SWITCH_EFFECT_NOTE}`
          : `${name} was already ${enabled ? "on" : "off"} here.`,
      };
    }
    const { state, changed } = writeClaudeEnabled(current.scope.configPath, current.directory, lever, name, enabled);
    const where = server.scope === "user" ? "for this workspace only" : "for this workspace";
    return {
      ok: true,
      state,
      message: changed
        ? `${name} ${enabled ? "on" : "off"} ${where} (backup saved). ${SWITCH_EFFECT_NOTE}`
        : `${name} was already ${enabled ? "on" : "off"} here.`,
    };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}
