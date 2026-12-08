import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { readStamped, replaceGuarded, writeFileSafely, type FileStamp } from "./safe-write";
import { spawn, type ChildProcess } from "node:child_process";
import { request as httpRequest } from "node:http";
import { chmodSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir, hostname } from "node:os";
import { basename, delimiter, dirname, join, resolve, sep } from "node:path";
import type { Destination } from "../../shared/connectors/contracts";
import { cliFailure, isSecretName, redactSecrets, redactValue } from "../../shared/connectors/redact";
import { genericParserMessage } from "../../shared/connectors/issues";
import { onShutdown } from "./lifecycle";
import { withDeadline } from "./run";
import {
  DIALECTS,
  backupFile,
  buildDestinations,
  destRead,
  destReadOne,
  dialectOf,
  envVarFor,
  jsonMcpRead,
  jsonSafeDef,
  maskValue,
  jsonLike,
  readJson,
  redactDetail,
  searchPath,
  tomlApply,
  tomlMcpNamesFromText,
  claudePrimaryDir,
  tomlMcpReadOneFromText,
  tomlKey,
  STALE_REVEAL,
  entryFromText,
  entryVersionFromText,
  parseJsonObject,
  tomlReadForWrite,
  tomlReadStamped,
  tomlString,
  writeTextAtomic,
  writeTomlChecked,
  TOML_SAFE_NAME,
  type McpDef,
} from "./handlers";
import type { Dialect, JsonIssue, LoginSession } from "../../shared/connectors/mcpjson";
import { findDaemonWorkspace } from "./daemon-cache";

const HOME = homedir();

/** The stand-in the panel shows instead of a token. Never legal in a config. */
const MASK = "•••";

/** One MCP server as Claude-shaped JSON — the single shape everything speaks. */
type Entry = Record<string, unknown>;

/**
 * What is stored at one destination: the canonical view plus whatever the
 * canonical view cannot express. `carry` holds TOML lines this model cannot
 * render as JSON (an inline table, say). They are invisible to the editor and
 * written back untouched, so an edit can never delete a setting it never showed.
 */
// `tables` and `partial` come from a TOML block: subtables kept as written,
// and why part of it can't be rewritten exactly (then nothing rewrites it).
type Stored = { entry: Entry; carry: string[]; tables?: McpDef["tables"]; partial?: string };

const COMMON_KEYS = new Set(["command", "args", "env", "url", "headers"]);

/** Keys that belong to one dialect family and have no word in another. */
const KEY_OWNERS: Record<string, Dialect[]> = {
  enabled: ["codex-toml", "grok-toml"],
};

const here = (): { line: number; column: number } => ({ line: 1, column: 1 });

/** Where a key sits in a JSON buffer, so an issue can point at it. */
function locate(text: string, key: string): { line: number; column: number } {
  const index = text.indexOf(`"${key}"`);
  if (index < 0) return here();
  const before = text.slice(0, index);
  return { line: before.split("\n").length, column: index - before.lastIndexOf("\n") };
}

// ------------------------------------------------------------------ TOML bridge

/**
 * A TOML scalar as a JSON value. Anything richer (inline table, mixed array)
 * returns undefined so the caller keeps the original line verbatim instead of
 * pretending to understand it.
 */
function tomlScalar(raw: string): unknown {
  const text = raw.trim();
  if (text === "true") return true;
  if (text === "false") return false;
  if (/^[+-]?\d+$/.test(text)) return Number.parseInt(text, 10);
  if (/^[+-]?\d*\.\d+$/.test(text)) return Number.parseFloat(text);
  if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) {
    try {
      return JSON.parse(text) as string;
    } catch {
      return undefined;
    }
  }
  if (text.length >= 2 && text.startsWith("'") && text.endsWith("'")) return text.slice(1, -1);
  if (text.startsWith("[") && text.endsWith("]")) {
    const inner = text.slice(1, -1).trim();
    if (inner === "") return [];
    const quoted = [...inner.matchAll(/"(?:[^"\\]|\\.)*"|'[^']*'/g)].map((match) => tomlScalar(match[0]));
    if (quoted.some((value) => typeof value !== "string")) return undefined;
    // A comma count that disagrees means something unquoted is in there, or a
    // string contains a comma — either way, do not risk a lossy reading.
    if (inner.split(",").filter((part) => part.trim() !== "").length !== quoted.length) return undefined;
    return quoted;
  }
  return undefined;
}

function tomlScalarText(value: unknown): string | null {
  try {
    if (typeof value === "string") return tomlString(value);
    if (typeof value === "boolean") return value ? "true" : "false";
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
    if (Array.isArray(value) && value.every((item) => typeof item === "string")) {
      return `[${value.map((item) => tomlString(item)).join(", ")}]`;
    }
  } catch {
    // A lone surrogate: no TOML file can hold it.
  }
  return null;
}

// ------------------------------------------------------------------ canonical read

function canonicaliseJson(raw: Entry): Entry {
  const entry: Entry = { ...raw };
  // A JSON config written with Codex's spelling still holds a real token. Read
  // it rather than reporting the server as credential-free — and write it back
  // under this dialect's own name, which is how such a file gets repaired.
  if (entry.http_headers && !entry.headers) entry.headers = entry.http_headers;
  delete entry.http_headers;
  delete entry.extra;
  delete entry.headerTable;
  return entry;
}

function tomlToCanonical(def: McpDef): Stored {
  const entry: Entry = {};
  if (def.command !== undefined) entry.command = def.command;
  if (def.args !== undefined) entry.args = def.args;
  if (def.url !== undefined) entry.url = def.url;
  if (def.env !== undefined) entry.env = def.env;
  if (def.headers !== undefined) entry.headers = def.headers;
  const carry: string[] = [];
  for (const line of def.extra ?? []) {
    const pair = /^\s*([A-Za-z0-9_-]+)\s*=\s*(.+?)\s*$/.exec(line);
    const value = pair ? tomlScalar(pair[2]) : undefined;
    if (pair && value !== undefined) entry[pair[1]] = value;
    else carry.push(line);
  }
  return { entry, carry, ...(def.tables ? { tables: def.tables } : {}), ...(def.partial ? { partial: def.partial } : {}) };
}

/** readStored from one fresh read, with the connector's version in that read (0.20.0: what a reveal carries). */
function readStoredFresh(dest: Destination, name: string): { stored: Stored | null; version: string } {
  let text: string | null = null;
  try {
    text = readStamped(dest.configPath).text;
  } catch {
    text = null;
  }
  const raw = entryFromText(dest.format, text, name);
  const stored = !raw ? null : DIALECTS[dialectOf(dest)].format === "json-mcp" ? { entry: canonicaliseJson(raw as Entry), carry: [] } : tomlToCanonical(raw);
  return { stored, version: entryVersionFromText(dest.format, text, name) };
}

function readStored(dest: Destination, name: string): Stored | null {
  if (DIALECTS[dialectOf(dest)].format === "json-mcp") {
    const raw = jsonMcpRead(dest.configPath)[name] as Entry | undefined;
    return raw ? { entry: canonicaliseJson(raw), carry: [] } : null;
  }
  const def = destReadOne(dest, name);
  return def ? tomlToCanonical(def) : null;
}

// ------------------------------------------------------------------ masking

const SECRET_SECTIONS = ["env", "headers"] as const;

function recordAt(entry: Entry, section: string): Record<string, string> | null {
  const value = entry[section];
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record: Record<string, string> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item !== "string") return null;
    record[key] = item;
  }
  return record;
}

/** Every place a secret is stored, as `section.key`. */
function secretPaths(entry: Entry): string[] {
  const paths: string[] = [];
  for (const section of SECRET_SECTIONS) {
    const record = recordAt(entry, section);
    for (const key of Object.keys(record ?? {})) paths.push(`${section}.${key}`);
  }
  return paths;
}

function maskEntry(entry: Entry): Entry {
  const masked: Entry = { ...entry };
  for (const section of SECRET_SECTIONS) {
    const record = recordAt(entry, section);
    if (!record) continue;
    masked[section] = Object.fromEntries(Object.entries(record).map(([key, value]) => [key, maskValue(value)]));
  }
  return masked;
}

/**
 * Display only (0.20.0): TOML lines kept as written (`carry`, and subtables
 * such as `[mcp_servers.x.oauth]`) as the app may show them. A secret-looking
 * key, or any key in a secret-looking table, keeps only its last four
 * characters; everything else still goes through the shared redactor. Writes
 * never use this: they keep the stored lines untouched.
 */
