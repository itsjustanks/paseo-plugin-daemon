import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { displayCommand, redactSecrets } from "../../shared/connectors/redact";
import { createHash, randomBytes } from "node:crypto";
import { ConcurrentChangeError, NotUtf8Error, copyFileSafely, readStamped, replaceGuarded, writeFileSafely, type FileStamp } from "./safe-write";
import { chmodSync, existsSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { claudeGrantsFrom, claudeStates, type AuthState, type StoredGrant } from "../../shared/connectors/accounts";
import type { Destination, McpAuthAccount } from "../../shared/connectors/contracts";
import { probeMcp } from "../../shared/connectors/health";
import { normaliseConnectorName, tomlKeyPattern } from "../../shared/connectors/names";
import { isCodexBuiltIn } from "../../shared/connectors/builtin";
import type { Dialect } from "../../shared/connectors/mcpjson";
import { codexAuthView } from "./codex-auth";
import { forgetFile, readJsonCached, readTextCached } from "./files";
import { projectList, providerSettings, refreshDaemonReads } from "./daemon-cache";
import { tomlServerNamesFromText, tomlStringArray, tomlStructureProblem, tomlValueText } from "./toml-check";

export { binaryOnPath, searchPath } from "./path";

const HOME = homedir();
// Home dir: prefer whichever location actually holds accounts. Picking a
// merely-existing empty dir made the panel look at the wrong place and report
// working accounts as missing and the auto-router as unwired.
function hasAccounts(root: string): boolean {
  for (const provider of ["claude", "codex"]) {
    try {
      if (readdirSync(join(root, "accounts", provider)).length > 0) return true;
    } catch {
      // missing dir is simply "no accounts here"
    }
  }
  return false;
}

const AGENT_LINK_HOME_DIR = (() => {
  const explicit = process.env.AGENT_LINK_HOME ?? process.env.AGENT_AUTH_HOME;
  if (explicit) return explicit;
  const link = join(HOME, ".agent-link");
  const auth = join(HOME, ".agent-auth");
  if (hasAccounts(link)) return link;
  if (hasAccounts(auth)) return auth;
  return existsSync(link) ? link : auth;
})();

const AGENT_LINK_ROOT = join(AGENT_LINK_HOME_DIR, "accounts");
// Hand-rolled slot layouts some setups use outside agent-link (read-only here).
const EXTERNAL_ROOTS: Array<{ provider: "claude" | "codex"; root: string }> = [
  { provider: "claude", root: join(HOME, ".claude-accounts") },
  { provider: "codex", root: join(HOME, ".codex-accounts") },
];

// ---------------------------------------------------------------- fs helpers

function listDirs(root: string): string[] {
  try {
    return readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => join(root, entry.name));
  } catch {
    return [];
  }
}

