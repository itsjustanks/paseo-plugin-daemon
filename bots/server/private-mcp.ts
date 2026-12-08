import { isDeepStrictEqual } from "node:util";
import { win32, posix } from "node:path";
import { mcpServer, type McpChange, type McpConfig, type McpEntry } from "../shared/private-mcp.ts";

function credentialArgument(arg: string) {
  const key = arg.trim().split(/[=:\s]/u, 1)[0].replace(/([a-z])([A-Z])/g, "$1-$2");
  return /^-[uHEe]$/u.test(key) || /(?:^|[-_])(?:authorization|auth|bearer|credentials?|password|passwd|secret|token|api[-_]?key|headers?|oauth|env|user(?:name)?)(?:$|[-_])/i.test(key);
}
const control = /[\u0000-\u001f\u007f]/;

function validate(input: unknown) {
  const parsed = mcpServer.safeParse(input);
  if (!parsed.success) throw new Error("MCP_INVALID");
  const server = parsed.data;
  if (control.test(server.name)) throw new Error("MCP_INVALID");
  const { connection } = server;
  if (connection.type === "http") {
    const url = URL.parse(connection.url);
    if (!url || control.test(connection.url) || !/^https?:\/\//i.test(connection.url) || connection.url.includes("\\") ||
        url.username || url.password || url.search || url.hash ||
        !(url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))) {
      throw new Error("MCP_INVALID_URL");
    }
  } else {
    const absolute = process.platform === "win32" ? /^[A-Za-z]:[\\/]/.test(connection.command) && win32.isAbsolute(connection.command)
      : posix.isAbsolute(connection.command);
    if (!absolute || control.test(connection.command)) throw new Error("MCP_INVALID_COMMAND");
    if (connection.args.some((arg) => {
      const url = URL.parse(arg);
      return control.test(arg) || credentialArgument(arg) || /(?:^|\s)[A-Z_][A-Z0-9_]*=/u.test(arg) ||
        Boolean(url && (url.username || url.password || [...url.searchParams.keys()].some((key) => credentialArgument(key))));
    })) throw new Error("MCP_INVALID_ARGS");
  }
  return server;
}

export function prepareMcpChange(config: McpConfig, change: McpChange, createId?: string) {
  const before = change.action === "create" ? undefined : config.servers.find(({ id }) => id === change.id);
  if (change.action !== "create") {
    if (!before) throw new Error("MCP_NOT_FOUND");
    if (before.version !== change.version) throw new Error("MCP_CONFLICT");
  }
  let after: McpEntry | undefined;
  if (change.action === "create") {
    if (!createId || config.servers.some(({ id }) => id === createId)) throw new Error("MCP_CONFLICT");
    after = { ...validate(change.server), id: createId, version: 1 };
  } else if (change.action === "edit") {
    const { id, version, ...values } = before!;
    const updated = validate({ ...values, ...change.patch });
    if (isDeepStrictEqual(values, updated)) throw new Error("REVIEW_NO_CHANGES");
    after = { ...updated, id, version: version + 1 };
  }
  const servers = before
    ? config.servers.flatMap((entry) => entry.id === before.id ? (after ? [after] : []) : [entry])
    : [...config.servers, after!];
  return { config: { revision: config.revision + 1, servers }, before, after };
}

export function mcpSummary({ id, name, enabled, version, connection }: McpEntry) {
  return { id, name, enabled, version, type: connection.type };
}

export function mcpLaunchServers(botId: string, config: McpConfig) {
  return Object.fromEntries(config.servers.filter(({ enabled }) => enabled)
    .map(({ id, connection }) => [`personal-assistants-${botId}-${id}`, connection]));
}

export function matchesMcpScheduleRun(
  run: { status: string; workspaceId?: string | null; agentId?: string | null } | undefined,
  agentId: string,
  workspaceId: string,
) {
  return run?.status === "running" && run.workspaceId === workspaceId && run.agentId === agentId;
}


export function sanitizeMcpDiagnostic(text: string, config: McpConfig) {
  if (text.includes("MCP_PROVIDER_UNSUPPORTED")) return "MCP_PROVIDER_UNSUPPORTED";
  if (config.servers.some(({ connection }) => {
    const values = connection.type === "http" ? [connection.url, URL.parse(connection.url)?.href]
      : [connection.command, ...connection.args];
    return values.some((value) => value && value.length >= 4 && text.includes(value));
  })) return "MCP_RUN_FAILED";
  return text;
}