const SECRET_TABLE = /header|env|auth|oauth|secret|credential|token/i;
const SECRET_KEY = /key|token|secret|password|passwd|pwd|auth|credential|cookie|session/i;

function maskTomlLine(line: string, secretTable: boolean): string {
  const pair = /^(\s*("[^"]*"|'[^']*'|[^=\s]+)\s*=\s*)(.*?)\s*$/.exec(line);
  if (!pair || (!secretTable && !SECRET_KEY.test(pair[2]))) return redactSecrets(line);
  const quoted = /^"(.*)"$/.exec(pair[3]) ?? /^'(.*)'$/.exec(pair[3]);
  return `${pair[1]}"${quoted ? maskValue(quoted[1]) : MASK}"`;
}

export function maskCarryForDisplay(carry: readonly string[]): string[] {
  return carry.map((line) => maskTomlLine(line, false));
}

export function maskTablesForDisplay(tables: McpDef["tables"]): McpDef["tables"] {
  return tables?.map((table) => ({ sub: table.sub, lines: table.lines.map((line) => maskTomlLine(line, SECRET_TABLE.test(table.sub))) }));
}

/**
 * A definition as the app shows it with keys hidden (0.20.0): env and header
 * values masked, a secret flag's value in `args` hidden by position
 * (`--api-key X`), credentials in the address hidden, and any other setting
 * with a secret name (`bearer_token`) hidden. Display and redacted exports
 * only: never written back.
 */
export function maskForDisplay(entry: Entry): Entry {
  const shown = maskEntry(entry);
  // Everything but env and headers (masked above, keeping a hint) goes through the structural redactor:
  // a secret key at any depth (`oauth.password`), secret flags in `args`, credentials in `url`.
  for (const [key, value] of Object.entries(shown)) {
    if (key === "env" || key === "headers") continue;
    shown[key] = redactValue(value, isSecretName(key), key);
  }
  return shown;
}

/** What the app shows of one stored definition: keys masked, retained TOML masked, the rest redacted. */
function displayPreview(entry: Entry, stored: Stored | null, dialect: ReturnType<typeof dialectOf>, name: string, path: string): string {
  const spec = DIALECTS[dialect];
  const shown = toNative(maskForDisplay(entry), maskCarryForDisplay(stored?.carry ?? []), dialect, new Set(Object.keys(stored?.entry ?? {})));
  if (stored?.tables && shown.native.format === "toml-mcp") shown.native.def.tables = maskTablesForDisplay(stored.tables);
  return redactSecrets(renderNative(shown.native, name, path, spec.headerKey));
}

function containsMask(value: unknown): boolean {
  if (typeof value === "string") return value.includes(MASK);
  if (Array.isArray(value)) return value.some(containsMask);
  if (value && typeof value === "object") return Object.values(value as Entry).some(containsMask);
  return false;
}

/**
 * A masked value stands for the secret at that exact key in that exact
 * destination — per-account tokens are the whole point of managing them here.
 * Anything still wearing the sentinel afterwards is unresolvable, and the write
 * is refused rather than writing ••• into a config or destroying the real value.
 */
function resolveMasks(entry: Entry, stored: Entry | null): { entry: Entry; unresolved: string[] } {
  const resolved: Entry = { ...entry };
  const unresolved: string[] = [];
  for (const section of SECRET_SECTIONS) {
    const incoming = recordAt(entry, section);
    if (!incoming) continue;
    const storedRecord = stored ? recordAt(stored, section) : null;
    const next: Record<string, string> = {};
    for (const [key, value] of Object.entries(incoming)) {
      if (!value.includes(MASK)) {
        next[key] = value;
        continue;
      }
      const secret = storedRecord?.[key];
      if (typeof secret === "string") next[key] = secret;
      else unresolved.push(`${section}.${key}`);
    }
    resolved[section] = next;
  }
  for (const [key, value] of Object.entries(resolved)) {
    if (SECRET_SECTIONS.includes(key as (typeof SECRET_SECTIONS)[number])) continue;
    if (containsMask(value)) unresolved.push(key);
  }
  return { entry: resolved, unresolved };
}

// ------------------------------------------------------------------ placeholders

const PLACEHOLDERS: Array<[RegExp, string]> = [
  [/<[^<>\s]{2,60}>/, "an angle-bracket placeholder"],
  [/\$\{[^}]{1,60}\}/, "a ${…} placeholder"],
  [/\bchangeme\b/i, "'changeme'"],
  [/\bx{3,}\b/i, "'xxx'"],
  [/\byour[-_ ]?(token|key|secret|api)/i, "'your…' text"],
  [/\breplace[-_ ]?me\b/i, "'replace me'"],
];

/** Paths whose value still reads like something the user was meant to fill in. */
function placeholderPaths(entry: Entry, prefix = ""): string[] {
  const found: string[] = [];
  for (const [key, value] of Object.entries(entry)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") {
      const hit = PLACEHOLDERS.find(([pattern]) => pattern.test(value));
      if (hit) found.push(`${path} looks like ${hit[1]}`);
    } else if (Array.isArray(value)) {
      value.forEach((item, index) => {
        if (typeof item !== "string") return;
        const hit = PLACEHOLDERS.find(([pattern]) => pattern.test(item));
        if (hit) found.push(`${path}[${index}] looks like ${hit[1]}`);
      });
    } else if (value && typeof value === "object") {
      found.push(...placeholderPaths(value as Entry, path));
    }
  }
  return found;
}

// ------------------------------------------------------------------ dialect translation

type Native = { format: "json-mcp"; value: Entry } | { format: "toml-mcp"; def: McpDef };

/**
 * Translate the canonical entry into what this destination's language can hold.
 *
 * Two rules decide what survives. A key another dialect owns is dropped by name
 * — `enabled` means nothing to Claude, `type` means nothing to a TOML config —
 * so the caller can say so out loud. A key nobody owns survives if the target
 * can express it: TOML takes any scalar, and a JSON config takes a key it
 * already holds, which is what keeps a hand-added setting through an edit.
 */
function toNative(
  entry: Entry,
  carry: string[],
  dialect: Dialect,
  storedKeys: Set<string>,
): { native: Native; dropped: string[] } {
  const spec = DIALECTS[dialect];
  const dropped: string[] = [];
  const kept: Entry = {};

  for (const [key, value] of Object.entries(entry)) {
    if (value === undefined) continue;
    if (COMMON_KEYS.has(key)) {
      kept[key] = value;
      continue;
    }
    if (key === "type") {
      // Transport lives in the presence of url vs command in TOML; a `type`
      // line there is noise no CLI reads.
      if (spec.format === "json-mcp") kept.type = value;
      else dropped.push(`type has no equivalent in ${spec.label}`);
      continue;
    }
    const owners = KEY_OWNERS[key];
    if (owners && !owners.includes(dialect)) {
      dropped.push(`${key} has no equivalent in ${spec.label}`);
      continue;
    }
    if (spec.format === "toml-mcp") {
      if (tomlScalarText(value) === null) dropped.push(`${key} cannot be written as a TOML value`);
      else kept[key] = value;
      continue;
    }
    if (storedKeys.has(key)) kept[key] = value;
    else dropped.push(`${key} is not part of ${spec.label}'s JSON shape`);
  }

  if (spec.format === "json-mcp") {
    for (const line of carry) dropped.push(`${line.split("=")[0].trim()} is a TOML setting with no JSON equivalent`);
    // `writesType` only decides whether a missing one is invented. An explicit
    // type is JSON's own vocabulary, so it travels between JSON dialects rather
    // than being thrown away — dropping it would break an HTTP server outright.
    return { native: { format: "json-mcp", value: jsonSafeDef(kept as McpDef, spec.writesType ? "claude-json" : "other") as Entry }, dropped };
  }

  const def: McpDef = { headerTable: spec.headerKey };
  if (typeof kept.command === "string") def.command = kept.command;
  if (Array.isArray(kept.args)) def.args = kept.args as string[];
  if (typeof kept.url === "string") def.url = kept.url;
  const env = recordAt(kept, "env");
  const headers = recordAt(kept, "headers");
  if (env && Object.keys(env).length > 0) def.env = env;
  if (headers && Object.keys(headers).length > 0) def.headers = headers;
  const extra = [...carry];
  for (const [key, value] of Object.entries(kept)) {
    if (COMMON_KEYS.has(key)) continue;
    const text = tomlScalarText(value);
    if (text !== null) extra.push(`${tomlKey(key)} = ${text}`);
  }
  if (extra.length > 0) def.extra = extra;
  return { native: { format: "toml-mcp", def }, dropped };
}