/** A fresh parse, for callers that change what they read and write it back. */
export function readJson(path: string): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** A JSON object from text, or null when it isn't one (the read-for-write twin of readJson). */
export function parseJsonObject(text: string): Record<string, unknown> | null {
  try {
    const value = JSON.parse(text) as unknown;
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The cached parse (server/files.ts), for callers that only look. Do not change the result. */
function readJsonShared(path: string): Record<string, unknown> | null {
  const value = readJsonCached(path);
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

const BACKUP_KEEP = 20;

/** Copy the file beside itself before a change; returns the copy's path, or null when there was no file. */
export function backupFile(path: string): string | null {
  if (!existsSync(path)) return null;
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  // A random suffix keeps two backups in the same millisecond apart: the copy
  // never overwrites (COPYFILE_EXCL), so a repeated name would fail the write.
  const backup = `${path}.bak-paseo-mcp-${stamp}-${randomBytes(3).toString("hex")}`;
  copyFileSafely(path, backup);
  // A backup holds the same keys as the file, so only the owner reads it (0.20.0), whatever the original's mode.
  chmodSync(backup, 0o600);
  // Keep the most recent few so config dirs do not fill with backups. The count
  // is per file and generous on purpose: applying one server to seven
  // destinations is a single user action that writes seven files, and a tighter
  // cap would push the pre-change copy out within two such presses.
  try {
    const dir = dirname(path);
    const prefix = `${basename(path)}.bak-paseo-mcp-`;
    const old = readdirSync(dir)
      .filter((entry) => entry.startsWith(prefix))
      .sort() // ISO timestamps sort chronologically
      .slice(0, -BACKUP_KEEP);
    for (const entry of old) rmSync(join(dir, entry), { force: true });
  } catch {
    // Pruning is best-effort; never block a write on it.
  }
  return backup;
}

/**
 * Replace a file's contents in one step, keeping the permissions it already
 * had. These files hold bearer tokens, so a fresh one is created private, and
 * an existing 0600 config is never widened by being edited here.
 */
export function writeTextAtomic(path: string, text: string): void {
  writeFileSafely(path, text);
  forgetFile(path);
}

export function writeJsonAtomic(path: string, value: unknown): void {
  writeTextAtomic(path, jsonLike(existsSync(path) ? readFileSync(path, "utf8") : null, value));
}

/**
 * JSON text in the layout the file already had (0.20.0): its indent (two
 * spaces, four, a tab, or none at all) and whether it ended with a newline.
 * A new file gets two spaces and a newline, as before.
 */
export function jsonLike(previous: string | null, value: unknown): string {
  if (previous === null || !previous.trim()) return `${JSON.stringify(value, null, 2)}\n`;
  const indent = /\n([ \t]+)\S/.exec(previous)?.[1] ?? (/\n/.test(previous.trim()) ? "  " : "");
  const body = indent ? JSON.stringify(value, null, indent) : JSON.stringify(value);
  return previous.endsWith("\n") ? `${body}\n` : body;
}

// ---------------------------------------------------------------- accounts / slots

/**
 * The Claude Code folder and config file this daemon's own Claude uses (0.20.1).
 * With CLAUDE_CONFIG_DIR set (the dev stack sets it to ~/.claude), Claude Code
 * keeps its settings, connectors included, in `$CLAUDE_CONFIG_DIR/.claude.json`
 * and never reads `~/.claude.json`. Before 0.20.1 this plugin always used
 * `~/.claude.json`, so on such a host nothing it added for Claude reached Claude.
 * Read at call time, so it follows the daemon's own environment.
 */
export function claudePrimaryDir(): string {
  const dir = (process.env.CLAUDE_CONFIG_DIR ?? "").trim();
  return dir ? resolve(dir.replace(/^~(?=\/|$)/, HOME)) : join(HOME, ".claude");
}

export function claudePrimaryConfig(): string {
  return (process.env.CLAUDE_CONFIG_DIR ?? "").trim() ? join(claudePrimaryDir(), ".claude.json") : join(HOME, ".claude.json");
}

// Only the account email is ever read from credential-adjacent files — no token
// material leaves the handler.
function claudeAccountEmail(configDir: string): string {
  const config = readJsonShared(configDir === HOME ? claudePrimaryConfig() : join(configDir, ".claude.json"));
  const account = config?.oauthAccount as { emailAddress?: string } | undefined;
  return account?.emailAddress ?? "";
}

// auth.json is nothing but credentials: read fresh (it is small) and never
// kept in the file cache, so its tokens do not stay in memory.
function codexAccountEmail(codexHome: string): string {
  const auth = readJson(join(codexHome, "auth.json"));
  const idToken = (auth?.tokens as { id_token?: string } | undefined)?.id_token;
  if (!idToken) return "";
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString());
    return typeof payload.email === "string" ? payload.email : "";
  } catch {
    return "";
  }
}

// Claude Code does NOT drop a credentials file inside CLAUDE_CONFIG_DIR on
// macOS — the tokens go to the OS keychain, keyed per config dir. Verified:
// three config dirs report three different `claude auth status` accounts at the
// same time. So identity in .claude.json, not a credentials file, is what says
// "this slot is logged in". Codex does keep auth.json inside CODEX_HOME.
function slotLoggedIn(provider: "claude" | "codex", dir: string, accountEmail: string): boolean {
  if (provider === "claude") return accountEmail !== "";
  return existsSync(join(dir, "auth.json"));
}

// Claude records why extra usage is unavailable in its own config — a
// token-free signal that an account has hit a spend limit.
export function envVarFor(provider: "claude" | "codex"): string {
  return provider === "claude" ? "CLAUDE_CONFIG_DIR" : "CODEX_HOME";
}

type AccountDirectory = {
  provider: "claude" | "codex";
  email: string;
  dir: string;
  source: "agent-link" | "external";
  loggedIn: boolean;
  actualEmail: string;
  wrongAccount: boolean;
};

function collectSlots(): AccountDirectory[] {
  const slots: AccountDirectory[] = [];
  const seen = new Set<string>();
  const add = (provider: "claude" | "codex", dir: string, source: "agent-link" | "external") => {
    if (seen.has(dir)) return;
    seen.add(dir);
    const email = basename(dir);
    const actualEmail = provider === "claude" ? claudeAccountEmail(dir) : codexAccountEmail(dir);
    const loggedIn = slotLoggedIn(provider, dir, actualEmail);
    slots.push({
      provider,
      email,
      dir,
      source,
      loggedIn,
      actualEmail,
      wrongAccount: loggedIn && actualEmail !== "" && actualEmail !== email,
    });
  };
  for (const provider of ["claude", "codex"] as const) {
    for (const dir of listDirs(join(AGENT_LINK_ROOT, provider))) add(provider, dir, "agent-link");
  }
  for (const { provider, root } of EXTERNAL_ROOTS) {
    for (const dir of listDirs(root)) add(provider, dir, "external");
  }
  return slots;
}

type ProviderOverrides = Record<
  string,
  {
    extends?: string;
    env?: Record<string, string>;
    enabled?: boolean;
    label?: string;
    command?: string[];
    models?: Array<{ id: string; label?: string; description?: string; isDefault?: boolean }>;
  } | undefined
>;

// The daemon returns config FLATTENED — providers live at config.providers,
// even though a patch is written as { agents: { providers } }. Reading the
// nested path silently yielded {} , so every provider looked unconfigured:
// wired accounts showed as unwired and the auto-router always offered "Wire".
//
// 0.15.0: read through the shared daemon cache (server/daemon-cache.ts), so a
// busy daemon no longer holds up every read that lists the editors.
async function providerOverrides(paseo: PluginHandlerContext["paseo"] | null, options: { fresh?: boolean } = {}): Promise<ProviderOverrides> {
  // The background health check may run before any RPC has handed us a paseo
  // handle; without one, every discovered editor counts as enabled.
  if (!paseo) return {};
  return (await providerSettings.read(paseo, options)) as ProviderOverrides;
}

// ---------------------------------------------------------------- MCP formats

export type McpDef = {
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  headers?: Record<string, string>;
  type?: string;
  // Verbatim TOML lines this mini-parser does not model (enabled,
  // startup_timeout_sec, …). Carried through so a rename or a copy never
  // silently drops settings it did not understand.
  extra?: string[];
  // Which subtable this destination keeps HTTP headers in. Codex uses
  // `http_headers`; Grok uses `headers`. Reading the wrong one reports a server
  // as credential-free, and writing the wrong one deletes its token.
  headerTable?: "headers" | "http_headers";
  // TOML subtables this parser doesn't model (`env_http_headers`,
  // `tools.<tool>`), each kept as its one-line `key = value` lines.
  tables?: Array<{ sub: string; lines: string[] }>;
  // Set when part of the block couldn't be read as one-line settings (a list
  // across lines, a `"""` string): the definition can't be copied exactly, so
  // no writer takes it. Plain words, for "copy this one by hand: …".
  partial?: string;
};

/** Refuse a definition that can't be copied exactly, before anything is written. */
export function assertCopyable(name: string, def: McpDef | null): void {
  if (def?.partial) throw new Error(`copy ${name} by hand: ${def.partial}`);
}

/**
 * What each config language actually accepts, in one table so nothing has to
 * guess twice. Measured on this machine: ~/.claude.json holds 19 servers, 18
 * carrying `type`; ~/.codex/config.toml holds 27, 7 of them with an
 * `http_headers` subtable and 26 with `enabled`.
 *
 * Reading is forgiving — either header spelling is understood, so a file
 * already written with the wrong one is recovered rather than reported as
 * credential-free. Writing is strict: only the dialect's own spelling is
 * emitted, and a key the target has no word for is reported as dropped.
 */
export const DIALECTS: Record<
  Dialect,
  {
    format: "json-mcp" | "toml-mcp";
    label: string;
    headerKey: "headers" | "http_headers";
    writesType: boolean;
  }
> = {
  "claude-json": { format: "json-mcp", label: "Claude", headerKey: "headers", writesType: true },
  "kimi-json": { format: "json-mcp", label: "Kimi", headerKey: "headers", writesType: false },
  "codex-toml": { format: "toml-mcp", label: "Codex", headerKey: "http_headers", writesType: false },
  "grok-toml": { format: "toml-mcp", label: "Grok", headerKey: "headers", writesType: false },
};

export function dialectOf(dest: Destination): Dialect {
  if (dest.provider === "claude") return "claude-json";
  if (dest.provider === "kimi") return "kimi-json";
  if (dest.provider === "codex") return "codex-toml";
  if (dest.provider === "grok") return "grok-toml";
  // A destination contributed by some other provider id still has to land in a
  // real language. Path, not provider name, is the reliable tell for Codex.
  if (dest.format === "json-mcp") return dest.configPath.endsWith(".claude.json") ? "claude-json" : "kimi-json";
  return /codex/i.test(dest.configPath) ? "codex-toml" : "grok-toml";
}

/** TOML-only bookkeeping that must never be written into a JSON config. */
export function jsonSafeDef(def: McpDef, dialect: "claude-json" | "other"): McpDef {
  const { extra: _extra, headerTable: _headerTable, tables: _tables, partial: _partial, ...rest } = def;
  const clean: McpDef = { ...rest };
  // Claude Code needs `type` to treat an entry as HTTP; 18 of the 19 servers in
  // a real config carry it, and an entry that loses it stops loading.
  if (dialect === "claude-json" && !clean.type) clean.type = clean.url ? "http" : "stdio";
  return clean;
}

// json-mcp: a JSON file with a top-level `mcpServers` object. Claude Code's
// ~/.claude.json and Kimi Code's mcp.json both use this shape.
// Read through the file cache and handed out as a private copy: the parse of a
// large ~/.claude.json is shared, the few server entries are not.
export function jsonMcpRead(path: string): Record<string, McpDef> {
  const servers = readJsonShared(path)?.mcpServers;
  return servers && typeof servers === "object" && !Array.isArray(servers) ? structuredClone(servers as Record<string, McpDef>) : {};
}

export type WriteOptions = {
  /** Add only: refuse, after this write's own fresh read, when the file has a server of that name in any form. */
  onlyIfAbsent?: boolean;
  /**
   * 0.20.0: the connector's version when its values were revealed (`entryVersionFromText`).
   * Checked against this write's own stamped read; a different version refuses the write.
   */
  expectVersion?: string;
  /** The target dialect's header table (Codex `http_headers`, Grok `headers`). */
  headerTable?: "headers" | "http_headers";
};

const alreadyThere = (name: string) => new Error(`already has a connector called ${name}`);

/** What a save says when the connector changed after its values were revealed (0.20.0). */
export const STALE_REVEAL = "This connector changed since you revealed it; reveal again.";

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value as Record<string, unknown>).sort().map((key) => `${JSON.stringify(key)}:${stableJson((value as Record<string, unknown>)[key])}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

/** One connector's entry as written in a settings file's text, or null. */
export function entryFromText(format: Destination["format"], text: string | null, name: string): McpDef | null {
  if (text === null) return null;
  if (format === "toml-mcp") return tomlMcpReadOneFromText(text, name);
  const servers = parseJsonObject(text)?.mcpServers;
  const entry = servers && typeof servers === "object" && !Array.isArray(servers) ? (servers as Record<string, unknown>)[name] : undefined;
  return entry && typeof entry === "object" ? (structuredClone(entry) as McpDef) : null;
}

/**
 * One connector's version in one settings file (0.20.0): an opaque hash of
 * its entry as read. Taken when its values are revealed and sent back on
 * Save, so a token rotated in between is never overwritten with the old one.
 * Only the connector's own entry counts: Claude Code rewrites the rest of
 * ~/.claude.json all the time, and that alone shouldn't make you reveal again.
 */
export function entryVersionFromText(format: Destination["format"], text: string | null, name: string): string {
  return createHash("sha256").update(stableJson(entryFromText(format, text, name))).digest("hex").slice(0, 32);
}

function jsonMcpWrite(path: string, name: string, def: McpDef | null, options: WriteOptions = {}): void {
  jsonMcpWriteMany(path, [{ name, def }], options);
}

/**
 * Several servers into one JSON config: one fresh read, one backup, one write.
 * With `onlyIfAbsent`, a name the file already has is refused and the rest
 * are still written; the refusals come back by name.
 */
function jsonMcpWriteMany(path: string, entries: Array<{ name: string; def: McpDef | null }>, options: WriteOptions = {}): Map<string, string> {
  // A file that EXISTS but will not parse must never be overwritten: rewriting
  // it from `{}` would drop everything else it holds (account identity, project
  // history, settings). Missing is fine — that is a genuine first write.
  // Stamped at the read (0.20.0): the write goes ahead only if the file is still exactly this.
  const { text: beforeText, stamp } = readStamped(path);
  const config = beforeText === null ? {} : parseJsonObject(beforeText);
  if (config === null) {
    throw new Error(`${path} exists but is not valid JSON — refusing to overwrite it`);
  }
  const refused = new Map<string, string>();
  const raw = config.mcpServers;
  const servers = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, McpDef>) : {};
  if (raw !== undefined && servers !== raw) throw new Error(`${path} has an mcpServers that isn't a list of connectors — refusing to overwrite it`);
  if (options.expectVersion !== undefined && entries.some(({ name }) => entryVersionFromText("json-mcp", beforeText, name) !== options.expectVersion)) throw new Error(STALE_REVEAL);
  let changed = false;
  for (const { name, def } of entries) {
    try {
      assertCopyable(name, def);
      if (options.onlyIfAbsent && Object.prototype.hasOwnProperty.call(servers, name)) throw alreadyThere(name);
    } catch (error) {
      refused.set(name, error instanceof Error ? error.message : String(error));
      continue;
    }
    if (def === null) delete servers[name];
    else servers[name] = jsonSafeDef(def, path.endsWith(".claude.json") ? "claude-json" : "other");
    changed = true;
  }
  if (!changed) return refused;
  config.mcpServers = servers;
  const backup = backupFile(path);
  replaceGuarded(path, jsonLike(beforeText, config), stamp, { backup });
  return refused;
}

