import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
// ---- universal MCP management -------------------------------------------------

export const DestinationSchema = z.object({
  id: z.string(), // stable: the config file path
  label: z.string(), // "Claude · you@work.com (primary)"
  provider: z.string(), // claude | codex | kimi | grok | <custom paseo id>
  // The Paseo provider id whose agents read this config ("claude", "codex", a
  // custom id that extends one of them), or "" for a slot no provider is wired
  // to. Absent on rows from older hosts.
  providerId: z.string().default(""),
  account: z.string(), // email, or "" when the CLI has no per-account identity here
  configPath: z.string(),
  format: z.enum(["json-mcp", "toml-mcp"]),
});
export type Destination = z.infer<typeof DestinationSchema>;

export const McpServerRowSchema = z.object({
  name: z.string(),
  transport: z.enum(["stdio", "http", "unknown"]),
  detail: z.string(),
  authStyle: z.enum(["inline-credentials", "oauth-or-none"]),
  inlineCredentialsIn: z.array(z.string()),
  presentIn: z.array(z.string()), // destination ids
  // 0.19.2: a tool the Codex app ships (shared/builtin.ts). Absent from older hosts.
  builtIn: z.boolean().optional(),
  // 0.20.0, read only: Claude Code's "just for you" copies, `projects[<project>].mcpServers` in a .claude.json. Absent from older hosts.
  localIn: z.array(z.object({ destId: z.string(), project: z.string() })).optional(),
});
export type McpServerRow = z.infer<typeof McpServerRowSchema>;

/** Name-only user-scope inventory for the app's connected-host comparison. */
export const hostConnectorNames = defineRpc({
  name: "tools.connector-names",
  input: z.object({}),
  output: z.object({ names: z.array(z.string()) }),
});

export const mcpMatrix = defineRpc({
  name: "paseo-mcp.matrix",
  input: z.object({}),
  output: z.object({
    destinations: z.array(DestinationSchema),
    servers: z.array(McpServerRowSchema),
  }),
});

export const mcpAdd = defineRpc({
  name: "paseo-mcp.add",
  input: z.object({
    name: z.string().min(1),
    kind: z.enum(["stdio", "http"]),
    command: z.string().optional(), // stdio: full command line (first token = binary)
    url: z.string().optional(), // http
    kvLines: z.string().optional(), // env (stdio) or headers (http), one KEY=VALUE per line
    targets: z.array(z.string()).min(1), // destination ids
  }),
  output: z.object({ ok: z.boolean(), message: z.string() }),
});

export const mcpApply = defineRpc({
  name: "paseo-mcp.apply",
  input: z.object({
    name: z.string(),
    targets: z.array(z.string()).min(1),
    sourceDestId: z.string().optional(), // copy THIS destination's version; default = best available
  }),
  output: z.object({ ok: z.boolean(), message: z.string() }),
});

/**
 * Remove one server. `targets` are editor destination ids; `projectFiles` are
 * absolute paths of project `.mcp.json` files (scope "everywhere"), each of
 * which must be a registered project's file, is backed up first, and is left as
 * `{"mcpServers":{}}` rather than deleted. At least one of the two is needed.
 * `removed`/`skipped` carry the per-target outcome so a partial failure shows.
 */
export const mcpRemove = defineRpc({
  name: "paseo-mcp.remove",
  input: z.object({ name: z.string(), targets: z.array(z.string()).default([]), projectFiles: z.array(z.string()).default([]) }),
  output: z.object({
    ok: z.boolean(),
    message: z.string(),
    removed: z.array(z.string()).default([]),
    skipped: z.array(z.string()).default([]),
  }),
});

