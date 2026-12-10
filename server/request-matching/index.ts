import type { PluginServerContext } from "@getpaseo/plugin/server";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { baseCli, expandHome, launchEnvFor, launchValue } from "../../shared/memories/agents";
import { MatchingSettingsSchema, matchingSettings, previewMatches, rankSkills } from "../../shared/request-matching";
import { toolsSkillsDir } from "../memories/env";
import { readDaemon } from "../memories/daemon";
import { projectRoots, readMetadata } from "./metadata";

/** Only explicit RPC work: no hooks, model calls, prompt sends or config mutations. */
export function registerRequestMatching(server: PluginServerContext, options: { metadata?: typeof readMetadata } = {}) {
  const handle = server.registerSettings(matchingSettings);
  const cache = new Map<string, { at: number; data: Awaited<ReturnType<typeof readMetadata>> }>();
  let disposed = false;
  server.handle(previewMatches, async ({ agentId, prompt, refresh }, { paseo }) => {
    if (disposed) throw Error("Skill matching is stopped.");
    const state = await handle.read();
    if (state.status !== "ready") throw Error("Skill matching settings are unavailable.");
    const settings = MatchingSettingsSchema.parse(state.values);
    if (!settings.enabled) return { matches: [], truncated: false, note: "Enable manual matching in Tools Settings → Skill matching." };
    const ref = paseo.agents.ref(agentId);
    const agent = (await ref.refresh())?.agent;
    if (!agent || agent.archivedAt || !agent.cwd) throw Error("This chat is unavailable.");
    const daemon = await readDaemon(paseo, true);
    const provider = baseCli(agent.provider, daemon.launch);
    if (provider !== "claude" && provider !== "codex") return { matches: [], truncated: false, note: "Matching supports Claude and Codex filesystem skill metadata only. Native skill choices remain available." };
    // A live provider list gates filesystem metadata. Unknown kinds and errors never imply enabled.
    const live = await ref.commands().catch(() => ({ error: "unavailable", commands: [] }));
    const names = new Set(live.error ? [] : live.commands.filter(c => c.kind === "skill").map(c => c.name.replace(/^\//, "")));
    const nativeNote = live.error ? "The provider could not confirm its loaded skills; only private Tools imports are eligible. " : !names.size ? "The provider did not report typed, loaded skills; only private Tools imports are eligible. " : "";
    const env = launchEnvFor(agent.provider, daemon.launch, process.env);
    const home = homedir();
    const configDir = expandHome(launchValue(provider === "claude" ? "CLAUDE_CONFIG_DIR" : "CODEX_HOME", env) ?? join(home, "." + provider), home);
    if (!isAbsolute(configDir)) throw Error("The provider's skill home is relative; use its native skill picker.");
    const roots = [{ path: toolsSkillsDir(), scope: "user" as const, private: true }, ...await projectRoots(agent.cwd, provider), { path: join(configDir, "skills"), scope: "user" as const },
      ...(provider === "codex" ? [{ path: join(home, ".agents", "skills"), scope: "user" as const }] : [])];
    const key = JSON.stringify([agentId, agent.provider, agent.cwd, roots]);
    let entry = cache.get(key);
    if (refresh || !entry || Date.now() - entry.at > 60_000) {
      entry = { at: Date.now(), data: await (options.metadata ?? readMetadata)(roots) };
      if (disposed) throw Error("Skill matching is stopped.");
      if (cache.size >= 16) cache.delete(cache.keys().next().value!);
      cache.set(key, entry);
    }
    // Ambiguous same-name installations cannot safely be mapped from this SDK's command metadata.
    const paths = new Map<string, Set<string>>();
    for (const skill of entry.data.skills) {
      const set = paths.get(skill.name) ?? new Set<string>(); set.add(skill.path); paths.set(skill.name, set);
    }
    const eligible = entry.data.skills.filter(s => (s.source === "tools" || names.has(s.name)) && paths.get(s.name)?.size === 1);
    const matches = rankSkills(prompt, eligible, settings);
    return { matches, truncated: entry.data.truncated, note: `${nativeNote}${eligible.length} scoped skills checked. Metadata only; review before adding references.${entry.data.truncated ? " Index limit reached; results are partial." : ""}` };
  });
  return () => { disposed = true; cache.clear(); };
}