// toml-mcp: [mcp_servers.<name>] tables. Codex and Grok both use this shape.

/**
 * A TOML basic string. JSON's escapes are all TOML escapes, but JSON leaves
 * U+007F as is, which TOML refuses unescaped, and writes a lone surrogate as
 * `\ud800`, which TOML refuses at all (a \u escape must be a whole
 * character). So DEL is escaped here and a lone surrogate is refused: the
 * file is never written with either.
 */
export function tomlString(value: string): string {
  if (/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(value)) {
    throw new Error("a value holds half of a character pair (a lone surrogate), which a TOML file can't hold");
  }
  return JSON.stringify(value).replace(/\u007f/g, "\\u007f");
}

/** A key as written: bare when TOML reads it as that one word, quoted otherwise (a `.` in a bare key nests a table). */
export function tomlKey(key: string): string {
  return /^[A-Za-z0-9_-]+$/.test(key) ? key : tomlString(key);
}

// One `key = value` line: a bare key (dotted too, for the lines kept verbatim) or a quoted one.
const TOML_PAIR = /^[ \t]*("(?:[^"\\]|\\.)*"|'[^']*'|[A-Za-z0-9_.-]+)\s*=\s*(.+?)\s*$/;

/** A pair's key as TOML reads it: a quoted key unquoted, a bare one as is. */
function tomlPairKey(raw: string): string | null {
  return raw.startsWith('"') || raw.startsWith("'") ? tomlUnquote(raw) : raw;
}

// Table headers may be indented — valid TOML, and missing it once caused a
// duplicate table to be appended (which makes the whole file unparseable).
// 0.19.2: a quoted key (`[mcp_servers."Acme: CRM"]`, as Codex writes a name
// with a space) is read without its quote marks, so it matches the same
// connector in Claude's settings instead of being listed twice.
export function tomlMcpNamesFromText(text: string): string[] {
  const header = /^[ \t]*\[\s*mcp_servers\s*\.\s*("(?:[^"\\]|\\.)*"|'[^']*'|[^\].\s]+)/gm;
  return [...new Set([...text.matchAll(header)].map((match) => normaliseConnectorName(match[1] ?? "")).filter(Boolean))];
}

export function tomlMcpNames(path: string): string[] {
  const text = readTextCached(path);
  return text === null ? [] : tomlMcpNamesFromText(text);
}

// TOML basic ("…", escapes) and literal ('…', no escapes) strings.
function tomlUnquote(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      return JSON.parse(trimmed) as string;
    } catch {
      return null;
    }
  }
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1);
  }
  return null;
}

export function tomlServerBlock(text: string, name: string): { start: number; end: number } | null {
  const escaped = tomlKeyPattern(name);
  const header = new RegExp(`^[ \\t]*\\[mcp_servers\\.${escaped}(?:\\.[^\\]]+)?\\]`, "m");
  const startMatch = header.exec(text);
  if (!startMatch) return null;
  const start = startMatch.index;
  const rest = text.slice(start);
  const lines = rest.split("\n");
  const next = lines.findIndex((line, index) => {
    if (index === 0) return false;
    return /^\s*\[/.test(line) && !new RegExp(`^\\s*\\[mcp_servers\\.${escaped}[.\\]]`).test(line);
  });
  if (next === -1) return { start, end: text.length };
  const offset = lines.slice(0, next).join("\n").length + 1;
  return { start, end: start + offset };
}

// Minimal parse of one server block — enough to re-create the definition elsewhere.
export function tomlMcpReadOne(path: string, name: string): McpDef | null {
  const text = readTextCached(path);
  return text === null ? null : tomlMcpReadOneFromText(text, name);
}

const MULTI_LINE = "it has a setting that runs over several lines, which this app can't copy exactly";
const UNREADABLE = "it has a part this app can't read";
const MODELLED_TABLES = new Set(["env", "headers", "http_headers"]);

// Same parse against a buffer rather than a file, so a computed document can be
// re-read and compared before anything is written to disk.
//
// Only one-line `key = value` settings are carried (in `extra` and `tables`).
// Anything else (a list across lines, a `"""` string, an array of tables)
// marks the definition `partial`: it still reads, but no writer copies it.
export function tomlMcpReadOneFromText(text: string, name: string): McpDef | null {
  const block = tomlServerBlock(text, name);
  if (!block) return null;
  const escaped = tomlKeyPattern(name);
  const own = new RegExp(`^[ \\t]*\\[mcp_servers\\.${escaped}(?:\\.([^\\]]+))?\\][ \\t]*(?:#.*)?$`);
  const def: McpDef = {};
  const extra: string[] = [];
  const tables: Array<{ sub: string; lines: string[] }> = [];
  const records: Partial<Record<"env" | "headers" | "http_headers", Record<string, string>>> = {};
  let partial = "";
  let section: string | null = null;
  for (const line of text.slice(block.start, block.end).split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (trimmed.startsWith("[")) {
      const header = own.exec(line);
      if (!header) {
        partial ||= UNREADABLE;
        section = "?";
        continue;
      }
      section = header[1]?.trim() ?? null;
      if (section !== null && !MODELLED_TABLES.has(section)) tables.push({ sub: section, lines: [] });
      continue;
    }
    const pair = TOML_PAIR.exec(line);
    const value = pair ? tomlValueText(pair[2]) : null;
    if (!pair || value === null) {
      partial ||= MULTI_LINE;
      continue;
    }
    if (section === "?") continue;
    if (section === null) {
      const key = tomlPairKey(pair[1]);
      if (key === "url" || key === "command") {
        const text = tomlUnquote(value);
        if (text === null) partial ||= UNREADABLE;
        else def[key] = text;
        continue;
      }
      if (key === "args") {
        const args = tomlStringArray(value, tomlUnquote);
        if (args === null) partial ||= UNREADABLE;
        else def.args = args;
        continue;
      }
      // Anything else (enabled, startup_timeout_sec, …) survives verbatim.
      extra.push(line.trim());
      continue;
    }
    if (MODELLED_TABLES.has(section)) {
      // A bare dotted key is a nested table to TOML, not a header or variable called "a.b".
      const key = /^[A-Za-z0-9_-]+$/.test(pair[1]) ? pair[1] : pair[1].startsWith('"') || pair[1].startsWith("'") ? tomlUnquote(pair[1]) : null;
      const text = tomlUnquote(value);
      if (key === null || text === null) {
        partial ||= UNREADABLE;
        continue;
      }
      const sub = section as "env" | "headers" | "http_headers";
      records[sub] = { ...records[sub], [key]: text };
      continue;
    }
    tables.at(-1)?.lines.push(line.trim());
  }
  if (extra.length > 0) def.extra = extra;
  if (records.env && Object.keys(records.env).length > 0) def.env = records.env;
  for (const sub of ["headers", "http_headers"] as const) {
    const record = records[sub];
    if (!record || Object.keys(record).length === 0) continue;
    def.headers = { ...def.headers, ...record };
    def.headerTable = sub;
  }
  if (tables.length > 0) def.tables = tables;
  if (partial) def.partial = partial;
  // A block we could not read meaningfully must not be treated as a definition:
  // re-serializing an empty def would silently destroy the real one.
  if (!def.command && !def.url) return null;
  return def;
}

// A bare TOML table key. Anything else (dots, quotes, spaces, brackets) would
// either nest the table under a different server or make the file unparseable.
export const TOML_SAFE_NAME = /^[A-Za-z0-9_-]+$/;

/**
 * Which subtable a brand-new block should use. Codex reads `http_headers`;
 * Grok reads `headers`. Only consulted when neither the file nor the source
 * definition already answers the question.
 */
export function headerTableFor(configPath: string): "headers" | "http_headers" {
  return /codex/i.test(configPath) ? "http_headers" : "headers";
}

// Pure text transform so callers can apply several servers in memory and write once.
// `forceHeaderTable` is how a dialect-aware caller corrects a file that was
// written with the other CLI's spelling; without it the file's own choice wins.
export function tomlApply(
  text: string,
  name: string,
  def: McpDef | null,
  fileHint = "",
  forceHeaderTable?: "headers" | "http_headers",
): string {
  // Taking a connector out works whatever its key looks like; writing one needs a bare key.
  if (def && !TOML_SAFE_NAME.test(name)) {
    throw new Error(`'${name}' is not a valid TOML table name (letters, numbers, - and _ only)`);
  }
  assertCopyable(name, def);
  let next = text;
  // Whichever subtable this file already used for headers wins: rewriting a
  // Codex block's `http_headers` as `headers` deletes the token Codex reads.
  const existingHeaderTable = new RegExp(
    `^[ \\t]*\\[mcp_servers\\.${tomlKeyPattern(name)}\\.(http_headers|headers)\\]`,
    "m",
  ).exec(text)?.[1] as "headers" | "http_headers" | undefined;
  let block = tomlServerBlock(next, name);
  while (block) {
    next = next.slice(0, block.start) + next.slice(block.end);
    block = tomlServerBlock(next, name);
  }
  if (def) {
    const lines = [`\n[mcp_servers.${name}]`];
    if (def.command) lines.push(`command = ${tomlString(def.command)}`);
    if (def.args?.length) lines.push(`args = [${def.args.map(tomlString).join(", ")}]`);
    if (def.url) lines.push(`url = ${tomlString(def.url)}`);
    for (const line of def.extra ?? []) lines.push(line);
    const headerTable = forceHeaderTable ?? existingHeaderTable ?? def.headerTable ?? headerTableFor(fileHint);
    for (const [sub, record] of [
      ["env", def.env],
      [headerTable, def.headers],
    ] as const) {
      if (record && Object.keys(record).length > 0) {
        lines.push(`[mcp_servers.${name}.${sub}]`);
        // Always quoted: a header or variable name is data, and `X.Api-Key` bare would nest a table.
        for (const [key, value] of Object.entries(record)) lines.push(`${tomlString(key)} = ${tomlString(value)}`);
      }
    }
    for (const table of def.tables ?? []) lines.push(`[mcp_servers.${name}.${table.sub}]`, ...table.lines);
    next = `${next.replace(/\n*$/, "\n")}${lines.join("\n")}\n`;
  }
  return next;
}

/** tomlReadForWrite with the file's stamp (0.20.0), for a write that must find the file unchanged. */
export function tomlReadStamped(path: string): { text: string; stamp: FileStamp } {
  try {
    const { text, stamp } = readStamped(path);
    return { text: text ?? "", stamp };
  } catch (error) {
    if (error instanceof ConcurrentChangeError || error instanceof NotUtf8Error) throw error;
    throw new Error(`${path} exists but could not be read (${error instanceof Error ? error.message : String(error)}) — refusing to overwrite it`);
  }
}

// Only a MISSING file may be created from scratch. An unreadable existing file
// is an error, never a reason to replace it.
export function tomlReadForWrite(path: string): string {
  if (!existsSync(path)) return "";
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    throw new Error(`${path} exists but could not be read (${error instanceof Error ? error.message : String(error)}) — refusing to overwrite it`);
  }
}