export const McpAuthAccountSchema = z.object({
  provider: z.enum(["claude", "codex"]),
  email: z.string(),
  dir: z.string(),
  isPrimary: z.boolean(),
  definedServers: z.number(),
  needsAuth: z.array(z.string()),
  authStatus: z.record(z.string(), z.enum(["connected", "not-connected", "unsupported", "unknown"])),
  // Codex accounts (0.8.0): when Codex itself last answered for this account
  // (null: never yet), whether a background check is running now, and why the
  // latest check failed when the states shown are older than it. Absent on
  // Claude accounts and on reports from older hosts.
  statusAsOf: z.string().nullable().optional(),
  checking: z.boolean().optional(),
  statusNote: z.string().optional(),
  // 0.20.1: the CLAUDE_CONFIG_DIR this daemon's own Claude runs with, on the
  // primary Claude account, so "Sign in from a terminal" names it. Absent when unset.
  configDirEnv: z.string().optional(),
});
export type McpAuthAccount = z.infer<typeof McpAuthAccountSchema>;

/**
 * Accounts and their MCP sign-in state. Answers from files and memory at once;
 * `refresh` also asks Codex again in the background, and `checking` says a
 * check is still running (read again shortly for its answer).
 */
export const mcpAuth = defineRpc({
  name: "paseo-mcp.auth",
  input: z.object({ refresh: z.boolean().optional() }),
  output: z.object({
    checking: z.boolean().optional(),
    accounts: z.array(McpAuthAccountSchema),
    // `path` is the `.mcp.json` file itself, so a removal can name it. Absent
    // on reports from older hosts.
    projectServers: z.array(z.object({ project: z.string(), name: z.string(), path: z.string().optional() })),
  }),
});

export const ProjectMcpServerSchema = z.object({
  name: z.string(),
  transport: z.enum(["stdio", "http", "unknown"]),
  detail: z.string(),
  authStyle: z.enum(["inline-credentials", "oauth-or-none"]),
});
export type ProjectMcpServer = z.infer<typeof ProjectMcpServerSchema>;

const TransportSchema = z.enum(["stdio", "http", "unknown"]);

const ProfileServerSchema = z.object({ name: z.string(), transport: TransportSchema });

/** One editor config and what an agent reading it loads in this workspace. See shared/budget.ts. */
export const ProfileScopeSchema = z.object({
  id: z.string(),
  label: z.string(),
  provider: z.string(),
  providerId: z.string(),
  configPath: z.string(),
  servers: z.array(ProfileServerSchema), // user level: every workspace
  local: z.array(ProfileServerSchema), // Claude's per-directory entries for this workspace
});

export const WorkspaceProfileSchema = z.object({
  project: z.array(ProfileServerSchema),
  projectConfigPath: z.string(),
  scopes: z.array(ProfileScopeSchema),
});

// ------------------------------------------------------------- paseo tools

/**
 * Paseo's built-in tools for one load: how many a new agent of each provider
 * gets (0 or absent: none), and when none do daemon-wide, why. Rides on the
 * workspace and agent RPCs as an optional field (0.10.0). See shared/paseo-tools.ts.
 */
export const PaseoToolsLoadSchema = z.object({
  tools: z.record(z.string(), z.number()),
  blocker: z.enum(["", "mcp-off", "inject-off"]),
  asOf: z.string(),
  /** 0.11.0: "live" when the list came from the daemon's own `tools/list`; absent or "catalogue" otherwise. */
  source: z.enum(["catalogue", "live"]).optional(),
});
export type PaseoToolsLoad = z.infer<typeof PaseoToolsLoadSchema>;

/**
 * Whether a provider's CLI defers MCP tool definitions (0.11.0). `reason`
 * names the deciding fact; `cli` is the base CLI it was judged for. See
 * shared/tool-search.ts.
 */
export const ToolSearchVerdictSchema = z.object({
  state: z.enum(["on", "off", "unknown"]),
  reason: z.string(),
  cli: z.string(),
  /** 0.11.2: true when Claude Code's managed settings decided it. */
  managed: z.boolean().optional(),
});

// ------------------------------------------------------------ agent servers

