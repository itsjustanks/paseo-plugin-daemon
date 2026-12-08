import { readFile, readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { parse } from "smol-toml";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { aiPlugins } from "../shared/project-browser";
import { discoverAccounts } from "./memories/accounts";
import { stripJsonComments, stripTrailingCommas } from "./connectors/mcpjson";
import { readDaemon } from "./memories/daemon";

type Plugin = { id: string; name: string; description: string; status: string };
type Account = { agent: string; id: string; dir: string; label: string };
type ClaudeEntry = { scope?: string; projectPath?: string; version?: string };

async function optionalFile(path: string) {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw error;
  }
}

function packageName(spec: string) {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(spec)) {
    try {
      const url = new URL(spec);
      return basename(url.pathname) || url.hostname;
    } catch {
      return "Extension";
    }
  }
  const plain = spec.split(/[?#]/)[0];
  const gitPath = plain.match(/^(?:git:)?[^/@:]+@[^/:]+:(.+)$/);
  return gitPath ? basename(gitPath[1]) : plain;
}
async function extensions(account: Account): Promise<Plugin[]> {
  const openCode = account.agent === "opencode";
  const provider = openCode ? "OpenCode" : "Pi";
  const items = new Map<string, Plugin>();
  function add(name: string, source: string) {
    const display = packageName(name);
    items.set(display, {
      id: JSON.stringify([account.id, display]),
      name: display,
      description: account.label + " · " + source,
      status: provider + " · Configured",
    });
  }
  for (const config of openCode ? ["opencode.json", "opencode.jsonc"] : ["settings.json"]) {
    const text = await optionalFile(join(account.dir, config));
    if (!text) continue;
    const obj = JSON.parse(stripTrailingCommas(stripJsonComments(text).text).text);
    const specs = openCode ? obj.plugin ?? [] : obj.packages ?? [];
    for (const spec of specs) {
      const name = typeof spec === "string" ? spec : Array.isArray(spec) ? spec[0] : spec?.source;
      if (typeof name === "string") add(name, config);
    }
  }
  for (const folder of openCode ? ["plugins", "plugin"] : ["extensions"]) {
    const entries = await readdir(join(account.dir, folder), { withFileTypes: true }).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return [];
        throw error;
      }
    );
    for (const entry of entries) if (entry.isFile() && /\.[cm]?[jt]s$/.test(entry.name)) add(entry.name, folder);
  }
  return [...items.values()];
}

export async function accountPlugins(account: Account): Promise<Plugin[]> {
  if (account.agent === "opencode" || account.agent === "pi") return extensions(account);
  if (account.agent === "codex") {
    const config = parse(await optionalFile(join(account.dir, "config.toml")));
    const entries = config.plugins;
    if (!entries || typeof entries !== "object" || Array.isArray(entries)) return [];
    return Object.entries(entries).map(([id, settings]) => ({
      id: JSON.stringify([account.id, id]),
      name: id.split("@")[0],
      description: [account.label, id].join(" · "),
      status:
        "Codex · " + (settings?.enabled === false ? "Disabled" : settings?.enabled === true ? "Enabled" : "Configured"),
    }));
  }
  if (account.agent !== "claude") return [];
  const contents = await optionalFile(join(account.dir, "plugins", "installed_plugins.json"));
  if (!contents) return [];
  const registry = JSON.parse(contents) as { plugins?: Record<string, ClaudeEntry[]> };
  const settings = JSON.parse((await optionalFile(join(account.dir, "settings.json"))) || "{}") as {
    enabledPlugins?: Record<string, boolean>;
  };
  return Object.entries(registry.plugins ?? {}).flatMap(([id, entries]) =>
    entries.map((entry) => ({
      id: JSON.stringify([account.id, id, entry.scope, entry.projectPath]),
      name: id.split("@")[0],
      description: [account.label, id, entry.version, entry.projectPath && basename(entry.projectPath)]
        .filter(Boolean)
        .join(" · "),
      status: [
        "Claude Code",
        entry.scope,
        entry.scope === "user" && settings.enabledPlugins?.[id] === false ? "Disabled" : "Installed",
      ]
        .filter(Boolean)
        .join(" · "),
    }))
  );
}

export function registerAiPlugins(server: PluginServerContext) {
  server.handle(aiPlugins, async (_, { paseo }) => {
    const launch = await readDaemon(paseo)
      .then((value) => value.launch)
      .catch(() => undefined);
    const { accounts } = await discoverAccounts(launch);
    const sources = accounts.filter(
      (account) => account.exists && ["claude", "codex", "opencode", "pi"].includes(account.agent)
    );
    const reads = await Promise.allSettled(sources.map(accountPlugins));
    return {
      plugins: reads.flatMap((result) => (result.status === "fulfilled" ? result.value : [])),
      unavailable: sources.filter((_, i) => reads[i].status === "rejected").map((a) => a.label),
    };
  });
}