/**
 * The one way a TOML config is written (0.15.0). The file as it was must
 * hold together (tomlStructureProblem), or nothing is written: an unreadable
 * file is never a reason to replace it. The new text is checked the same way
 * before anything is written (0.20.0: the read-back proves the file is
 * exactly this text, so checking it first means nothing has to be put back),
 * then backup and compare-before-replace.
 */
export function writeTomlChecked(path: string, before: string, next: string, stamp: FileStamp): void {
  const already = before === "" ? "" : tomlStructureProblem(before);
  if (already) throw new Error(`${path} doesn't read as valid settings (${already}); fix it by hand first, nothing was written`);
  const problem = tomlStructureProblem(next);
  if (problem) throw new Error(`the change would have broken ${path} (${problem}); nothing was written, it is as it was`);
  const backup = backupFile(path);
  // Compare-before-replace (0.20.0): only if the file is still exactly what `before` was read from.
  replaceGuarded(path, next, stamp, { backup });
}

/** Every server name a TOML file has, in any form (headers, inline tables, dotted keys). */
export function tomlNamesAll(text: string): Set<string> {
  return new Set([...tomlMcpNamesFromText(text), ...tomlServerNamesFromText(text)]);
}

function tomlMcpWrite(path: string, name: string, def: McpDef | null, options: WriteOptions = {}): void {
  const refused = tomlMcpWriteMany(path, [{ name, def }], options);
  const reason = refused.get(name);
  if (reason) throw new Error(reason);
}

/** Several servers into one TOML config: one fresh read, one backup, one checked write. Refusals come back by name. */
function tomlMcpWriteMany(path: string, entries: Array<{ name: string; def: McpDef | null }>, options: WriteOptions = {}): Map<string, string> {
  const { text: before, stamp } = tomlReadStamped(path);
  if (options.expectVersion !== undefined && entries.some(({ name }) => entryVersionFromText("toml-mcp", before, name) !== options.expectVersion)) throw new Error(STALE_REVEAL);
  const names = tomlNamesAll(before);
  const refused = new Map<string, string>();
  let next = before;
  for (const { name, def } of entries) {
    try {
      if (options.onlyIfAbsent && names.has(name)) throw alreadyThere(name);
      next = tomlApply(next, name, def, path, options.headerTable); // throws before any write on a bad name
      names.add(name);
    } catch (error) {
      refused.set(name, error instanceof Error ? error.message : String(error));
    }
  }
  if (next !== before) writeTomlChecked(path, before, next, stamp);
  return refused;
}

// The one-line summary shown in the always-visible list must never carry a
// secret: tokens hide in command args (--header "Authorization: Bearer …",
// --api-key …) and in URL query strings.
const SECRETISH = /(token|secret|key|password|auth|bearer|credential)/i;

// Flags whose next argument is a credential, though the flag's name doesn't say "token" (`--pat`, `-k`).
const CREDENTIAL_FLAG = /^--?(pat|token|api[-_]?key|apikey|key|secret|password|passwd|pw|auth|bearer|access[-_]?token|client[-_]?secret|credentials?)$|^-k$/i;
// Known key prefixes, at the start of a value or after a separator (so `task-manager` isn't `sk-`).
const KEY_PREFIX = /(^|[^A-Za-z0-9])(ghp_[A-Za-z0-9]{4,}|gho_[A-Za-z0-9]{4,}|github_pat_[A-Za-z0-9_]{4,}|sk-[A-Za-z0-9_-]{4,}|sk_[A-Za-z0-9_]{4,}|xox[abposr]-[A-Za-z0-9-]{4,}|eyJ[A-Za-z0-9_-]{8,})/;

/** A path segment that looks like a token: a known key prefix, or long and random-looking (letters and digits mixed). */
function tokenLikeSegment(segment: string): boolean {
  if (KEY_PREFIX.test(segment)) return true;
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) return false;
  if (segment.length >= 32) return true;
  return segment.length >= 16 && /[A-Za-z]/.test(segment) && /[0-9]/.test(segment);
}

/** An address that carries a key: a user name or password, a key-named query parameter, a token-like path segment, or a known key prefix. */
function urlHasCredentials(raw: string): boolean {
  if (KEY_PREFIX.test(raw)) return true;
  try {
    const url = new URL(raw);
    if (url.username || url.password) return true;
    if ([...url.searchParams.keys()].some((key) => SECRETISH.test(key))) return true;
    return url.pathname.split("/").some((segment) => tokenLikeSegment(decodeURIComponent(segment)));
  } catch {
    // A malformed URL is already surfaced by health/editing. Do not infer auth.
    return false;
  }
}