export const LoadScopeSchema = z.enum(["project", "local", "user"]);

export const EnabledStateSchema = z.enum(["enabled", "disabled", "undecided"]);

export const LeverSchema = z.enum(["disabledMcpServers", "mcpjsonServers", "injection", "none"]);

/**
 * One server an agent of a given provider loads in a workspace, with the one
 * per-workspace switch its editor actually has for it. `enabled.writable` is
 * false when the config has no such switch; `reason` then says why, so the
 * panel can explain instead of offering a toggle that would do nothing. See
 * shared/enabled.ts for the levers.
 */
export const AgentServerSchema = z.object({
  name: z.string(),
  transport: TransportSchema,
  detail: z.string(),
  scope: LoadScopeSchema,
  configPath: z.string(),
  inlineCredentials: z.boolean(),
  listingKey: z.string().optional(),
  enabled: z.object({ state: EnabledStateSchema, writable: z.boolean(), lever: LeverSchema, reason: z.string() }),
  /** 0.20.0: other levels with a connector of the same name, which this copy hides here. Absent from older hosts. */
  shadows: z.array(LoadScopeSchema).optional(),
});
export type AgentServer = z.infer<typeof AgentServerSchema>;

/**
 * What one agent (provider) loads in one workspace, with the on/off state per
 * server read fresh from the editor's config on every call, so a toggle made
 * from `/mcp` in a terminal shows here on the next read.
 */
/**
 * 0.11.2: a server the agent was started with that no editor config or Paseo
 * tools explain, from the daemon's record of the agent (shared/agent-record.ts):
 * added by another plugin's hook, or by whoever created the agent. `tools` is
 * the HTTP probe's count when known; `note` says why there is none.
 */
export const PluginServerSchema = z.object({
  name: z.string(),
  transport: TransportSchema,
  tools: z.number().optional(),
  note: z.string(),
  /** 0.14.0: estimated tokens of its tool definitions, when the probe listed them (shared/meter.ts). */
  definitionTokens: z.number().optional(),
});
export type PluginServer = z.infer<typeof PluginServerSchema>;

export const mcpAgentServers = defineRpc({
  name: "paseo-mcp.agent-servers",
  // 0.11.2: `agentId` (the agent panel's) adds `pluginServers`.
  input: z.object({ workspaceId: z.string().min(1), providerId: z.string(), agentId: z.string().optional() }),
  output: z.object({
    /** The directory Claude Code keys the project entry by: the workspace's own directory. */
    directory: z.string(),
    scope: z.object({ id: z.string(), label: z.string(), provider: z.string(), providerId: z.string(), configPath: z.string() }).nullable(),
    projectIncluded: z.boolean(),
    projectNote: z.string(),
    servers: z.array(AgentServerSchema),
    /** The account whose grants the sign-in rows read, when the scope has one. */
    account: McpAuthAccountSchema.nullable(),
    /** Paseo's built-in tools for this provider (0.10.0; absent from older hosts or when the daemon config could not be read). */
    paseoTools: z.object({ tools: z.number(), blocker: z.enum(["", "mcp-off", "inject-off"]), asOf: z.string(), source: z.enum(["catalogue", "live"]).optional() }).optional(),
    /** 0.11.0: whether this provider's CLI defers tool definitions; absent from older hosts. */
    toolSearch: ToolSearchVerdictSchema.optional(),
    /** 0.11.2: with an `agentId` whose record the host could read, the servers other plugins added to it. */
    pluginServers: z.array(PluginServerSchema).optional(),
    /** 0.20.0: the host's home folder, so files show as "~/.claude.json" in expanded detail. */
    home: z.string().optional(),
  }),
});

/** Flip the editor's per-workspace switch for one server an agent loads; refuses where the config has none. */
export const mcpSetEnabled = defineRpc({
  name: "paseo-mcp.set-enabled",
  input: z.object({ workspaceId: z.string().min(1), providerId: z.string(), name: z.string().min(1), enabled: z.boolean() }),
  output: z.object({ ok: z.boolean(), message: z.string(), state: EnabledStateSchema.optional() }),
});