function renderNative(native: Native, name: string, configPath: string, headerKey: "headers" | "http_headers"): string {
  if (native.format === "json-mcp") return `${JSON.stringify({ mcpServers: { [name]: native.value } }, null, 2)}\n`;
  return `${tomlApply("", name, native.def, configPath, headerKey).trim()}\n`;
}

// ------------------------------------------------------------------ validation

const JSON_SAFE_NAME = /^[A-Za-z0-9_.-]{1,64}$/;
const MAX_JSON_BYTES = 128 * 1024;

function validate(entry: Entry, name: string, dialect: Dialect, text: string): JsonIssue[] {
  const spec = DIALECTS[dialect];
  const issues: JsonIssue[] = [];
  const at = (key: string) => (text ? locate(text, key) : here());

  const nameOk = spec.format === "toml-mcp" ? TOML_SAFE_NAME.test(name) : JSON_SAFE_NAME.test(name);
  if (!nameOk) {
    issues.push({
      ...here(),
      code: "name-invalid",
      message:
        spec.format === "toml-mcp"
          ? `'${name}' is not a valid ${spec.label} table name — letters, numbers, - and _ only`
          : `'${name}' is not a usable connector name — letters, numbers, . - and _ only`,
    });
  }

  const hasUrl = typeof entry.url === "string" && entry.url.trim() !== "";
  const hasCommand = typeof entry.command === "string" && entry.command.trim() !== "";
  if (hasUrl === hasCommand) {
    issues.push({
      ...at(hasUrl ? "url" : "command"),
      code: "shape",
      message: hasUrl ? "a connector has either a url or a command, not both" : "a connector needs a url (on the web) or a command (on this computer)",
    });
  }
  if ("url" in entry && !hasUrl) issues.push({ ...at("url"), code: "shape", message: "url must be a non-empty string" });
  if ("command" in entry && !hasCommand) {
    issues.push({ ...at("command"), code: "shape", message: "command must be a non-empty string" });
  }
  if ("args" in entry && (!Array.isArray(entry.args) || entry.args.some((item) => typeof item !== "string"))) {
    issues.push({ ...at("args"), code: "shape", message: "args must be a list of strings" });
  }
  for (const section of SECRET_SECTIONS) {
    if (!(section in entry)) continue;
    if (recordAt(entry, section) === null) {
      issues.push({ ...at(section), code: "shape", message: `${section} must be a flat object of string values` });
    }
  }
  // Belt and braces: resolveMasks already reports what it could not restore, and
  // this makes it impossible for any other path to reach a write with a
  // sentinel still standing where a credential belongs.
  if (containsMask(entry)) {
    issues.push({ ...here(), code: "mask-unresolved", message: "a masked value survived — refusing to write ••• into a config" });
  }
  if (text.length > MAX_JSON_BYTES) {
    issues.push({ ...here(), code: "too-large", message: `that is ${Math.round(text.length / 1024)}KB — far larger than any connector's settings` });
  }
  return issues;
}

// ------------------------------------------------------------------ paste normalisation

export function stripJsonComments(text: string): { text: string; removed: boolean } {
  let out = "";
  let removed = false;
  let inString = false;
  let escaped = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      out += char;
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      out += char;
      continue;
    }
    if (char === "/" && text[index + 1] === "/") {
      removed = true;
      while (index < text.length && text[index] !== "\n") index += 1;
      out += "\n";
      continue;
    }
    if (char === "/" && text[index + 1] === "*") {
      removed = true;
      const end = text.indexOf("*/", index + 2);
      index = end === -1 ? text.length : end + 1;
      continue;
    }
    out += char;
  }
  return { text: out, removed };
}

export function stripTrailingCommas(text: string): { text: string; removed: boolean } {
  let out = "";
  let removed = false;
  let inString = false;
  let escaped = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      out += char;
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      out += char;
      continue;
    }
    if (char === ",") {
      const rest = text.slice(index + 1);
      const next = /^\s*([}\]])/.exec(rest);
      if (next) {
        removed = true;
        continue;
      }
    }
    out += char;
  }
  return { text: out, removed };
}

/**
 * Make what people actually paste readable, and say out loud what was done to
 * it — a silent fixup is how a user ends up not recognising their own config.
 */