/** Which arguments hold a key: a key-named flag's own value, the argument after a credential flag, one with a known key prefix, or a URL carrying one. */
function secretArgIndexes(args: readonly string[]): Set<number> {
  const secret = new Set<number>();
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    const flag = arg.split("=")[0];
    if (SECRETISH.test(arg) || CREDENTIAL_FLAG.test(flag)) {
      secret.add(index);
      if (!arg.includes("=") && !/\s/.test(arg) && flag.startsWith("-") && index + 1 < args.length) secret.add(index + 1);
      continue;
    }
    if (KEY_PREFIX.test(arg) || (/^https?:\/\//i.test(arg) && urlHasCredentials(arg))) secret.add(index);
  }
  return secret;
}

export function hasInlineCredentials(def: McpDef | null): boolean {
  if (!def) return false;
  if ((def.env && Object.keys(def.env).length > 0) || (def.headers && Object.keys(def.headers).length > 0)) return true;
  // Codex keeps some keys on their own lines (`bearer_token = …`, an inline `http_headers = { … }`).
  if ((def.extra ?? []).some((line) => SECRETISH.test(line.split("=")[0] ?? "") || /^\s*(env|http_headers|headers)\s*=/.test(line))) return true;
  if ((def.tables ?? []).some((table) => table.lines.length > 0 && /header|env|auth/i.test(table.sub))) return true;
  if (secretArgIndexes(def.args ?? []).size > 0) return true;
  if (def.command && KEY_PREFIX.test(def.command)) return true;
  return def.url ? urlHasCredentials(def.url) : false;
}

/** An address for display: no user name or password, no query, and a token-like path segment hidden. */
function redactUrl(raw: string): string {
  let text = raw.replace(/\?.*/, "?…");
  try {
    const url = new URL(raw);
    if (url.username || url.password) text = text.replace(`${url.username}${url.password ? `:${url.password}` : ""}@`, "");
  } catch {
    // Shown as typed; health/editing reports a malformed address.
  }
  return text
    .split("/")
    .map((segment, index) => (index > 2 && tokenLikeSegment(segment) ? "•••" : segment))
    .join("/");
}

export function redactDetail(def: McpDef | null): string {
  if (!def) return "";
  if (def.url) return redactUrl(def.url);
  if (!def.command) return "";
  const parts: string[] = [def.command];
  const args = def.args ?? [];
  const secret = secretArgIndexes(args);
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (!secret.has(index)) {
      parts.push(/^https?:\/\//i.test(arg) ? redactUrl(arg) : arg.replace(/\?.*/, "?…"));
      continue;
    }
    if (SECRETISH.test(arg) || CREDENTIAL_FLAG.test(arg.split("=")[0])) {
      // Redact the flag's value too, whether inline (--key=v) or the next arg.
      parts.push(arg.includes("=") ? `${arg.split("=")[0]}=•••` : `${arg.split(/\s/)[0]} •••`);
      if (!arg.includes("=") && !/\s/.test(arg) && secret.has(index + 1)) index += 1;
      continue;
    }
    parts.push("•••");
  }
  return parts.join(" ");
}

export function destRead(dest: Destination): Record<string, McpDef> {
  if (dest.format === "json-mcp") return jsonMcpRead(dest.configPath);
  // One read of the file, then every block is parsed from that text.
  const text = readTextCached(dest.configPath);
  if (text === null) return {};
  const defs: Record<string, McpDef> = {};
  for (const name of tomlMcpNamesFromText(text)) {
    const def = tomlMcpReadOneFromText(text, name);
    if (def) defs[name] = def;
  }
  return defs;
}

export function destNames(dest: Destination): string[] {
  return dest.format === "json-mcp" ? Object.keys(jsonMcpRead(dest.configPath)) : tomlMcpNames(dest.configPath);
}

/** Who has a server is decided by NAME, in any form the file writes it; never by whether its definition could be read. */
export function destNamesAll(dest: Destination): Set<string> {
  if (dest.format === "json-mcp") return new Set(Object.keys(jsonMcpRead(dest.configPath)));
  const text = readTextCached(dest.configPath);
  return text === null ? new Set() : tomlNamesAll(text);
}

export function destWrite(dest: Destination, name: string, def: McpDef | null, options: WriteOptions = {}): void {
  if (dest.format === "json-mcp") jsonMcpWrite(dest.configPath, name, def, options);
  else tomlMcpWrite(dest.configPath, name, def, options);
}

/** Several servers into one destination in one write, with one backup first. Returns the refusals by name. */
export function destWriteMany(dest: Destination, entries: Array<{ name: string; def: McpDef }>, options: WriteOptions = {}): Map<string, string> {
  return dest.format === "json-mcp" ? jsonMcpWriteMany(dest.configPath, entries, options) : tomlMcpWriteMany(dest.configPath, entries, options);
}

// ---------------------------------------------------------------- destinations

/**
 * Every AI app and account config on this host. Reads may use the cached
 * provider settings; every WRITE passes `fresh`, so an app switched off in
 * Paseo a moment ago is never written to from an old copy.
 */
export async function buildDestinations(paseo: PluginHandlerContext["paseo"] | null, options: { fresh?: boolean } = {}): Promise<Destination[]> {
  const overrides = await providerOverrides(paseo, options);
  const destinations: Destination[] = [];
  const seen = new Set<string>();
  const push = (dest: Destination) => {
    if (seen.has(dest.configPath) || !existsSync(dirname(dest.configPath))) return;
    seen.add(dest.configPath);
    destinations.push(dest);
  };

  const enabled = (id: string) => overrides[id]?.enabled !== false;

  // Claude's config sits directly in $HOME, so the generic parent-dir check in
  // push() cannot tell "Claude Code is installed" from "this is a home dir".
  if (enabled("claude") && (existsSync(claudePrimaryConfig()) || existsSync(claudePrimaryDir()))) {
    const account = claudeAccountEmail(HOME);
    push({
      id: claudePrimaryConfig(),
      label: account ? `Claude · ${account} (primary)` : "Claude",
      provider: "claude",
      providerId: "claude",
      account,
      configPath: claudePrimaryConfig(),
      format: "json-mcp",
    });
  }
  if (enabled("codex")) {
    const account = codexAccountEmail(join(HOME, ".codex"));
    push({
      id: join(HOME, ".codex", "config.toml"),
      label: `Codex · ${account || "primary"} (primary)`,
      provider: "codex",
      providerId: "codex",
      account,
      configPath: join(HOME, ".codex", "config.toml"),
      format: "toml-mcp",
    });
  }
  if (enabled("kimi") && existsSync(join(HOME, ".kimi-code"))) {
    push({
      id: join(HOME, ".kimi-code", "mcp.json"),
      label: "Kimi Code",
      provider: "kimi",
      providerId: "kimi",
      account: "",
      configPath: join(HOME, ".kimi-code", "mcp.json"),
      format: "json-mcp",
    });
  }
  if (enabled("grok") && existsSync(join(HOME, ".grok"))) {
    push({
      id: join(HOME, ".grok", "config.toml"),
      label: "Grok",
      provider: "grok",
      providerId: "grok",
      account: "",
      configPath: join(HOME, ".grok", "config.toml"),
      format: "toml-mcp",
    });
  }
  // Derived per-account providers (extends claude/codex with a config-dir env).
  for (const [id, override] of Object.entries(overrides)) {
    const base = override?.extends;
    if (base !== "claude" && base !== "codex") continue;
    if (override?.enabled === false) continue;
    const dir = override?.env?.[envVarFor(base)];
    if (!dir) continue;
    const configPath = base === "claude" ? join(dir, ".claude.json") : join(dir, "config.toml");
    const account = base === "claude" ? claudeAccountEmail(dir) : codexAccountEmail(dir);
    push({
      id: configPath,
      label: `${base === "claude" ? "Claude" : "Codex"} · ${account || basename(dir)} (${id})`,
      provider: base,
      providerId: id,
      account: account || basename(dir),
      configPath,
      format: base === "claude" ? "json-mcp" : "toml-mcp",
    });
  }
  // Slots that exist but are not wired as providers yet.
  for (const slot of collectSlots()) {
    const configPath = slot.provider === "claude" ? join(slot.dir, ".claude.json") : join(slot.dir, "config.toml");
    push({
      id: configPath,
      label: `${slot.provider === "claude" ? "Claude" : "Codex"} · ${slot.email} (slot)`,
      provider: slot.provider,
      providerId: "",
      account: slot.email,
      configPath,
      format: slot.provider === "claude" ? "json-mcp" : "toml-mcp",
    });
  }
  return destinations;
}

// ---------------------------------------------------------------- handlers
export async function handleMcpMatrix(_input: Record<string, never>, { paseo }: PluginHandlerContext) {
  const destinations = await buildDestinations(paseo);
  const nameSets = new Map<string, Set<string>>();
  for (const dest of destinations) nameSets.set(dest.id, new Set(destNames(dest)));
  const allNames = [...new Set([...nameSets.values()].flatMap((set) => [...set]))].sort();
  // Every definition, read once per destination — not once per server × destination.
  const defsByDest = new Map(destinations.map((dest) => [dest.id, destRead(dest)] as const));
  // 0.20.0: Claude's just-for-you copies, so "From all apps and projects" can name and take them out.
  // Read only: this plugin never writes Claude's per-project entries (Claude Code rewrites ~/.claude.json constantly).
  const localByName = new Map<string, Array<{ destId: string; project: string }>>();
  const localDefs = new Map<string, McpDef>();
  for (const dest of destinations) {
    if (dest.provider !== "claude" || dest.format !== "json-mcp") continue;
    const projects = (readJsonCached(dest.configPath) as { projects?: Record<string, { mcpServers?: Record<string, McpDef> }> } | null)?.projects ?? {};
    for (const [project, entry] of Object.entries(projects)) {
      for (const [name, def] of Object.entries(entry?.mcpServers ?? {})) {
        localByName.set(name, [...(localByName.get(name) ?? []), { destId: dest.id, project }]);
        if (!localDefs.has(name) && def && typeof def === "object") localDefs.set(name, def);
      }
    }
  }
  // Local-only names are listed too, marked by `localIn` with no `presentIn`.
  const listed = [...new Set([...allNames, ...localByName.keys()])].sort();

  const servers = listed.map((name) => {
    const presentIn = destinations.filter((dest) => nameSets.get(dest.id)?.has(name)).map((dest) => dest.id);
    // Best definition for display: prefer a json-mcp source.
    let def: McpDef | null = null;
    for (const dest of destinations) {
      const candidate = defsByDest.get(dest.id)?.[name];
      if (candidate) {
        def = candidate;
        if (dest.format === "json-mcp") break;
      }
    }
    if (!def) def = localDefs.get(name) ?? null;
    const transport: "stdio" | "http" | "unknown" = def?.command ? "stdio" : def?.url ? "http" : "unknown";
    // Key names only — env/header VALUES never leave the handler.
    const inlineCredentialsIn = destinations
      .filter((dest) => hasInlineCredentials(defsByDest.get(dest.id)?.[name] ?? null))
      .map((dest) => dest.id);
    const detail = redactDetail(def).slice(0, 80);
    const builtIn = isCodexBuiltIn(name, def, destinations.filter((dest) => presentIn.includes(dest.id)).map((dest) => dest.provider));
    return {
      name,
      transport,
      detail,
      authStyle: inlineCredentialsIn.length > 0 ? ("inline-credentials" as const) : ("oauth-or-none" as const),
      inlineCredentialsIn,
      presentIn,
      ...(builtIn ? { builtIn: true } : {}),
      ...(localByName.get(name)?.length ? { localIn: localByName.get(name) } : {}),
    };
  });
  return { destinations, servers };
}

function parseKvLines(text: string | undefined): Record<string, string> {
  const record: Record<string, string> = {};
  for (const line of (text ?? "").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 1) continue;
    record[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return record;
}

export function applyDefToTargets(
  destinations: Destination[],
  targets: string[],
  name: string,
  def: McpDef,
): { written: string[]; skipped: string[] } {
  const written: string[] = [];
  const skipped: string[] = [];
  for (const target of targets) {
    const dest = destinations.find((candidate) => candidate.id === target);
    if (!dest) {
      skipped.push(`${target}: unknown destination`);
      continue;
    }
    try {
      destWrite(dest, name, def);
      written.push(dest.label);
    } catch (error) {
      skipped.push(`${dest.label}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { written, skipped };
}

export async function handleMcpAdd(
  input: { name: string; kind: "stdio" | "http"; command?: string; url?: string; kvLines?: string; targets: string[] },
  { paseo }: PluginHandlerContext,
) {
  if (!/^[A-Za-z0-9_-]+$/.test(input.name)) {
    return { ok: false, message: "name must be letters, numbers, hyphens, underscores" };
  }
  const def: McpDef = {};
  if (input.kind === "stdio") {
    const parts = (input.command ?? "").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return { ok: false, message: "a connector on this computer needs a program to run" };
    def.command = parts[0];
    if (parts.length > 1) def.args = parts.slice(1);
    const env = parseKvLines(input.kvLines);
    if (Object.keys(env).length > 0) def.env = env;
  } else {
    if (!input.url?.trim()) return { ok: false, message: "a connector on the web needs a web address" };
    def.url = input.url.trim();
    const headers = parseKvLines(input.kvLines);
    if (Object.keys(headers).length > 0) def.headers = headers;
  }
  const destinations = await buildDestinations(paseo, { fresh: true });
  const { written, skipped } = applyDefToTargets(destinations, input.targets, input.name, def);
  return {
    ok: written.length > 0,
    message: [
      written.length ? `added '${input.name}' to: ${written.join(", ")} (backups saved)` : "nothing written",
      ...skipped,
    ].join("\n"),
  };
}

export async function handleMcpApply(
  { name, targets, sourceDestId }: { name: string; targets: string[]; sourceDestId?: string },
  { paseo }: PluginHandlerContext,
) {
  const destinations = await buildDestinations(paseo, { fresh: true });
  let def: McpDef | null = null;
  if (sourceDestId) {
    const source = destinations.find((candidate) => candidate.id === sourceDestId);
    def = source ? destReadOne(source, name) : null;
    if (!def) return { ok: false, message: `'${name}' not found in the selected source destination` };
  } else {
    def = findDef(destinations, name);
  }
  if (!def) return { ok: false, message: `no existing definition of '${name}' found anywhere` };
  const { written, skipped } = applyDefToTargets(destinations, targets, name, def);
  return {
    ok: written.length > 0,
    message: [
      written.length ? `applied '${name}' to: ${written.join(", ")} (backups saved)` : "nothing written",
      ...skipped,
    ].join("\n"),
  };
}

/**
 * Take one server out of a project's `.mcp.json`. The file is backed up, the
 * rest of it is kept byte-for-byte in meaning, and an emptied `mcpServers` is
 * left as `{}` rather than the file deleted: the repo may expect the file to
 * exist. The rewritten file is read back and must parse.
 */
export function removeFromProjectFile(path: string, name: string): "removed" | "absent" {
  const changed = editProjectFile(path, {
    create: false,
    change: (servers) => {
      if (!(name in servers)) return false;
      delete servers[name];
      return true;
    },
    check: (servers) => (name in servers ? "written file still defines the connector" : ""),
  });
  return changed ? "removed" : "absent";
}

/**
 * The one way a project's `.mcp.json` is rewritten. `change` edits its
 * `mcpServers` in place and says whether anything changed; nothing is written
 * when it did not. Otherwise: backup, atomic write, read back, then `check`
 * on what was read ("" when it is right). Every other key in the file is
 * kept, and an emptied `mcpServers` stays as `{}`: the repo may expect the
 * file. With `create`, a missing file is made, readable (0644) like any other
 * file in a repo; an existing file keeps its mode.
 */
export function editProjectFile(
  path: string,
  { create, change, check }: { create: boolean; change: (servers: Record<string, unknown>) => boolean; check: (servers: Record<string, unknown>) => string },
): boolean {
  const { text: beforeText, stamp } = readStamped(path);
  const existed = beforeText !== null;
  if (!existed && !create) throw new Error("file does not exist");
  const config = beforeText === null ? {} : parseJsonObject(beforeText);
  if (config === null) throw new Error("not valid JSON; refusing to overwrite it");
  const servers = (config.mcpServers as Record<string, unknown> | undefined) ?? {};
  if (!change(servers)) return false;
  config.mcpServers = servers;
  const backup = backupFile(path);
  // Compare-before-replace (0.20.0); a new file is readable (0644) like the rest of a repo.
  replaceGuarded(path, jsonLike(beforeText, config), stamp, { backup, newMode: 0o644 });
  const after = readJson(path);
  if (after === null) throw new Error("written file does not parse; restore it from the .bak-paseo-mcp copy beside it");
  const problem = check((after.mcpServers as Record<string, unknown> | undefined) ?? {});
  if (problem) throw new Error(problem);
  return true;
}

export async function handleMcpRemove(
  { name, targets = [], projectFiles = [] }: { name: string; targets?: string[]; projectFiles?: string[] },
  { paseo }: PluginHandlerContext,
) {
  const destinations = await buildDestinations(paseo, { fresh: true });
  const removed: string[] = [];
  const skipped: string[] = [];
  for (const target of targets) {
    const dest = destinations.find((candidate) => candidate.id === target);
    if (!dest) {
      skipped.push(`${target}: unknown destination`);
      continue;
    }
    try {
      destWrite(dest, name, null);
      removed.push(dest.label);
    } catch (error) {
      skipped.push(`${dest.label}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (projectFiles.length > 0) {
    // Only a registered project's own `.mcp.json` may be written: the client
    // names files it learned from this handler's sibling, never an arbitrary path.
    const known = new Set((await discoverProjects(paseo)).map((project) => join(project.path, ".mcp.json")));
    for (const path of new Set(projectFiles)) {
      if (!known.has(path)) {
        skipped.push(`${path}: not a registered project's .mcp.json`);
        continue;
      }
      try {
        const outcome = removeFromProjectFile(path, name);
        if (outcome === "removed") removed.push(path);
        else skipped.push(`${path}: does not define '${name}'`);
      } catch (error) {
        skipped.push(`${path}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
  return {
    ok: removed.length > 0,
    message: [
      removed.length
        ? `removed '${name}' from: ${removed.join(", ")} (backups saved). Note: a running CLI session may rewrite its own config from memory.`
        : "nothing removed",
      ...skipped,
    ].join("\n"),
    removed,
    skipped,
  };
}

// `preRead` lets a caller that looks up many names read each destination once
// up front instead of once per name.
export function findDef(destinations: Destination[], name: string, preRead?: Map<string, Record<string, McpDef>>): McpDef | null {
  let def: McpDef | null = null;
  for (const dest of destinations) {
    const candidate = preRead ? (preRead.get(dest.id)?.[name] ?? null) : destReadOne(dest, name);
    if (candidate) {
      def = candidate;
      if (dest.format === "json-mcp") break;
    }
  }
  return def;
}

export function maskValue(value: string): string {
  return value.length > 4 ? `•••${value.slice(-4)}` : "•••";
}

export function destReadOne(dest: Destination, name: string): McpDef | null {
  return dest.format === "json-mcp" ? (jsonMcpRead(dest.configPath)[name] ?? null) : tomlMcpReadOne(dest.configPath, name);
}

export async function handleMcpDefAll({ name, reveal }: { name: string; reveal: boolean }, { paseo }: PluginHandlerContext) {
  const destinations = await buildDestinations(paseo);
  const rows = destinations.map((dest) => {
    // One fresh read gives both the values and their version (0.20.0), so a reveal carries the version it showed.
    let text: string | null = null;
    try {
      text = readStamped(dest.configPath).text;
    } catch {
      text = null;
    }
    const def = entryFromText(dest.format, text, name);
    if (!def) return { destId: dest.id, found: false, kind: "http" as const, command: "", url: "", kvLines: "" };
    const version = entryVersionFromText(dest.format, text, name);
    const kind = def.command ? ("stdio" as const) : ("http" as const);
    const record = (kind === "stdio" ? def.env : def.headers) ?? {};
    const kvLines = kvText(reveal ? record : Object.fromEntries(Object.entries(record).map(([key, value]) => [key, maskValue(value)])));
    // Keys hidden (0.20.0): the command's secret flags and the address's credentials are masked too, not only env and headers.
    return {
      destId: dest.id,
      found: true,
      kind,
      command: def.command ? (reveal ? [def.command, ...(def.args ?? [])].join(" ") : maskedCommand(def)) : "",
      url: def.url ? (reveal ? def.url : redactSecrets(def.url)) : "",
      kvLines,
      version,
    };
  });
  return { rows };
}

/** The command line as the Fields form shows it with keys hidden. */
export function maskedCommand(def: Pick<McpDef, "command" | "args">): string {
  return def.command ? displayCommand(def.command, def.args ?? []) : "";
}

const MASK_MARK = "•••";

export async function handleMcpEditOne(
  input: {
    name: string;
    destId: string;
    kind: "stdio" | "http";
    command?: string;
    url?: string;
    kvLines?: string;
    /** 0.20.0: the version the values were revealed at; a different version now refuses the save. */
    version?: string;
    /** 0.20.0: which fields the user changed after Reveal (diffed against the revealed values). */
    changed?: { kind?: boolean; command?: boolean; url?: boolean; kvLines?: boolean };
  },
  { paseo }: PluginHandlerContext,
) {
  // 0.20.0, final review: masked text is never saved, anywhere in any field ("Authorization=Bearer •••").
  if ([input.command, input.url, input.kvLines].some((value) => (value ?? "").includes(MASK_MARK))) {
    return { ok: false, message: "Some of it is still hidden (•••). Press Reveal to edit and save the real values; nothing was written." };
  }
  const destinations = await buildDestinations(paseo, { fresh: true });
  const dest = destinations.find((candidate) => candidate.id === input.destId);
  if (!dest) return { ok: false, message: `unknown destination ${input.destId}` };
  // A fresh read, not the cache: the values kept below must be the ones the version describes.
  const read = readStamped(dest.configPath);
  if (input.version !== undefined && entryVersionFromText(dest.format, read.text, input.name) !== input.version) return { ok: false, message: STALE_REVEAL };
  const stored = entryFromText(dest.format, read.text, input.name);
  const sameKind = Boolean(stored) && (stored?.command ? "stdio" : "http") === input.kind;
  const storedRecord = (input.kind === "stdio" ? stored?.env : stored?.headers) ?? {};
  // A field the user didn't change is written back from what is stored, byte for byte: args stay the
  // array they were (["--token", "two words"] is never re-split), the record keeps its exact values.
  // With the revealed version matching, "unchanged" is decided against what was revealed (the form's own
  // flags), not against today's file; without flags (an older app), against the stored values as before.
  const flags = input.version !== undefined ? input.changed : undefined;
  const commandKept = sameKind && !flags?.kind && (flags ? !flags.command : (input.command ?? "").trim() === storedCommandLine(stored).trim());
  const urlKept = sameKind && !flags?.kind && (flags ? !flags.url : (input.url ?? "").trim() === (stored?.url ?? "").trim());
  const recordKept = sameKind && !flags?.kind && (flags ? !flags.kvLines : kvComparable(input.kvLines ?? "") === kvComparable(kvText(storedRecord)));
  const record: Record<string, string> = {};
  for (const [key, value] of Object.entries(parseKvLines(input.kvLines))) if (value !== "") record[key] = value;
  // Start from what is stored and change only the four things this form owns.
  // Rebuilding the entry from the form dropped every key the form cannot show —
  // `type` (18 of 19 real Claude entries carry it, and an HTTP entry without it
  // stops loading) and Codex's `enabled` (a disabled server came back to life on
  // an unrelated header edit).
  const def: McpDef = { ...(stored ?? {}) };
  if (input.kind === "stdio") {
    if (!commandKept) {
      const parts = (input.command ?? "").trim().split(/\s+/).filter(Boolean);
      if (parts.length === 0) return { ok: false, message: "a connector on this computer needs a program to run" };
      def.command = parts[0];
      if (parts.length > 1) def.args = parts.slice(1);
      else delete def.args;
    }
    delete def.url;
    delete def.headers;
    if (!recordKept) {
      if (Object.keys(record).length > 0) def.env = record;
      else delete def.env;
    }
  } else {
    if (!urlKept) {
      if (!input.url?.trim()) return { ok: false, message: "a connector on the web needs a web address" };
      def.url = input.url.trim();
    }
    delete def.command;
    delete def.args;
    delete def.env;
    if (!recordKept) {
      if (Object.keys(record).length > 0) def.headers = record;
      else delete def.headers;
    }
  }
  // Only correct `type` when the transport itself changed: an entry that says
  // "sse" must keep saying "sse" through a header edit.
  if (def.type && (def.type === "stdio") !== (input.kind === "stdio")) def.type = input.kind === "stdio" ? "stdio" : "http";
  try {
    // The version is checked again on the write's own stamped read, so nothing slips in between.
    destWrite(dest, input.name, def, input.version !== undefined ? { expectVersion: input.version } : {});
    return { ok: true, message: `updated '${input.name}' in ${dest.label} (backup saved)` };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, message: message === STALE_REVEAL ? message : `${dest.label}: ${message}` };
  }
}

/** The command line the Fields form shows once revealed: the program and its arguments, joined by spaces. */
function storedCommandLine(def: McpDef | null): string {
  return def?.command ? [def.command, ...(def.args ?? [])].join(" ") : "";
}

/** Env or headers as the Fields form shows them: one KEY=value per line. */
export function kvText(record: Record<string, string>): string {
  return Object.entries(record)
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
}

/** KEY=value lines compared without blank lines or surrounding spaces, as the form trims them. */
function kvComparable(text: string): string {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

export async function handleMcpRename({ name, newName }: { name: string; newName: string }, { paseo }: PluginHandlerContext) {
  if (!/^[A-Za-z0-9_-]+$/.test(newName)) {
    return { ok: false, message: "new name must be letters, numbers, hyphens, underscores" };
  }
  if (newName === name) return { ok: false, message: "new name is the same" };
  const destinations = await buildDestinations(paseo, { fresh: true });
  const renamed: string[] = [];
  const skipped: string[] = [];
  for (const dest of destinations) {
    const def = destReadOne(dest, name);
    if (!def) continue;
    if (destReadOne(dest, newName)) {
      skipped.push(`${dest.label}: '${newName}' already exists there`);
      continue;
    }
    try {
      destWrite(dest, newName, def); // write the copy first, then remove the old —
      destWrite(dest, name, null); //   a failure in between leaves both, never neither
      renamed.push(dest.label);
    } catch (error) {
      skipped.push(`${dest.label}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (renamed.length === 0) return { ok: false, message: ["nothing renamed", ...skipped].join("\n") };
  return {
    ok: true,
    message: [
      `renamed '${name}' → '${newName}' in: ${renamed.join(", ")} (backups saved). OAuth grants keyed to the old name may need re-authorizing in each CLI.`,
      ...skipped,
    ].join("\n"),
  };
}

/**
 * Health-check a remote server the way an MCP client would: a JSON-RPC
 * `initialize` POST with the configured headers, the URL sent intact (a token
 * in its query string is how some servers authenticate). Classification and
 * note redaction live in shared/health.ts so they are unit-testable.
 */
export async function probeHttp(url: string, headers: Record<string, string> | undefined) {
  return probeMcp(url, headers);
}

// Only MCP definitions and Claude project trust are shared between accounts.
// Provider preferences, prompts, output styles, and OAuth grants remain owned
// by the account that created them. Trust is the "you trusted this folder"
// answer and the onboarding flag, nothing else: a slot's own allowed tools,
// project servers and .mcp.json choices are its own and never replaced.
const SYNC_PROJECT_FIELDS = ["hasTrustDialogAccepted", "hasCompletedProjectOnboarding"];

// Paseo 0.7 exposes every registered project, including projects with no
// active workspace. Prefer that catalog so the MCP inventory is not tied to
// guessed folder roots; retain the old scan for earlier hosts.
//
// 0.15.0: the daemon's list is read through the shared daemon cache
// (server/daemon-cache.ts): a copy answers at once and is refreshed in the
// background, so the Add gallery and the sign-in read no longer wait on it.
type Project = { name: string; path: string };

export async function discoverProjects(
  paseo: PluginHandlerContext["paseo"] | null,
  options: { fresh?: boolean } = {},
): Promise<Project[]> {
  let projects: Project[] = [];
  if (paseo) {
    try {
      projects = [...(await projectList.read(paseo, options))];
    } catch {
      // Fall through to the directory scan supported by older hosts.
    }
  }
  if (projects.length === 0) {
    const roots = [join(HOME, ".superset", "projects"), join(HOME, "projects"), join(HOME, "code")];
    for (const root of roots) {
      let entries: string[] = [];
      try {
        entries = readdirSync(root);
      } catch {
        continue;
      }
      projects.push(...entries.map((entry) => ({ name: entry, path: join(root, entry) })));
    }
  }
  return projects;
}

// ---------------------------------------------------------------- accounts

export type AccountOptions = {
  /** Start a background `codex mcp list` when an account's answer is missing or old. Off for reads that show no Codex sign-in. */
  askCodex: boolean;
  /** Ask Codex again now, whatever the cache says (Refresh, a finished sign-in). */
  force?: boolean;
  /** Only this account (the agent panel needs one). */
  only?: { provider: string; email: string };
};

/**
 * Every account with its MCP sign-in state, read from files. Claude records
 * which servers each config dir still has to authorize in
 * `mcp-needs-auth-cache.json`, so its state is a file read. Codex state comes
 * from server/codex-auth.ts: the grant file now, plus Codex's own last answer
 * from a background check. No process is started on this path.
 */
export function collectAccounts(options: AccountOptions): McpAuthAccount[] {
  const wanted = (provider: string, email: string) =>
    !options.only || (options.only.provider === provider && options.only.email === email);
  const readNeeds = (dir: string): string[] => {
    const data = readJsonShared(join(dir, "mcp-needs-auth-cache.json"));
    return data ? Object.keys(data) : [];
  };
  // Claude's stored connector sign-ins (credentials file; read fresh, reduced to names at once, never
  // cached). null: the store can't be read here (macOS keeps them in the Keychain).
  const claudeGrants = (dir: string): StoredGrant[] | null => {
    const file = join(dir, ".credentials.json");
    const exists = existsSync(file);
    return claudeGrantsFrom({ file: exists ? readJson(file) : null, exists, platform: process.platform, nowMs: Date.now() });
  };
  const claude = (email: string, dir: string, configPath: string, isPrimary: boolean, oauthElsewhere: ReadonlySet<string>): McpAuthAccount => {
    const listed = readNeeds(dir);
    const authStatus = claudeStates({ grants: claudeGrants(dir), servers: jsonMcpRead(configPath), needsAuth: listed, oauthElsewhere });
    // A connector Claude has since signed in to drops off its needs-sign-in list here too: cards,
    // the chip and the Overview read that list before authStatus.
    const needsAuth = listed.filter((name) => authStatus[name] !== "connected");
    const configDirEnv = isPrimary && (process.env.CLAUDE_CONFIG_DIR ?? "").trim() ? claudePrimaryDir() : undefined;
    return {
      provider: "claude",
      email,
      dir,
      isPrimary,
      definedServers: Object.keys(jsonMcpRead(configPath)).length,
      needsAuth,
      authStatus,
      ...(configDirEnv ? { configDirEnv } : {}),
    };
  };
  const codex = (email: string, dir: string, isPrimary: boolean, ask = options.askCodex): McpAuthAccount => {
    const servers = destRead({ id: "", label: "", provider: "codex", providerId: "codex", account: email, configPath: join(dir, "config.toml"), format: "toml-mcp" });
    const view = codexAuthView(dir, servers, { askCli: ask, force: options.force });
    return {
      provider: "codex",
      email,
      dir,
      isPrimary,
      definedServers: tomlMcpNames(join(dir, "config.toml")).length,
      needsAuth: [],
      authStatus: view.states,
      statusAsOf: view.asOf,
      checking: view.checking,
      statusNote: view.staleReason ?? undefined,
    };
  };

  const slots = collectSlots();
  // Codex first: a connector any account signs in to with an account (Codex's states, or any Claude
  // sign-in record) is one Claude must sign in to as well, even before Claude has tried it. Every
  // Codex account counts for that, even when only one Claude account was asked for (the agent
  // panel); those are read from files only, never by asking Codex.
  const codexAll: Array<{ account: McpAuthAccount; keep: boolean }> = [];
  const primaryCodexDir = join(HOME, ".codex");
  const primaryCodexEmail = codexAccountEmail(primaryCodexDir);
  if (primaryCodexEmail) {
    const keep = wanted("codex", primaryCodexEmail);
    codexAll.push({ account: codex(primaryCodexEmail, primaryCodexDir, true, keep && options.askCodex), keep });
  }
  for (const slot of slots) {
    // The destination is keyed by the slot name. The Agents tab separately
    // flags a slot whose authenticated email does not match that name.
    if (slot.provider !== "codex" || !slot.loggedIn) continue;
    const keep = wanted("codex", slot.email);
    codexAll.push({ account: codex(slot.email, slot.dir, false, keep && options.askCodex), keep });
  }
  const codexAccounts = codexAll.filter((entry) => entry.keep).map((entry) => entry.account);
  const claudeDirs = [claudePrimaryDir(), ...slots.filter((slot) => slot.provider === "claude").map((slot) => slot.dir)];
  const oauthElsewhere = new Set<string>([
    ...codexAll.flatMap(({ account }) => Object.entries(account.authStatus).filter(([, state]) => state === "connected" || state === "not-connected").map(([name]) => name)),
    ...claudeDirs.flatMap((dir) => (claudeGrants(dir) ?? []).map((grant) => grant.serverName)),
  ]);

  const accounts: McpAuthAccount[] = [];
  // 0.20.1: Claude is listed even with no Anthropic account signed in (Claude that runs through a
  // router, say). Its connector sign-ins are its own, kept apart from that login, and every Claude
  // chat on this computer uses them. Before, no email meant no Claude sign-in rows at all.
  const primaryEmail = claudeAccountEmail(HOME);
  if ((primaryEmail || existsSync(claudePrimaryConfig())) && wanted("claude", primaryEmail)) {
    accounts.push(claude(primaryEmail, claudePrimaryDir(), claudePrimaryConfig(), true, oauthElsewhere));
  }
  for (const slot of slots) {
    if (slot.provider === "claude" && wanted("claude", slot.email)) accounts.push(claude(slot.email, slot.dir, join(slot.dir, ".claude.json"), false, oauthElsewhere));
  }
  return [...accounts, ...codexAccounts];
}

export async function handleMcpAuth(
  input: { refresh?: boolean } = {},
  context?: PluginHandlerContext,
) {
  const accounts = collectAccounts({ askCodex: true, force: input.refresh === true });
  const projectServers: Array<{ project: string; name: string; path: string }> = [];
  // Refresh re-reads the project list too, in the background: this read answers from the last copy.
  if (input.refresh === true) refreshDaemonReads("projects");
  const projects = await discoverProjects(context?.paseo ?? null);
  const seenProjectServers = new Set<string>();
  for (const project of projects) {
    const file = join(project.path, ".mcp.json");
    if (!existsSync(file)) continue;
    for (const name of Object.keys(jsonMcpRead(file))) {
      const key = `${file}\0${name}`;
      if (seenProjectServers.has(key)) continue;
      seenProjectServers.add(key);
      projectServers.push({ project: project.name, name, path: file });
    }
  }
  projectServers.sort((a, b) => a.project.localeCompare(b.project) || a.name.localeCompare(b.name));
  return { accounts, projectServers, checking: accounts.some((account) => account.checking === true) };
}


/**
 * Claude project trust from the primary account into one slot's config: for
 * every project the primary trusts, each of SYNC_PROJECT_FIELDS the slot's
 * entry LACKS is copied. A field the slot already has (even `false`) is its
 * own answer and is left as it is; nothing else in the entry changes.
 * Returns how many project entries changed.
 */
function mergeTrustedProjects(projects: Record<string, Record<string, unknown>>, config: Record<string, unknown>): number {
  const slotProjects = (config.projects as Record<string, Record<string, unknown>> | undefined) ?? {};
  let changed = 0;
  for (const [projectPath, entry] of Object.entries(projects)) {
    if (entry?.hasTrustDialogAccepted !== true) continue;
    const target = slotProjects[projectPath] ?? {};
    let touched = false;
    for (const field of SYNC_PROJECT_FIELDS) {
      if (!(field in entry) || field in target) continue;
      target[field] = entry[field];
      touched = true;
    }
    if (!touched) continue;
    slotProjects[projectPath] = target;
    changed += 1;
  }
  if (changed > 0) config.projects = slotProjects;
  return changed;
}

export async function handleMcpSync(): Promise<{ ok: boolean; log: string }> {
  const logs: string[] = [];
  const slots = collectSlots();
  const primary = readJson(claudePrimaryConfig());
  if (primary) {
    const mcp = (primary.mcpServers as Record<string, unknown> | undefined) ?? {};
    const projects = (primary.projects as Record<string, Record<string, unknown>> | undefined) ?? {};
    for (const slot of slots.filter((entry) => entry.provider === "claude")) {
      const path = join(slot.dir, ".claude.json");
      let read: ReturnType<typeof readStamped>;
      try {
        read = readStamped(path);
      } catch (error) {
        logs.push(`claude · ${slot.email}: SKIPPED — ${error instanceof Error ? error.message : String(error)}`);
        continue;
      }
      const config = read.text === null ? {} : parseJsonObject(read.text);
      if (config === null) {
        logs.push(`claude · ${slot.email}: SKIPPED — ${path} exists but is not valid JSON`);
        continue;
      }
      // Union, not replace: a server that exists only in this account (or an
      // auth header edited per account) must survive a sync.
      const slotServers = (config.mcpServers as Record<string, unknown> | undefined) ?? {};
      const added = Object.keys(mcp).filter((name) => !(name in slotServers)).length;
      config.mcpServers = { ...mcp, ...slotServers };
      const trusted = mergeTrustedProjects(projects, config);
      if (added === 0 && trusted === 0) {
        logs.push(`claude · ${slot.email}: already up to date`);
        continue;
      }
      try {
        const backup = backupFile(path);
        replaceGuarded(path, jsonLike(read.text, config), read.stamp, { backup });
      } catch (error) {
        logs.push(`claude · ${slot.email}: SKIPPED — ${error instanceof Error ? error.message : String(error)}`);
        continue;
      }
      logs.push(`claude · ${slot.email}: ${added} MCP server(s) added, trust copied to ${trusted} project(s)`);
    }
  }
  const codexPrimary = join(HOME, ".codex", "config.toml");
  if (existsSync(codexPrimary)) {
    // Copy only the MCP blocks the slot is missing, never the whole file — the
    // slot's own model/approval settings and per-account servers stay put.
    // One read of the primary file; per-name re-reads made this ~28 reads of it.
    let primaryText = "";
    try {
      primaryText = readFileSync(codexPrimary, "utf8");
    } catch {
      primaryText = "";
    }
    const primaryDefs: Array<[string, McpDef]> = [];
    const byHand: string[] = [];
    for (const name of tomlMcpNamesFromText(primaryText)) {
      const def = tomlMcpReadOneFromText(primaryText, name);
      if (def?.partial) byHand.push(name);
      else if (def) primaryDefs.push([name, def]);
    }
    for (const slot of slots.filter((entry) => entry.provider === "codex")) {
      const path = join(slot.dir, "config.toml");
      try {
        const { text: before, stamp } = tomlReadStamped(path);
        let text = before;
        // By name, in any form (an inline table counts): never clobber a per-account definition.
        const existing = tomlNamesAll(text);
        let added = 0;
        for (const [name, def] of primaryDefs) {
          if (existing.has(name)) continue;
          text = tomlApply(text, name, def);
          added += 1;
        }
        if (text !== before) writeTomlChecked(path, before, text, stamp);
        const skipped = byHand.filter((name) => !existing.has(name));
        logs.push(
          `codex · ${slot.email}: ${added} MCP server(s) added, ${existing.size} kept as-is${skipped.length > 0 ? `; copy ${skipped.join(", ")} by hand (settings over several lines)` : ""}`,
        );
      } catch (error) {
        logs.push(`codex · ${slot.email}: SKIPPED — ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
  if (logs.length === 0) return { ok: true, log: "no account slots to sync yet" };
  logs.push("==> MCP definitions and project trust only — OAuth grants never copied");
  return { ok: true, log: logs.join("\n") };
}