/**
 * 0.14.0: one agent's context meter and, with `chat`, what its chat used. Never
 * waits: it answers from the host's per-agent cache and, when that is missing
 * or older than a minute, refreshes it in the background and says `checking`.
 * The composer chip asks without `chat` (the meter only); the agent panel asks
 * with it, which also reads the timeline (bounded, see shared/chat.ts) and the
 * agent's last context usage. Server and tool names only, never arguments,
 * output or error text.
 */
export const ServerCostSchema = z.object({ name: z.string(), tokens: z.number(), basis: z.enum(["measured", "counted", "catalogue", "default"]) });

export const AgentMeterSchema = z.object({
  servers: z.number(),
  tokens: z.number(),
  deferred: z.boolean(),
  costs: z.array(ServerCostSchema),
  defaults: z.number(),
});
export type AgentMeter = z.infer<typeof AgentMeterSchema>;

export const AgentChatReadSchema = z.object({
  /** Timeline items read, newest first, up to 2000. */
  scanned: z.number(),
  /** More items exist than were read. */
  truncated: z.boolean(),
  /** Review fix: every page was read, back to the chat's first item. Only a complete read may offer "turn off the unused ones". */
  complete: z.boolean(),
  calls: z.array(z.object({ server: z.string(), calls: z.number(), known: z.boolean() })),
  /** Servers the agent loads (editor, added, Paseo's), to split used from unused. */
  loaded: z.array(z.string()),
  asOf: z.string(),
});
export type AgentChatRead = z.infer<typeof AgentChatReadSchema>;

export const mcpAgentChat = defineRpc({
  name: "paseo-mcp.agent-chat",
  input: z.object({ workspaceId: z.string().min(1), providerId: z.string(), agentId: z.string().min(1), chat: z.boolean().optional() }),
  output: z.object({
    checking: z.boolean(),
    meter: AgentMeterSchema.nullable(),
    usage: z.object({ usedTokens: z.number(), maxTokens: z.number() }).nullable(),
    chat: AgentChatReadSchema.nullable(),
    /** The last chat read failed: `chat` is an earlier read (or null), and `failedAt` says when the read failed. */
    stale: z.boolean(),
    failedAt: z.string().optional(),
  }),
});

export const TurnOffPlanSchema = z.object({ off: z.array(z.string()), kept: z.array(z.object({ name: z.string(), reason: z.string() })) });

/**
 * Review fix: "Turn off the unused ones", decided on the host. It reads the
 * whole chat again (no cache), rebuilds the plan, and flips the servers through
 * the `set-enabled` path only when that plan is exactly `expected`, the list the
 * user reviewed. A changed plan, a chat too long to read in full, or a failed
 * read switches nothing off; `plan` is the new one when there is one.
 */
export const mcpTurnOffUnused = defineRpc({
  name: "paseo-mcp.turn-off-unused",
  input: z.object({ workspaceId: z.string().min(1), providerId: z.string(), agentId: z.string().min(1), expected: z.array(z.string()) }),
  output: z.object({
    ok: z.boolean(),
    message: z.string(),
    refused: z.enum(["changed", "too-long", "unreadable", "no-servers"]).optional(),
    done: z.array(z.string()),
    failed: z.array(z.string()),
    plan: TurnOffPlanSchema.optional(),
  }),
});

/** Running MCP server processes attributed to the workspace. See shared/processes.ts. */
export const ObservedServerSchema = z.object({ name: z.string(), processes: z.number(), rssKb: z.number() });