function normalise(raw: string): { text: string; notes: string[]; name: string } {
  const notes: string[] = [];
  let text = raw.trim();
  let name = "";

  if (text.startsWith("```")) {
    text = text
      .replace(/^```[A-Za-z0-9_-]*[ \t]*\r?\n?/, "")
      .replace(/```\s*$/, "")
      .trim();
    notes.push("removed a ``` code fence");
  }

  const addJson = /^(?:\$\s*)?claude\s+mcp\s+add-json\s+(?:-{1,2}[^\s]+\s+)*([A-Za-z0-9_.-]+)\s+(['"])([\s\S]*)\2\s*$/.exec(text);
  if (addJson) {
    name = addJson[1];
    text = addJson[3].trim();
    notes.push(`unwrapped 'claude mcp add-json ${name} …' and took '${name}' as the name`);
  }

  const comments = stripJsonComments(text);
  if (comments.removed) {
    text = comments.text;
    notes.push("removed // and /* */ comments");
  }
  const commas = stripTrailingCommas(text);
  if (commas.removed) {
    text = commas.text;
    notes.push("removed trailing commas");
  }
  return { text: text.trim(), notes, name };
}

function syntaxIssue(text: string, error: unknown): JsonIssue {
  const raw = error instanceof Error ? error.message : String(error);
  // The parser's words without the text it quotes (0.20.0): the position comes from `raw`, the message doesn't carry input.
  const message = genericParserMessage(raw);
  const position = /position (\d+)/.exec(raw);
  if (position) {
    const before = text.slice(0, Number.parseInt(position[1], 10));
    return {
      line: before.split("\n").length,
      column: before.length - before.lastIndexOf("\n"),
      code: "json-syntax",
      message,
    };
  }
  const lineCol = /line (\d+) column (\d+)/.exec(raw);
  if (lineCol) {
    return { line: Number.parseInt(lineCol[1], 10), column: Number.parseInt(lineCol[2], 10), code: "json-syntax", message };
  }
  return { ...here(), code: "json-syntax", message };
}

// ------------------------------------------------------------------ two-phase write

// `stored` is what the caller already read from this destination — planWrites
// uses it as-is rather than reading the same file again per pair.
/** `expectVersion` (0.20.0): the connector's version when the hand editor revealed it. */
type Pair = { dest: Destination; name: string; entry: Entry; stored: Stored | null; expectVersion?: string };

type Plan = {
  issues: JsonIssue[];
  dropped: string[];
  previews: Map<string, string>;
  commit: () => { written: string[]; failed: string[] };
};

function comparable(def: McpDef): string {
  return JSON.stringify({
    command: def.command ?? null,
    args: def.args ?? [],
    url: def.url ?? null,
    env: def.env ?? {},
    headers: def.headers ?? {},
    extra: [...(def.extra ?? [])].map((line) => line.trim()).sort(),
    tables: def.tables ?? [],
  });
}

/**
 * Build every file this write touches, in memory, and check the result before
 * anything reaches disk. A TOML document is re-parsed and compared against what
 * it was meant to say, because a name or a value that serialises wrong takes the
 * rest of the file down with it. Nothing is written until every pair passes, so
 * a five-server import into seven destinations is all or nothing.
 */
function planWrites(pairs: Pair[]): Plan {
  const issues: JsonIssue[] = [];
  const dropped: string[] = [];
  const previews = new Map<string, string>();
  const documents = new Map<string, { dest: Destination; text: string; before: string; stamp: FileStamp }>();
  const jsonConfigs = new Map<string, Record<string, unknown>>();
  const readsAtPlan = new Map<string, { text: string | null; stamp: FileStamp }>();

  for (const pair of pairs) {
    const dialect = dialectOf(pair.dest);
    const spec = DIALECTS[dialect];
    const path = pair.dest.configPath;
    const key = `${path}::${pair.name}`;

    const stored = pair.stored;
    if (stored?.partial) {
      issues.push({ ...here(), code: "shape", message: `edit '${pair.name}' in ${pair.dest.label} by hand: ${stored.partial}` });
      continue;
    }
    const translated = toNative(pair.entry, stored?.carry ?? [], dialect, new Set(Object.keys(stored?.entry ?? {})));
    // Subtables this model doesn't show (`env_http_headers`, `tools.<tool>`) stay in the file they came from.
    if (stored?.tables && translated.native.format === "toml-mcp") translated.native.def.tables = stored.tables;
    for (const note of translated.dropped) dropped.push(`${pair.dest.label}: ${note}`);
    // The preview is shown in the app (0.20.0): masks were restored above for the write only, and retained
    // TOML (carry lines, subtables like `oauth`) is masked separately from what is written.
    previews.set(key, displayPreview(pair.entry, stored ?? null, dialect, pair.name, path));

    if (translated.native.format === "json-mcp") {
      if (!jsonConfigs.has(path)) {
        // A file that exists but will not parse must never be rewritten: it
        // holds account identity and project history, not only MCP servers.
        let read: ReturnType<typeof readStamped>;
        try {
          read = readStamped(path);
        } catch (error) {
          issues.push({ ...here(), code: "shape", message: error instanceof Error ? error.message : String(error) });
          continue;
        }
        const config = read.text === null ? {} : parseJsonObject(read.text);
        if (config === null) {
          issues.push({ ...here(), code: "shape", message: `${path} exists but is not valid JSON — refusing to overwrite it` });
          continue;
        }
        jsonConfigs.set(path, config);
        // The read this plan was built from (0.20.0): the commit writes only if the file is still exactly this.
        readsAtPlan.set(path, read);
      }
      const config = jsonConfigs.get(path);
      if (!config) continue;
      // Checked on the very read the write is built from: a token rotated since Reveal is never overwritten.
      if (pair.expectVersion !== undefined && entryVersionFromText("json-mcp", readsAtPlan.get(path)?.text ?? null, pair.name) !== pair.expectVersion) {
        issues.push({ ...here(), code: "shape", message: STALE_REVEAL });
        continue;
      }
      const servers = (config.mcpServers as Record<string, unknown> | undefined) ?? {};
      servers[pair.name] = translated.native.value;
      config.mcpServers = servers;
      continue;
    }

    if (!documents.has(path)) {
      try {
        const read = tomlReadStamped(path);
        documents.set(path, { dest: pair.dest, text: read.text, before: read.text, stamp: read.stamp });
      } catch (error) {
        issues.push({ ...here(), code: "shape", message: error instanceof Error ? error.message : String(error) });
        continue;
      }
    }
    const document = documents.get(path);
    if (!document) continue;
    if (pair.expectVersion !== undefined && entryVersionFromText("toml-mcp", document.before, pair.name) !== pair.expectVersion) {
      issues.push({ ...here(), code: "shape", message: STALE_REVEAL });
      continue;
    }
    let next = "";
    try {
      next = tomlApply(document.text, pair.name, translated.native.def, path, spec.headerKey);
    } catch (error) {
      issues.push({ ...here(), code: "name-invalid", message: error instanceof Error ? error.message : String(error) });
      continue;
    }
    const reparsed = tomlMcpReadOneFromText(next, pair.name);
    if (!reparsed || comparable(reparsed) !== comparable(translated.native.def)) {
      issues.push({
        ...here(),
        code: "roundtrip-failed",
        message: `'${pair.name}' did not read back the same from ${pair.dest.label} — nothing was written`,
      });
      continue;
    }
    const usedHeaderTable = reparsed.headerTable ?? spec.headerKey;
    if (translated.native.def.headers && usedHeaderTable !== spec.headerKey) {
      issues.push({
        ...here(),
        code: "roundtrip-failed",
        message: `headers landed in [${usedHeaderTable}] instead of [${spec.headerKey}] for ${pair.dest.label}`,
      });
      continue;
    }
    document.text = next;
  }

  // Serialise JSON once here so the very bytes that were checked are the bytes
  // that get written.
  const jsonTexts = new Map<string, string>();
  for (const [path, config] of jsonConfigs) {
    // The file's own layout is kept (0.20.0): its indent and final newline.
    const text = jsonLike(readsAtPlan.get(path)?.text ?? null, config);
    try {
      JSON.parse(text);
    } catch (error) {
      issues.push({ ...here(), code: "roundtrip-failed", message: `${path}: ${error instanceof Error ? error.message : String(error)}` });
      continue;
    }
    jsonTexts.set(path, text);
  }

  const commit = () => {
    const written: string[] = [];
    const failed: string[] = [];
    const label = (path: string) => pairs.find((pair) => pair.dest.configPath === path)?.dest.label ?? path;
    for (const [path, text] of jsonTexts) {
      try {
        const read = readsAtPlan.get(path);
        if (!read) throw new Error("no read to compare with; nothing written");
        const backup = backupFile(path);
        replaceGuarded(path, text, read.stamp, { backup });
        written.push(label(path));
      } catch (error) {
        failed.push(`${label(path)}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    for (const [path, document] of documents) {
      try {
        // The text read when the plan was made, not a fresh one: a change since then aborts the write.
        writeTomlChecked(path, document.before, document.text, document.stamp);
        written.push(document.dest.label);
      } catch (error) {
        failed.push(`${document.dest.label}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return { written, failed };
  };

  return { issues, dropped, previews, commit };
}

// ------------------------------------------------------------------ raw get / put

export async function handleMcpRawGet({ name, reveal }: { name: string; reveal: boolean }, { paseo }: PluginHandlerContext) {
  const destinations = await buildDestinations(paseo);
  let containsSecrets = false;
  const rows = destinations.map((dest) => {
    const dialect = dialectOf(dest);
    const spec = DIALECTS[dialect];
    const { stored, version } = readStoredFresh(dest, name);
    if (!stored) {
      return { destId: dest.id, destLabel: dest.label, dialect, found: false, json: "", masked: false, nativePreview: "" };
    }
    const secrets = secretPaths(stored.entry);
    if (secrets.length > 0) containsSecrets = true;
    // Keys hidden: a read-only view (the editor loads the real text separately to edit), so it is masked for display.
    const shown = reveal ? stored.entry : maskForDisplay(stored.entry);
    const { native } = toNative(shown, stored.carry, dialect, new Set(Object.keys(stored.entry)));
    // Keys hidden: the saved config as shown goes through the same display masking as the editor's preview.
    const nativePreview = reveal ? renderNative(native, name, dest.configPath, spec.headerKey) : displayPreview(stored.entry, stored, dialect, name, dest.configPath);
    return {
      destId: dest.id,
      destLabel: dest.label,
      dialect,
      found: true,
      json: reveal ? `${JSON.stringify(shown, null, 2)}\n` : redactSecrets(`${JSON.stringify(shown, null, 2)}\n`),
      masked: !reveal && secrets.length > 0,
      nativePreview,
      version,
    };
  });
  return { rows, containsSecrets };
}

/** Read one server out of whatever wrapper the buffer happens to use. */
function unwrapSingle(parsed: unknown, name: string): { entry: Entry | null; note: string } {
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { entry: null, note: "" };
  const object = parsed as Entry;
  for (const wrapper of ["mcpServers", "servers"] as const) {
    const inner = object[wrapper];
    if (inner && typeof inner === "object" && !Array.isArray(inner)) {
      const record = inner as Entry;
      const picked = (record[name] ?? Object.values(record)[0]) as Entry | undefined;
      if (picked && typeof picked === "object") return { entry: picked, note: `read the '${wrapper}' wrapper` };
    }
  }
  if ("url" in object || "command" in object) return { entry: object, note: "" };
  const keys = Object.keys(object);
  if (keys.length === 1) {
    const inner = object[keys[0]];
    if (inner && typeof inner === "object" && !Array.isArray(inner)) {
      return { entry: inner as Entry, note: `read past the outer '${keys[0]}' key` };
    }
  }
  return { entry: object, note: "" };
}

export async function handleMcpRawPut(
  { name, destId, json, dryRun, version }: { name: string; destId: string; json: string; dryRun: boolean; version?: string },
  { paseo }: PluginHandlerContext,
) {
  const empty = { ok: false, preview: "", dropped: [] as string[] };
  const destinations = await buildDestinations(paseo, { fresh: true });
  const dest = destinations.find((candidate) => candidate.id === destId);
  if (!dest) {
    return {
      ...empty,
      issues: [{ ...here(), code: "not-found" as const, message: `unknown destination ${destId}` }],
      warnings: [],
      message: "nothing written",
    };
  }
  const dialect = dialectOf(dest);
  const { text, notes } = normalise(json);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { ...empty, issues: [syntaxIssue(text, error)], warnings: notes, message: "that is not valid JSON — nothing written" };
  }
  const unwrapped = unwrapSingle(parsed, name);
  if (!unwrapped.entry) {
    return {
      ...empty,
      issues: [{ ...here(), code: "shape" as const, message: "expected an object describing one connector" }],
      warnings: notes,
      message: "nothing written",
    };
  }
  const warnings = [...notes];
  if (unwrapped.note) warnings.push(unwrapped.note);

  const stored = readStored(dest, name);
  const resolved = resolveMasks(canonicaliseJson(unwrapped.entry), stored?.entry ?? null);
  const issues: JsonIssue[] = resolved.unresolved.map((path) => ({
    ...locate(text, path.split(".").pop() ?? path),
    code: "mask-unresolved" as const,
    message: `${path} is still masked and there is no stored value here to restore — press Show keys and paste the real one`,
  }));
  issues.push(...validate(resolved.entry, name, dialect, text));

  const plan = planWrites([{ dest, name, entry: resolved.entry, stored, ...(version !== undefined ? { expectVersion: version } : {}) }]);
  const preview = plan.previews.get(`${dest.configPath}::${name}`) ?? "";
  issues.push(...plan.issues);

  if (issues.length > 0) {
    return { ok: false, issues, warnings, preview, dropped: plan.dropped, message: "nothing written — fix the problems above" };
  }
  if (dryRun) {
    return { ok: true, issues, warnings, preview, dropped: plan.dropped, message: `'${name}' would be written to ${dest.label}` };
  }
  const { written, failed } = plan.commit();
  return {
    ok: written.length > 0,
    issues,
    warnings,
    preview,
    dropped: plan.dropped,
    message: written.length > 0 ? `wrote '${name}' to ${dest.label} (backup saved)` : failed.join("\n") || "nothing written",
  };
}

// ------------------------------------------------------------------ import

// The one redacting summariser lives in handlers.server.ts; this just reshapes
// a canonical entry into the McpDef it expects.
function summarise(entry: Entry): string {
  return redactDetail({
    url: typeof entry.url === "string" ? entry.url : undefined,
    command: typeof entry.command === "string" ? entry.command : undefined,
    args: Array.isArray(entry.args) ? (entry.args as string[]) : undefined,
  });
}

/** A name for a paste that arrived without one. */
function inferName(entry: Entry): string {
  if (typeof entry.url === "string") {
    try {
      const host = new URL(entry.url).hostname.replace(/^(www|api|mcp)\./, "");
      const slug = host.split(".")[0]?.replace(/[^A-Za-z0-9_-]/g, "-");
      if (slug) return slug;
    } catch {
      // fall through to the command below
    }
  }
  if (typeof entry.command === "string") {
    const args = Array.isArray(entry.args) ? (entry.args as string[]) : [];
    const pkg = args.find((arg) => !arg.startsWith("-"));
    const source = pkg ?? entry.command;
    const slug = basename(source).replace(/^@[^/]+\//, "").replace(/[^A-Za-z0-9_-]/g, "-");
    if (slug) return slug;
  }
  return "server";
}

function parsedRow(name: string, entry: Entry) {
  return {
    name,
    json: `${JSON.stringify(entry, null, 2)}\n`,
    kind: typeof entry.command === "string" ? ("stdio" as const) : ("http" as const),
    summary: summarise(entry),
    hasPlaceholders: placeholderPaths(entry),
  };
}

export async function handleMcpImportParse({ blob }: { blob: string }) {
  const { text, notes, name: wrapperName } = normalise(blob);
  const servers: Array<ReturnType<typeof parsedRow>> = [];
  const issues: JsonIssue[] = [];
  const normalisations = [...notes];

  if (text === "") {
    return { servers, normalisations, issues: [{ ...here(), code: "shape" as const, message: "nothing to read" }] };
  }

  let parsed: unknown;
  let jsonError: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    jsonError = error;
  }

  if (jsonError !== null) {
    // Last shape people paste: a Codex block, lifted straight out of config.toml.
    const names = tomlMcpNamesFromText(text);
    if (names.length === 0) {
      return { servers, normalisations, issues: [syntaxIssue(text, jsonError)] };
    }
    for (const tomlName of names) {
      const def = tomlMcpReadOneFromText(text, tomlName);
      if (!def) {
        issues.push({ ...here(), code: "shape" as const, message: `[mcp_servers.${tomlName}] has neither a url nor a command` });
        continue;
      }
      servers.push(parsedRow(tomlName, tomlToCanonical(def).entry));
    }
    normalisations.push(`read ${servers.length} connector(s) out of a TOML [mcp_servers.…] block`);
    return { servers, normalisations, issues };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { servers, normalisations, issues: [{ ...here(), code: "shape" as const, message: "expected a JSON object" }] };
  }
  const object = parsed as Entry;
  const looksLikeServer = (value: unknown): value is Entry =>
    Boolean(value) && typeof value === "object" && !Array.isArray(value) && ("url" in (value as Entry) || "command" in (value as Entry));

  const fromRecord = (record: Entry, note: string) => {
    if (note) normalisations.push(note);
    for (const [key, value] of Object.entries(record)) {
      if (!looksLikeServer(value)) {
        issues.push({ ...locate(text, key), code: "shape" as const, message: `'${key}' has neither a url nor a command` });
        continue;
      }
      servers.push(parsedRow(key, canonicaliseJson(value)));
    }
  };

  const mcpServers = object.mcpServers;
  const plainServers = object.servers;
  if (mcpServers && typeof mcpServers === "object" && !Array.isArray(mcpServers)) {
    fromRecord(mcpServers as Entry, "read the 'mcpServers' wrapper");
  } else if (plainServers && typeof plainServers === "object" && !Array.isArray(plainServers)) {
    fromRecord(plainServers as Entry, "read the 'servers' wrapper");
  } else if (looksLikeServer(object)) {
    const name = wrapperName || inferName(object);
    if (!wrapperName) normalisations.push(`the paste had no name — called it '${name}'`);
    servers.push(parsedRow(name, canonicaliseJson(object)));
  } else if (Object.values(object).some(looksLikeServer)) {
    fromRecord(object, Object.keys(object).length === 1 ? "took the single top-level key as the connector name" : "read a name → connector map");
  } else {
    issues.push({ ...here(), code: "shape", message: "could not find a connector here — expected mcpServers, a name → connector map, or a bare {command…}/{url…}" });
  }
  return { servers, normalisations, issues };
}

export async function handleMcpImportApply(
  {
    servers,
    targets,
    overwrite,
    allowPlaceholders,
  }: { servers: Array<{ name: string; json: string }>; targets: string[]; overwrite: boolean; allowPlaceholders: boolean },
  { paseo }: PluginHandlerContext,
) {
  const destinations = await buildDestinations(paseo, { fresh: true });
  const issues: JsonIssue[] = [];
  const skipped: string[] = [];
  const pairs: Pair[] = [];

  const chosen = targets.map((target) => destinations.find((candidate) => candidate.id === target) ?? target);
  for (const entry of chosen) {
    if (typeof entry === "string") issues.push({ ...here(), code: "not-found", message: `unknown destination ${entry}` });
  }
  const dests = chosen.filter((entry): entry is Destination => typeof entry !== "string");

  for (const server of servers) {
    const { text } = normalise(server.json);
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      issues.push(syntaxIssue(text, error));
      continue;
    }
    const unwrapped = unwrapSingle(parsed, server.name);
    if (!unwrapped.entry) {
      issues.push({ ...here(), code: "shape", message: `'${server.name}' is not an object describing a connector` });
      continue;
    }
    const incoming = canonicaliseJson(unwrapped.entry);
    if (!allowPlaceholders) {
      for (const note of placeholderPaths(incoming)) {
        issues.push({ ...locate(text, note.split(" ")[0].split(".").pop() ?? ""), code: "placeholder", message: `${server.name}: ${note}` });
      }
    }
    for (const dest of dests) {
      const stored = readStored(dest, server.name);
      if (stored && !overwrite) {
        skipped.push(`${dest.label}: '${server.name}' is already there`);
        continue;
      }
      const resolved = resolveMasks(incoming, stored?.entry ?? null);
      for (const path of resolved.unresolved) {
        issues.push({
          ...here(),
          code: "mask-unresolved",
          message: `${server.name} → ${dest.label}: ${path} is still masked and has no stored value here`,
        });
      }
      // Replacing a definition must not quietly switch a disabled server back
      // on: an import carries no opinion about `enabled`, so the stored one wins.
      const entry: Entry = { ...resolved.entry };
      if (!("enabled" in entry) && stored && "enabled" in stored.entry) entry.enabled = stored.entry.enabled;
      issues.push(...validate(entry, server.name, dialectOf(dest), text));
      pairs.push({ dest, name: server.name, entry, stored });
    }
  }

  if (issues.length > 0) {
    return { ok: false, written: [], skipped, issues, message: "nothing was written — every destination is untouched" };
  }
  if (pairs.length === 0) {
    return { ok: false, written: [], skipped, issues, message: skipped.length > 0 ? "everything was already there" : "nothing to write" };
  }
  const plan = planWrites(pairs);
  if (plan.issues.length > 0) {
    return { ok: false, written: [], skipped, issues: plan.issues, message: "nothing was written — every destination is untouched" };
  }
  const { written, failed } = plan.commit();
  const names = [...new Set(pairs.map((pair) => pair.name))];
  return {
    ok: written.length > 0 && failed.length === 0,
    written,
    skipped: [...skipped, ...failed],
    issues: [],
    message: [
      written.length > 0 ? `wrote ${names.length} connector(s) to ${written.length} place(s) (backups saved)` : "nothing written",
      ...plan.dropped,
    ].join("\n"),
  };
}

// ------------------------------------------------------------------ export

/** Everything stored at one destination, read in a single pass over its file. */
function readStoredAll(dest: Destination): Record<string, Stored> {
  if (DIALECTS[dialectOf(dest)].format === "json-mcp") {
    return Object.fromEntries(
      Object.entries(jsonMcpRead(dest.configPath)).map(([name, raw]) => [name, { entry: canonicaliseJson(raw as Entry), carry: [] }]),
    );
  }
  return Object.fromEntries(Object.entries(destRead(dest)).map(([name, def]) => [name, tomlToCanonical(def)]));
}

function bestStored(
  destinations: Destination[],
  storedByDest: Map<string, Record<string, Stored>>,
  name: string,
): { stored: Stored; dest: Destination } | null {
  let fallback: { stored: Stored; dest: Destination } | null = null;
  for (const dest of destinations) {
    const stored = storedByDest.get(dest.id)?.[name];
    if (!stored) continue;
    // A JSON source is already the shape this export speaks, so prefer it.
    if (DIALECTS[dialectOf(dest)].format === "json-mcp") return { stored, dest };
    fallback ??= { stored, dest };
  }
  return fallback;
}

export async function handleMcpExport(
  { scope, name, destId, reveal }: { scope: "one" | "all"; name?: string; destId?: string; reveal: boolean },
  { paseo }: PluginHandlerContext,
) {
  const destinations = await buildDestinations(paseo);
  const chosen = destId ? destinations.find((candidate) => candidate.id === destId) : undefined;
  const pool = chosen ? [chosen] : destinations;
  // One read per destination; every per-name lookup below hits this map.
  const storedByDest = new Map(pool.map((dest) => [dest.id, readStoredAll(dest)] as const));
  const names =
    scope === "one"
      ? [name ?? ""].filter(Boolean)
      : [...new Set([...storedByDest.values()].flatMap((record) => Object.keys(record)))].sort();

  const mcpServers: Record<string, Entry> = {};
  const redacted: string[] = [];
  let anySecrets = false;
  for (const serverName of names) {
    const found = bestStored(pool, storedByDest, serverName);
    if (!found) continue;
    const secrets = secretPaths(found.stored.entry);
    if (secrets.length > 0) anySecrets = true;
    if (!reveal) for (const path of secrets) redacted.push(`${serverName} ${path}`);
    // Export in Claude's shape whatever the source was, so it can be pasted
    // straight back into a README, a colleague's config, or this importer.
    const { native } = toNative(reveal ? found.stored.entry : maskForDisplay(found.stored.entry), [], "claude-json", new Set(Object.keys(found.stored.entry)));
    if (native.format === "json-mcp") mcpServers[serverName] = native.value;
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const header = [`// ${Object.keys(mcpServers).length} connector(s) exported by Paseo MCP on ${stamp}`];
  if (redacted.length > 0) {
    header.push(`// ${redacted.length} secret value(s) redacted: ${redacted.slice(0, 6).join(", ")}${redacted.length > 6 ? ", …" : ""}`);
    header.push("// Export again with Include keys to include them.");
  } else if (reveal && anySecrets) {
    header.push("// CONTAINS REAL CREDENTIALS IN PLAIN TEXT — treat this file as a secret.");
  }
  header.push("// The comment lines above are stripped on import.");

  return {
    text: `${header.join("\n")}\n${JSON.stringify({ mcpServers }, null, 2)}\n`,
    filename: scope === "one" && name ? `mcp-${name}.json` : `mcp-servers-${stamp}.json`,
    containsSecrets: reveal && anySecrets,
  };
}

const MAX_EXPORT_BYTES = 4 * 1024 * 1024;

export async function handleMcpExportFile({ text, filename }: { text: string; filename: string }) {
  if (text.trim() === "") return { ok: false, path: "", message: "nothing to write" };
  if (text.length > MAX_EXPORT_BYTES) return { ok: false, path: "", message: "that export is implausibly large — refusing to write it" };
  const safe = basename(filename).replace(/[^A-Za-z0-9._-]/g, "-").replace(/^\.+/, "") || "mcp-servers.json";
  const directory = join(HOME, "Downloads");
  const path = resolve(directory, safe);
  // A filename is client input. Anything that escapes the home directory —
  // traversal, an absolute path, a symlinked name — is refused outright.
  if (!path.startsWith(`${HOME}${sep}`)) return { ok: false, path: "", message: "refusing to write outside your home directory" };
  try {
    mkdirSync(directory, { recursive: true });
    writeFileSafely(path, text, 0o600);
    chmodSync(path, 0o600); // an existing file keeps its old mode through a rename
    return { ok: true, path, message: `wrote ${path} (readable only by you)` };
  } catch (error) {
    return { ok: false, path: "", message: error instanceof Error ? error.message : String(error) };
  }
}

// ------------------------------------------------------------------ OAuth

type Live = { session: LoginSession; child: ChildProcess; timer: ReturnType<typeof setTimeout> };

const logins = new Map<string, Live>();

const ANSI = /\x1b\[[0-9;?]*[ -\/]*[@-~]/g;
/** OSC sequences, including the OSC-8 hyperlink wrapper a pty paints links with. */
const OSC = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g;
const URL_IN_TEXT = /https?:\/\/[^\s'"<>()\]]+/g;
/** Hosts a CLI's own OAuth callback listener may live on. Nothing else is dialled. */
const CALLBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
/** A human has to carry a URL between two machines, so give them five minutes. */
const LOGIN_TIMEOUT_MS = 300_000;

/** Colour codes and hyperlink wrappers both hide the link; strip them together. */
function stripEscapes(text: string): string {
  return text.replace(OSC, "").replace(ANSI, "").replace(/\x1b/g, "");
}

/** One run of text can hold two links back to back once a hyperlink wrapper is
 * stripped, or once wrapped rows are rejoined. Keep only the first. */
function firstUrlIn(candidate: string): string {
  return candidate.split(/(?=https?:\/\/)/).filter(Boolean)[0] ?? candidate;
}

function urlsIn(text: string): string[] {
  const found = [...text.matchAll(URL_IN_TEXT)].map((match) => firstUrlIn(match[0].replace(/[.,;:]+$/, "")));
  return [...new Set(found)];
}

/**
 * A pty paints the link twice — once plainly, once inside a hyperlink wrapper —
 * and wraps long rows at the terminal width. So read the link as printed first,
 * and only fall back to rejoining wrapped rows when nothing usable was printed;
 * rejoining unconditionally would splice two copies into one dead link.
 */
function extractLoginUrl(text: string): string {
  const printed = urlsIn(text);
  const usable = printed.filter((candidate) => callbackTarget(candidate) !== null);
  if (usable.length > 0) return usable[0]!;
  const rejoined = urlsIn(text.replace(/\r/g, "").replace(/\n(?=\S)/g, ""));
  return rejoined.find((candidate) => callbackTarget(candidate) !== null) ?? printed[0] ?? "";
}

export function cliPath(provider: "claude" | "codex"): string {
  for (const directory of searchPath()) {
    const candidate = join(directory, provider);
    if (existsSync(candidate)) return candidate;
  }
  return "";
}

export function accountEnvironment(provider: "claude" | "codex", accountDir: string) {
  const variable = envVarFor(provider);
  const defaultDir = provider === "claude" ? claudePrimaryDir() : join(HOME, ".codex");
  const primary = !accountDir || resolve(accountDir) === resolve(defaultDir);
  const env = { ...process.env } as NodeJS.ProcessEnv;
  // The primary Claude is whatever this daemon's Claude uses, so its CLAUDE_CONFIG_DIR stays (0.20.1).
  // Before, it was removed, and a sign-in looked at ~/.claude.json, which that Claude never reads.
  if (primary) {
    if (provider !== "claude") delete env[variable];
  } else env[variable] = accountDir;
  return { env, effectiveDir: primary ? "" : accountDir, keyDir: primary ? "primary" : accountDir };
}

async function workspaceLoginDirectory(
  workspaceId: string | undefined,
  server: string,
  paseo: PluginHandlerContext["paseo"],
): Promise<string | undefined> {
  if (!workspaceId) return undefined;
  const workspace = await findDaemonWorkspace(paseo, workspaceId);
  const directory = workspace.workspaceDirectory || workspace.projectRootPath;
  const candidates = [...new Set([directory, workspace.projectRootPath].filter(Boolean))];
  const configPath = candidates.map((candidate) => join(candidate, ".mcp.json")).find(existsSync);
  if (!configPath) throw new Error("This workspace has no .mcp.json file.");
  if (!Object.hasOwn(jsonMcpRead(configPath), server)) {
    throw new Error(`No project connector named '${server}' exists in this workspace.`);
  }
  return dirname(configPath);
}

/**
 * The browser no longer has to be on this machine — a callback pasted back into
 * the panel is replayed to the CLI's own localhost listener from here. So the
 * only thing that still decides whether the panel can drive a sign-in is
 * whether there is a CLI on this host to spawn. The key keeps its old name for
 * compatibility; `hostname` is what the panel should actually show a user.
 */
function daemonHasCli(): boolean {
  return cliPath("claude") !== "" || cliPath("codex") !== "";
}

function finish(key: string, state: LoginSession["state"], message: string): void {
  const live = logins.get(key);
  if (!live) return;
  clearTimeout(live.timer);
  live.session = { ...live.session, state, message };
}

function callbackFrom(url: string): string {
  try {
    return new URL(url).searchParams.get("redirect_uri") ?? "";
  } catch {
    return "";
  }
}

/**
 * The port and path the CLI is listening on for its own OAuth callback, read
 * out of the `redirect_uri` it asked the provider to send the browser to. Only
 * loopback targets count: this is the single address the daemon will dial on a
 * paste, so narrowing it here is what stops the field being an SSRF hole.
 */
function callbackTarget(url: string): { port: number; path: string } | null {
  const redirect = callbackFrom(url);
  if (!redirect) return null;
  try {
    const target = new URL(redirect);
    if (target.protocol !== "http:" && target.protocol !== "https:") return null;
    if (!CALLBACK_HOSTS.has(target.hostname)) return null;
    const port = Number(target.port || (target.protocol === "https:" ? 443 : 80));
    if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
    return { port, path: target.pathname || "/" };
  } catch {
    return null;
  }
}

/** Replay a returned callback to the CLI's listener, exactly as a browser would. */
function deliverCallback(port: number, path: string, query: string): Promise<{ ok: boolean; message: string }> {
  return new Promise((done) => {
    const call = httpRequest(
      { host: "127.0.0.1", port, path: `${path}${query}`, method: "GET", agent: false, timeout: 10_000, headers: { accept: "*/*" } },
      (response) => {
        const status = response.statusCode ?? 0;
        response.resume();
        done(
          status >= 200 && status < 400
            ? { ok: true, message: `the listener answered ${status}` }
            : { ok: false, message: `the listener answered ${status}` },
        );
      },
    );
    call.on("timeout", () => call.destroy(new Error("no answer within 10s")));
    call.on("error", (error) => done({ ok: false, message: redactSecrets(error.message) }));
    call.end();
  });
}

function toolPath(name: string): string {
  for (const directory of searchPath()) {
    const candidate = join(directory, name);
    if (existsSync(candidate)) return candidate;
  }
  return existsSync(`/usr/bin/${name}`) ? `/usr/bin/${name}` : "";
}

function shellQuote(parts: string[]): string {
  return parts.map((part) => `'${part.replace(/'/g, `'\\''`)}'`).join(" ");
}

/**
 * `claude mcp login` refuses to run at all when stdin is not a terminal, so it
 * is handed a real pty by `script`. The two platforms spell that differently.
 */
function ptyCommand(binary: string, args: string[]): { command: string; args: string[] } | null {
  const wrapper = toolPath("script");
  if (!wrapper) return null;
  if (process.platform === "darwin") return { command: wrapper, args: ["-q", "/dev/null", binary, ...args] };
  if (process.platform === "linux") return { command: wrapper, args: ["-qfec", shellQuote([binary, ...args]), "/dev/null"] };
  return null;
}

/** A login runs in its own process group, so the whole tree dies with it. */
function killLogin(child: ChildProcess, signal: NodeJS.Signals = "SIGTERM"): void {
  const pid = child.pid;
  try {
    if (pid && process.platform !== "win32") process.kill(-pid, signal);
    else child.kill(signal);
  } catch {
    try {
      child.kill(signal);
    } catch {
      // already gone
    }
  }
}

/**
 * The command that opens a URL in a browser on the daemon machine, or null
 * when it has none: a Linux host with no desktop session (a container, a
 * server) or no `xdg-open` on PATH. The panel's Open sign-in button opens the
 * URL on the user's own device instead.
 */
export function browserOpener(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  exists: (path: string) => boolean = existsSync,
): string | null {
  if (platform === "darwin") return "/usr/bin/open";
  if (platform === "win32") return "cmd";
  if (!env.DISPLAY && !env.WAYLAND_DISPLAY) return null;
  const dirs = (env.PATH ?? "").split(delimiter).filter(Boolean);
  const found = dirs.map((dir) => join(dir, "xdg-open")).find((path) => exists(path));
  return found ?? null;
}

/** Open on the daemon machine when it has a browser; the URL stays in the panel either way. */
export function openDefaultBrowser(url: string, command: string | null = browserOpener()): boolean {
  if (!command) return false;
  try {
    const args = command === "cmd" ? ["/c", "start", "", url] : [url];
    const opener = spawn(command, args, { detached: true, stdio: "ignore", windowsHide: true });
    // spawn reports a missing or failing program as an 'error' event, not a
    // throw; with no listener that event ends the whole plugin process.
    // The URL is not logged: it carries the sign-in state.
    opener.on("error", (error: NodeJS.ErrnoException) => {
      console.warn(`[paseo-mcp] could not open a browser on this host (${error.code ?? error.message}); use Open sign-in in the panel`);
    });
    opener.unref();
    return true;
  } catch {
    return false;
  }
}

export async function handleMcpLogin(
  {
    provider,
    accountDir,
    account,
    server,
    workspaceId,
  }: {
    provider: "claude" | "codex";
    accountDir: string;
    account: string;
    server: string;
    workspaceId?: string;
  },
  { paseo }: PluginHandlerContext,
) {
  const binary = cliPath(provider);
  if (!binary) return { ok: false, session: null, message: `no '${provider}' on PATH — install it or run the login in a terminal` };
  const accountConfig = accountEnvironment(provider, accountDir);
  if (accountConfig.effectiveDir && !existsSync(accountConfig.effectiveDir)) {
    return { ok: false, session: null, message: `${accountConfig.effectiveDir} does not exist` };
  }
  let cwd: string | undefined;
  try {
    cwd = await workspaceLoginDirectory(workspaceId, server, paseo);
  } catch (error) {
    return { ok: false, session: null, message: redactSecrets(error instanceof Error ? error.message : String(error)) };
  }

  const key = `${provider}|${accountConfig.keyDir}|${workspaceId ?? "user"}|${server}`;
  const existing = logins.get(key);
  if (existing && (existing.session.state === "starting" || existing.session.state === "waiting")) {
    return { ok: true, session: existing.session, message: "a sign-in for that connector is already running" };
  }
  const previous = logins.get(key);
  if (previous) killLogin(previous.child);

  const needsPty = provider === "claude";
  const args = ["mcp", "login", server, ...(needsPty ? ["--no-browser"] : [])];
  const pty = needsPty ? ptyCommand(binary, args) : null;
  const ptyMissing = needsPty && pty === null;
  const child = spawn(pty?.command ?? binary, pty?.args ?? args, {
    // stdin stays an open pipe nothing is ever written to: closing it would send
    // the CLI an EOF at its own paste prompt and make it give up early.
    stdio: [needsPty ? "pipe" : "ignore", "pipe", "pipe"],
    env: { ...accountConfig.env, COLUMNS: "1000", LINES: "50", TERM: accountConfig.env.TERM ?? "xterm-256color" },
    cwd,
    detached: process.platform !== "win32",
  });

  const session: LoginSession = {
    key,
    server,
    // The page matches a sign-in to its row by this email. The primary Claude with no Anthropic account
    // signed in has none (0.20.1), so it keeps "" rather than the folder name; an extra account's
    // folder name is still the fallback.
    account: account || (accountDir ? basename(accountConfig.effectiveDir || HOME) : ""),
    provider,
    workspaceId: workspaceId ?? "",
    state: "starting",
    url: "",
    callbackUrl: "",
    callbackPort: 0,
    browserOpened: false,
    expectsRedirect: false,
    message: ptyMissing
      ? `no 'script' on this host to give ${provider} a terminal — this sign-in will probably fail; run it in a terminal instead`
      : `running '${provider} mcp login ${server}' on ${hostname()}`,
    startedAt: Math.floor(Date.now() / 1000),
  };
  const timer = setTimeout(() => {
    const live = logins.get(key);
    if (!live || live.session.state === "done" || live.session.state === "failed") return;
    killLogin(live.child);
    finish(
      key,
      "failed",
      live.session.url
        ? `authorisation timed out after ${LOGIN_TIMEOUT_MS / 1000}s — reconnect to request a fresh link`
        : `${provider} mcp login printed no link in ${LOGIN_TIMEOUT_MS / 1000}s — run it in a terminal to see why`,
    );
  }, LOGIN_TIMEOUT_MS);
  const live: Live = { session, child, timer };
  logins.set(key, live);

  let raw = "";
  let output = "";
  const onChunk = (chunk: Buffer) => {
    raw = `${raw}${chunk.toString()}`.slice(-16000);
    output = stripEscapes(raw);
    if (live.session.url) return;
    const found = extractLoginUrl(output);
    if (!found) return;
    const target = callbackTarget(found);
    const browserOpened = openDefaultBrowser(found);
    live.session = {
      ...live.session,
      state: "waiting",
      url: found,
      callbackUrl: callbackFrom(found),
      callbackPort: target?.port ?? 0,
      // Either CLI can be finished by replaying its callback, so the paste box
      // is offered whenever one advertised a loopback listener to replay into.
      expectsRedirect: target !== null,
      browserOpened,
      message: target
        ? `open the sign-in link — ${provider} is listening on ${hostname()} port ${target.port}`
        : browserOpened
          ? `opened the sign-in page in ${hostname()}'s default browser`
          : "open the sign-in link to continue",
    };
  };
  child.stdout?.on("data", onChunk);
  child.stderr?.on("data", onChunk);
  child.once("error", (error) => finish(key, "failed", cliFailure(`Sign-in for '${server}' didn't start`, `${provider} mcp login`, null)));
  child.once("exit", (code) => {
    if (code === 0) finish(key, "done", `${server} is authorised for ${session.account}`);
    else finish(key, "failed", cliFailure(`Sign-in for '${server}' didn't finish`, `${provider} mcp login`, code));
  });

  // Give the CLI a moment to print its link so the first response is useful;
  // the panel polls mcp-login-status for everything after that.
  await new Promise((done) => setTimeout(done, 2500));
  return { ok: true, session: logins.get(key)?.session ?? session, message: live.session.url ? "open the link to finish" : "starting…" };
}

/**
 * The browser that finished the grant may be on another machine entirely, where
 * the CLI's localhost listener is unreachable. So the panel takes the address
 * that browser landed on and this replays it here, against the one loopback
 * port this session is actually waiting on — never anywhere the paste asks for.
 */
export async function handleMcpLoginComplete({ key, redirectUrl }: { key: string; redirectUrl: string }) {
  const live = logins.get(key);
  if (!live || live.session.state !== "waiting") return { ok: false, message: "that login is not waiting for a callback" };
  const target = callbackTarget(live.session.url);
  if (!target) {
    return { ok: false, message: "this sign-in never advertised a localhost callback, so there is nothing to hand back" };
  }
  const trimmed = redirectUrl.trim();
  if (/\r|\n/.test(trimmed)) return { ok: false, message: "paste one callback URL, without extra lines" };
  let returned: URL;
  try {
    returned = new URL(trimmed);
  } catch {
    return { ok: false, message: "that is not a complete callback URL" };
  }
  if (returned.protocol !== "http:" && returned.protocol !== "https:") {
    return { ok: false, message: "the callback must be an http or https URL" };
  }
  if (!CALLBACK_HOSTS.has(returned.hostname)) {
    return { ok: false, message: `that address points at ${returned.hostname}; only the sign-in's own localhost callback can be handed back` };
  }
  const returnedPort = Number(returned.port || (returned.protocol === "https:" ? 443 : 80));
  if (returnedPort !== target.port || returned.pathname !== target.path) {
    return {
      ok: false,
      message: `that address is ${returned.hostname}:${returnedPort}${returned.pathname}, but this sign-in is waiting on 127.0.0.1:${target.port}${target.path}`,
    };
  }
  const delivered = await deliverCallback(target.port, target.path, returned.search);
  if (!delivered.ok) return { ok: false, message: `could not hand the callback to ${live.session.provider}: ${delivered.message}` };
  live.session = { ...live.session, message: "callback delivered — waiting for the CLI to confirm" };
  return { ok: true, message: "callback delivered; waiting for the provider to confirm" };
}

export async function handleMcpLoginStatus() {
  // A finished session is worth showing for a while — it is the only place the
  // panel can say "that worked" — but not forever.
  const cutoff = Math.floor(Date.now() / 1000) - 600;
  for (const [key, live] of logins) {
    const settled = live.session.state === "done" || live.session.state === "failed";
    if (settled && live.session.startedAt < cutoff) logins.delete(key);
  }
  return {
    sessions: [...logins.values()].map((live) => live.session).sort((a, b) => b.startedAt - a.startedAt),
    daemonIsLocal: daemonHasCli(),
    hostname: hostname(),
  };
}

export async function handleMcpLoginCancel({ key }: { key: string }) {
  const live = logins.get(key);
  if (!live) return { ok: false, message: "that login is no longer running" };
  clearTimeout(live.timer);
  killLogin(live.child);
  logins.delete(key);
  return { ok: true, message: `cancelled ${live.session.provider} mcp login ${live.session.server}` };
}

export async function handleMcpLogout({
  provider,
  accountDir,
  server,
  workspaceId,
}: {
  provider: "claude" | "codex";
  accountDir: string;
  server: string;
  workspaceId?: string;
}, { paseo }: PluginHandlerContext) {
  const binary = cliPath(provider);
  if (!binary) return { ok: false, message: `no '${provider}' on PATH` };
  const accountConfig = accountEnvironment(provider, accountDir);
  if (accountConfig.effectiveDir && !existsSync(accountConfig.effectiveDir)) {
    return { ok: false, message: `${accountConfig.effectiveDir} does not exist` };
  }
  let cwd: string | undefined;
  try {
    cwd = await workspaceLoginDirectory(workspaceId, server, paseo);
  } catch (error) {
    return { ok: false, message: redactSecrets(error instanceof Error ? error.message : String(error)) };
  }
  return await new Promise<{ ok: boolean; message: string }>((done) => {
    const child = spawn(binary, ["mcp", "logout", server], {
      stdio: ["ignore", "pipe", "pipe"],
      env: accountConfig.env,
      cwd,
    });
    let output = "";
    const onChunk = (chunk: Buffer) => {
      output = `${output}${chunk.toString().replace(ANSI, "")}`.slice(-4000);
    };
    child.stdout?.on("data", onChunk);
    child.stderr?.on("data", onChunk);
    const timer = setTimeout(() => child.kill("SIGTERM"), 20_000);
    child.once("error", (error) => {
      clearTimeout(timer);
      done({ ok: false, message: cliFailure(`Couldn't sign out of '${server}'`, `${provider} mcp logout`, null) });
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      // A fixed sentence only: the CLI's output can carry a token (0.20.0).
      done({
        ok: code === 0,
        message: code === 0 ? `cleared the stored grant for '${server}'` : cliFailure(`Couldn't sign out of '${server}'`, `${provider} mcp logout`, code),
      });
    });
  });
}

/** A login child outlives its RPC on purpose, so nothing else will reap it. */
function mcpLoginShutdown(): void {
  for (const live of logins.values()) {
    clearTimeout(live.timer);
    killLogin(live.child);
  }
  logins.clear();
}

onShutdown(mcpLoginShutdown);
