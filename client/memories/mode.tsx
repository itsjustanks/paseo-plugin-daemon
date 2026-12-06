import { projectTitle } from "../../shared/memories/source-groups";
import { useSettings } from "@getpaseo/plugin/client";
import React, { useEffect, useMemo } from "react";
import type { Account, Source } from "../../shared/memories/contracts";
import { plainSourceName } from "../../shared/memories/plain";
import { memoriesSettings } from "../../shared/memories/settings";
import { useInventory, useWorkspaceFolders } from "./data";
import { rememberTitleMode } from "./navigate";
import { PlainContext } from "./plain-context";
import { keepTechnicalTitles } from "./web";

/**
 * Plain or technical. "Show technical details" off (the default) shows plain
 * names and notes; on shows the file view as it was in 0.1. Every view asks
 * `usePlain()`; the surface and panels provide it from the host setting.
 */

export { usePlain } from "./plain-context";

export function ModeProvider({ children }: { children: React.ReactNode }) {
  const settings = useSettings(memoriesSettings);
  // Until the setting is read (or when it can't be), plain.
  const technical = settings.status === "ready" ? Boolean((settings.values as { technicalDetails?: boolean }).technicalDetails) : false;
  // The header title (Paseo 0.11+) names tabs the same way; only a value actually read counts.
  useEffect(() => {
    if (settings.status !== "ready") return;
    rememberTitleMode(technical);
    keepTechnicalTitles(technical);
  }, [settings.status, technical]);
  return <PlainContext.Provider value={!technical}>{children}</PlainContext.Provider>;
}

/** Project folder → the name a person knows it by: the Paseo workspace's, else the folder's. */
/** A project's name from its folder: the rule the Projects tab's headings use too (shared/source-groups.ts). */
export function projectNamer(workspaces: Array<{ name: string; path: string }>, home = "") {
  return (path: string) => projectTitle(path, workspaces, home) || path;
}

/** One name per source, the same in every view. */
export function useSourceNames(hostId: string) {
  const inventory = useInventory(hostId);
  const workspaces = useWorkspaceFolders(hostId);
  return useMemo(() => {
    const sources = inventory.data?.sources ?? [];
    const accounts: Account[] = inventory.data?.accounts ?? [];
    const namer = projectNamer(workspaces.data ?? [], inventory.data?.home ?? "");
    const name = (source: Source) => plainSourceName(source, accounts, namer);
    const byId = (id: string) => {
      const source = sources.find((entry) => entry.id === id);
      return source ? name(source) : "a note";
    };
    return { name, byId, namer };
  }, [inventory.data, workspaces.data]);
}