export const ProcessObservationSchema = z.discriminatedUnion("available", [
  z.object({
    available: z.literal(true),
    checkedAt: z.string(),
    observed: z.object({
      agents: z.number(),
      servers: z.array(ObservedServerSchema),
      processes: z.number(),
      rssKb: z.number(),
      unmatchable: z.array(z.string()),
    }),
  }),
  z.object({ available: z.literal(false), reason: z.string() }),
]);
export type ProcessObservation = z.infer<typeof ProcessObservationSchema>;

/** Read-only project MCP inventory resolved from a live Paseo workspace id. */
export const mcpWorkspace = defineRpc({
  name: "paseo-mcp.workspace",
  input: z.object({ workspaceId: z.string().min(1) }),
  output: z.object({
    workspace: z.object({
      id: z.string(),
      name: z.string(),
      directory: z.string(),
      projectRootPath: z.string(),
    }),
    configPath: z.string(),
    servers: z.array(ProjectMcpServerSchema),
    accounts: z.array(McpAuthAccountSchema),
    // What an agent started here loads, per editor config, and the injection
    // settings the load was computed against. Optional so a 0.5 client can
    // read a 0.4 host.
    profile: WorkspaceProfileSchema.optional(),
    injection: z
      .object({
        injectWorkspaceServers: z.boolean(),
        providers: z.array(z.string()),
        skipInlineCredentialServers: z.boolean(),
      })
      .optional(),
    processes: ProcessObservationSchema.optional(),
    // 0.10.0: Paseo's built-in tools per provider, counted into the load.
    paseoTools: PaseoToolsLoadSchema.optional(),
    // 0.11.0: per provider id, whether its CLI defers tool definitions.
    toolSearch: z.record(z.string(), ToolSearchVerdictSchema).optional(),
  }),
});

export const mcpSync = defineRpc({
  name: "paseo-mcp.sync",
  input: z.object({}),
  output: z.object({ ok: z.boolean(), log: z.string() }),
});

// Per-destination editable view of one server. Secrets are MASKED (•••last4)
// unless reveal=true — it is the user's own machine and their own secrets.
// An edit that keeps a masked value keeps that destination's stored secret.
export const McpDefRowSchema = z.object({
  destId: z.string(),
  found: z.boolean(),
  kind: z.enum(["stdio", "http"]),
  command: z.string(),
  url: z.string(),
  kvLines: z.string(), // KEY=value per line (env for stdio, headers for http)
  /** 0.20.0: the connector's version in this file when read; sent back on Save. */
  version: z.string().optional(),
});
export type McpDefRow = z.infer<typeof McpDefRowSchema>;

export const mcpDefAll = defineRpc({
  name: "paseo-mcp.def-all",
  input: z.object({ name: z.string(), reveal: z.boolean() }),
  output: z.object({ rows: z.array(McpDefRowSchema) }),
});

export const mcpEditOne = defineRpc({
  name: "paseo-mcp.edit-one",
  input: z.object({
    name: z.string(),
    destId: z.string(),
    kind: z.enum(["stdio", "http"]),
    command: z.string().optional(),
    url: z.string().optional(),
    kvLines: z.string().optional(),
    /** 0.20.0: the version the values were revealed at, and which fields the user changed since. */
    version: z.string().optional(),
    changed: z.object({ kind: z.boolean().optional(), command: z.boolean().optional(), url: z.boolean().optional(), kvLines: z.boolean().optional() }).optional(),
  }),
  output: z.object({ ok: z.boolean(), message: z.string() }),
});

export const mcpRename = defineRpc({
  name: "paseo-mcp.rename",
  input: z.object({ name: z.string(), newName: z.string().min(1) }),
  output: z.object({ ok: z.boolean(), message: z.string() }),
});

/**
 * Where a checked definition was found. `user` means an editor's global config
 * (~/.claude.json, ~/.codex/config.toml, …); `project` means a `.mcp.json` in a
 * registered Paseo project. A server can be defined at both levels.
 */
