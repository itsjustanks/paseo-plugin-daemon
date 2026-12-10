/** Hosts destinations and backwards-compatible links. Connections separates agent access from workspace inventory. */

import { settingsRoutes, type SettingsRoute } from "./settings-routes";

export const TAB_LABELS: Record<TabId, string> = { overview: "Overview", host: "Host", usage: "Usage", processes: "Processes", workspaces: "Storage", connections: "Machines", connectors: "Connectors", "env-catalog": "Secrets", skills: "Skills", memories: "Memories", instructions: "Agent instructions", help: "Help", enhancements: "Enhancements", recommended: "Recommended plugins", zerosub: "Provider routing", settings: "Settings" };
export const TAB_IDS = ["overview", "host", "processes", "usage", "workspaces", "connections", "connectors", "env-catalog", "zerosub", "skills", "memories", "instructions", "help", "enhancements", "recommended", "settings"] as const;
export type TabId = (typeof TAB_IDS)[number];

/** The fold-outs that an old tab id or a button can open: on Dev servers, and (0.12.1) Project Sync on Overview. */
export const FOLD_IDS = ["setup", "tree", "private", "ssh", "links", "sync", "caches", "cleanup", "recovery", "disk-browser", "add-machine", "sandboxes", ...settingsRoutes] as const;
export type Fold = (typeof FOLD_IDS)[number];
/** The tab each fold-out lives on. */
export const FOLD_TAB: Record<Fold, TabId> = { ...Object.fromEntries(settingsRoutes.map(route => [route, "settings"])) as Record<SettingsRoute, "settings">, setup: "overview", tree: "workspaces", private: "connections", ssh: "connections", links: "workspaces", sync: "overview", caches: "workspaces", cleanup: "workspaces", recovery: "connections", "disk-browser": "host", "add-machine": "connections", sandboxes: "connections" };

export type TabTarget = { tab: TabId; fold: Fold | null };

/** Old ids from 0.8 to 0.10, and a few plain aliases, to where they live now. */
const LEGACY: Record<string, TabTarget> = {
  machines: { tab: "connections", fold: null },
  "cross-daemon": { tab: "connections", fold: null },
  health: { tab: "processes", fold: null },
  "daemon-health": { tab: "processes", fold: null },
  connect: { tab: "connections", fold: "private" },
  pair: { tab: "connections", fold: "private" },
  private: { tab: "connections", fold: "private" },
  ssh: { tab: "connections", fold: "ssh" },
  browser: { tab: "workspaces", fold: null },
  links: { tab: "workspaces", fold: "links" },
  sync: { tab: "overview", fold: "sync" },
  "project-sync": { tab: "overview", fold: "sync" },
  transfers: { tab: "overview", fold: "sync" },
  "dev-servers": { tab: "workspaces", fold: null },
  // 0.14.0: Dev servers became Workspaces (dev servers, disk use and cleanup per workspace).
  servers: { tab: "workspaces", fold: null },
  disk: { tab: "workspaces", fold: null },
  storage: { tab: "workspaces", fold: null },
  cleanup: { tab: "workspaces", fold: "cleanup" },
  recovery: { tab: "connections", fold: "recovery" },
  burn: { tab: "usage", fold: null },
  guide: { tab: "help", fold: null },
};

const isTab = (value: string): value is TabId => (TAB_IDS as readonly string[]).includes(value);
const isFold = (value: string): value is Fold => (FOLD_IDS as readonly string[]).includes(value);

/**
 * Where a screen param (`tab`, and optionally `open`) lands. Unknown or
 * missing ids open Overview; `open` only applies on the tab its fold-out is on.
 */
export function resolveTab(tab?: string | null, open?: string | null): TabTarget {
  const wanted = String(tab ?? "").trim().toLowerCase();
  const target: TabTarget = isTab(wanted) ? { tab: wanted, fold: null } : LEGACY[wanted] ?? { tab: "overview", fold: null };
  const fold = String(open ?? "").trim().toLowerCase();
  // Old Workspaces links to moved connection sections still reach their content.
  if (target.tab === "workspaces" && isFold(fold) && FOLD_TAB[fold] === "connections") return { tab: "connections", fold };
  if (isFold(fold) && FOLD_TAB[fold] === target.tab) return { tab: target.tab, fold };
  return target;
}