export const McpHealthScopeSchema = z.object({
  level: z.enum(["user", "project"]),
  label: z.string(), // destination label, or project name
  configPath: z.string(),
  // 0.19.1, user level only: the Paseo provider id whose agents read this
  // config ("" for a slot no provider is wired to), so the composer chip can
  // tell which chats a failing connector belongs to. Absent from older reports.
  providerId: z.string().optional(),
  // 0.19.2, user level only: what this config switches off. `off`: everywhere
  // (Codex `enabled = false`). `offIn`: the folders whose sessions leave it out
  // (Claude's per-project `disabledMcpServers`). A chat started there doesn't
  // load it, so its chip doesn't count it. Absent from older reports.
  off: z.boolean().optional(),
  offIn: z.array(z.string()).optional(),
});
export type McpHealthScope = z.infer<typeof McpHealthScopeSchema>;

export const McpHealthStatusSchema = z.enum(["ok", "auth-required", "warn", "down", "binary-missing", "unknown"]);
export type McpHealthStatus = z.infer<typeof McpHealthStatusSchema>;

export const McpHealthSchema = z.object({
  name: z.string(),
  status: McpHealthStatusSchema,
  note: z.string(),
  // Every config that defines this server. Absent on results from older hosts.
  scopes: z.array(McpHealthScopeSchema).default([]),
  // 0.19.2: a tool the Codex app ships; never counted as a problem. Absent from older hosts.
  builtIn: z.boolean().optional(),
});
export type McpHealth = z.infer<typeof McpHealthSchema>;

/**
 * 0.11.3: a report saved by an earlier run of the plugin and loaded after a
 * restart, shown until the first pass of this run replaces it. `asOf` is when
 * that earlier pass finished. Absent on a report from this run.
 */
export const RestoredReportSchema = z.object({ reason: z.string(), asOf: z.string() });
export type RestoredReport = z.infer<typeof RestoredReportSchema>;

export const McpHealthReportSchema = z.object({
  results: z.array(McpHealthSchema),
  checkedAt: z.string(),
  stale: RestoredReportSchema.optional(),
});
export type McpHealthReport = z.infer<typeof McpHealthReportSchema>;

/** Probe every server now and refresh the cached report. */
export const mcpHealth = defineRpc({
  name: "paseo-mcp.health",
  input: z.object({}),
  output: McpHealthReportSchema,
});

/**
 * Last known health without probing. `report` is null until the first check
 * (manual or background) has completed on this host, or a saved one was loaded.
 * 0.11.3: this read never waits on a probe. With no report it starts one in the
 * background and says so with `checking`; read again to get the verdict. A
 * host older than 0.11.3 leaves `checking` out.
 */
export const mcpHealthCached = defineRpc({
  name: "paseo-mcp.health-cached",
  input: z.object({}),
  output: z.object({
    report: McpHealthReportSchema.nullable(),
    backgroundChecks: z.boolean(),
    intervalMinutes: z.number(),
    showComposerPill: z.boolean(),
    nextCheckAt: z.string().nullable(),
    checking: z.boolean().optional(),
    // 0.19.1: connectors an account still has to sign in to, with the Paseo
    // provider ids whose agents use that account (shared/attention.ts). Read
    // from the editors' own files, never by asking an editor. Absent from older hosts.
    signIn: z.array(z.object({ name: z.string(), providerIds: z.array(z.string()) })).optional(),
  }),
});

// --------------------------------------------------------------------- tools

/**
 * One tool a server exposes, as `tools/list` described it, reduced to what the
 * UI shows. `name` is the key a per-tool allow/deny/ask control will attach to
 * later; `arguments` and `required` come from `inputSchema` so that control can
 * show what the tool takes without re-reading the schema.
 */
export const McpToolSchema = z.object({
  appUri: z.string().optional(),
  name: z.string(),
  title: z.string(),
  description: z.string(),
  takesArguments: z.boolean(),
  arguments: z.array(z.string()),
  required: z.array(z.string()),
});
export type McpTool = z.infer<typeof McpToolSchema>;

/**
 * Why a server's tool list is or is not known. `listed` is the only state with
 * a real list; `auth-required` is the common resting state of an OAuth server
 * (an anonymous probe gets 401); `stdio` is a command server the plugin does
 * not run; `unavailable` is anything else, with the redacted reason in `note`.
 */
export const McpToolsKindSchema = z.enum(["listed", "auth-required", "stdio", "unavailable"]);
export type McpToolsKind = z.infer<typeof McpToolsKindSchema>;

export const McpServerToolsSchema = z.object({
  name: z.string(),
  transport: z.enum(["stdio", "http", "unknown"]),
  kind: McpToolsKindSchema,
  note: z.string(),
  tools: z.array(McpToolSchema),
  // From the initialize handshake, when the server sent one.
  serverInfo: z.object({ name: z.string(), version: z.string() }).nullable(),
  protocolVersion: z.string(),
  // 0.8.0: the latest ask failed (timeout, refused, an error page) but the
  // server listed its tools before; this is that earlier list, from `asOf`,
  // with the reason the new ask failed. Absent when the list is current.
  // 0.11.3: `restored` when the list was saved by an earlier run of the plugin
  // and has not been asked again since the restart.
  stale: z.object({ reason: z.string(), asOf: z.string(), restored: z.boolean().optional() }).optional(),
  // 0.14.0: estimated tokens of the listed tools' definitions (name,
  // description and input schema as JSON, ÷ 4), measured before the list is
  // shortened for display. Absent when not listed, and from older hosts.
  definitionTokens: z.number().optional(),
});
export type McpServerTools = z.infer<typeof McpServerToolsSchema>;

export const McpToolInventoryEntrySchema = McpServerToolsSchema.extend({
  id: z.string(),
  listingKey: z.string(),
  scope: z.enum(["user", "project", "local"]),
  source: z.string(),
});
export type McpToolInventoryEntry = z.infer<typeof McpToolInventoryEntrySchema>;

export const McpToolsReportSchema = z.object({
  servers: z.array(McpServerToolsSchema),
  inventory: z.array(McpToolInventoryEntrySchema).optional(),
  checkedAt: z.string(),
  stale: RestoredReportSchema.optional(),
});
export type McpToolsReport = z.infer<typeof McpToolsReportSchema>;

/** Ask every HTTP server for its tools now and refresh the cached report. */
export const mcpTools = defineRpc({
  name: "paseo-mcp.tools",
  input: z.object({}),
  output: McpToolsReportSchema,
});

/**
 * Last known tool lists without asking anyone. `report` is null until the first
 * listing has completed, or a saved one was loaded. 0.11.3: with no report the
 * host starts a listing in the background and says so with `checking`, as the
 * health read does; a host older than 0.11.3 leaves `checking` out.
 */
export const mcpToolsCached = defineRpc({
  name: "paseo-mcp.tools-cached",
  input: z.object({}),
  output: z.object({
    report: McpToolsReportSchema.nullable(),
    inFlight: z.boolean(),
    checking: z.boolean().optional(),
  }),
});

/**
 * Statuses a user has to act on. `ok` and `unknown` are not problems, and
 * neither is `auth-required`: an OAuth server answers every anonymous probe
 * with 401 whether or not the editor holds a grant, so it is the resting state
 * of a working server, shown as informational rather than as an issue. Each
 * server card's sign-in rows, which read the editor's own grant list, are
 * where a missing sign-in is reported.
 */
export function healthNeedsAttention(status: McpHealthStatus): boolean {
  return status !== "ok" && status !== "unknown" && status !== "auth-required";
}

/** A health result the user has to act on: its status needs attention and it isn't a tool the Codex app ships (0.19.2). */
export function resultNeedsAttention(entry: { status: McpHealthStatus; builtIn?: boolean }): boolean {
  return !entry.builtIn && healthNeedsAttention(entry.status);
}

/** Sign-in state: the server is up but this probe carried no grant. */
export function healthIsSignIn(status: McpHealthStatus): boolean {
  return status === "auth-required";
}

/** True when one of the result's project scopes is the `.mcp.json` of `directory` or one of its parents. */
export function scopedToDirectory(scope: McpHealthScope, directory: string): boolean {
  if (scope.level !== "project" || !directory) return false;
  const root = scope.configPath.replace(/[\\/]\.mcp\.json$/, "");
  return directory === root || directory.startsWith(`${root}/`) || directory.startsWith(`${root}\\`);
}

// ---- paseo tools ------------------------------------------------------------

export const PaseoProviderStateSchema = z.object({
  id: z.string(),
  /** Has an entry in the daemon config; a built-in provider runs without one. */
  configured: z.boolean(),
  enabled: z.boolean(),
  disabledTools: z.array(z.string()),
  tools: z.number(),
});

export const PaseoToolStateSchema = z.object({
  name: z.string(),
  title: z.string(),
  description: z.string(),
  group: z.enum(["agents", "terminals", "schedules", "workspaces", "browser"]),
  onFor: z.array(z.string()),
});

export const PaseoToolsStateSchema = z.object({
  injected: z.boolean(),
  mcpEnabled: z.boolean(),
  injectIntoAgents: z.boolean(),
  blocker: z.enum(["", "mcp-off", "inject-off"]),
  browserTools: z.boolean(),
  providers: z.array(PaseoProviderStateSchema),
  tools: z.array(PaseoToolStateSchema),
  /** Tools a provider not listed here gets (no `paseoTools` entry): the count for any other provider id. */
  defaultTools: z.number(),
  /** The Paseo release the tool catalogue matches. */
  asOf: z.string(),
  checkedAt: z.string(),
  /** 0.11.0: where the tool list came from: the daemon's own `tools/list` ("live") or the catalogue. */
  source: z.enum(["catalogue", "live"]).optional(),
  /** 0.11.0: the Paseo version this host runs, when the plugin can tell. */
  hostVersion: z.string().optional(),
  /** 0.11.0: why the list is not live, in a sentence ("" when it is). */
  liveNote: z.string().optional(),
});
export type PaseoToolsStateReport = z.infer<typeof PaseoToolsStateSchema>;

/**
 * Paseo's built-in MCP tools on this host: whether the daemon adds them to
 * agents, per provider, and per tool. Read from the daemon config (cached a
 * few seconds; `refresh` reads it again).
 */
export const mcpPaseoTools = defineRpc({
  name: "paseo-mcp.paseo-tools",
  input: z.object({ refresh: z.boolean().optional() }),
  output: PaseoToolsStateSchema,
});

/**
 * Change them, through the daemon's config API only. Each field is optional;
 * only what differs is written, `disabledTools` is merged with the current
 * list, and `state` is the config read back afterwards.
 */
export const mcpSetPaseoTools = defineRpc({
  name: "paseo-mcp.set-paseo-tools",
  input: z.object({
    injectIntoAgents: z.boolean().optional(),
    browserTools: z.boolean().optional(),
    providers: z
      .array(z.object({ id: z.string().min(1), enabled: z.boolean().optional(), tools: z.record(z.string(), z.boolean()).optional() }))
      .optional(),
  }),
  output: z.object({ ok: z.boolean(), message: z.string(), state: PaseoToolsStateSchema.optional() }),
});

// ---- sibling plugins -----------------------------------------------------------

/**
 * Other plugins on this daemon that the Overview points to, today AI Router.
 * Read from Paseo's own install records on the host (server/siblings.ts), two
 * cached `stat`s per call; the client asks once and keeps the answer.
 */
export const mcpSiblings = defineRpc({
  name: "paseo-mcp.siblings",
  input: z.object({}),
  output: z.object({
    aiRouter: z.object({ installed: z.boolean() }),
  }),
});
