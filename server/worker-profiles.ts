import type { PluginHandlerContext, PluginServerContext } from "@getpaseo/plugin/server";
import { syncWorkerProfiles } from "../shared/profile-routing";

type Paseo = PluginHandlerContext["paseo"];
type Config = Awaited<ReturnType<Paseo["config"]["get"]>>["config"];
type Profile = NonNullable<Config["agentProfiles"]>[number];
type Model = { id: string; thinkingOptions?: { id: string }[] };
type Catalog = Partial<Record<"claude" | "codex", Model[]>>;
type Family = "haiku" | "luna" | "sol" | "sonnet";

const families = {
  haiku: { provider: "claude", pattern: /^claude-haiku-(\d+)(?:-(\d+))?(?:-\d{8})?$/ },
  sonnet: { provider: "claude", pattern: /^claude-sonnet-(\d+)(?:-(\d+))?(?:-\d{8})?$/ },
  luna: { provider: "codex", pattern: /^gpt-(\d+)(?:\.(\d+))?-luna$/ },
  sol: { provider: "codex", pattern: /^gpt-(\d+)(?:\.(\d+))?-sol$/ },
} as const;

const roles: { id: string; name: string; families: Family[]; effort: string; notes: string }[] = [
  { id: "research", name: "Research", families: ["haiku", "luna"], effort: "low",
    notes: "Bounded read-only discovery, inventory and summaries. Use the relevant project skills. Return evidence and gaps to the parent." },
  { id: "implementation", name: "Implementation", families: ["sol", "sonnet"], effort: "medium",
    notes: "Build or fix one scoped feature, including UI and tests. Use relevant design, coding and verification skills. Report changed files and checks." },
  { id: "review", name: "Review", families: ["sonnet", "sol"], effort: "medium",
    notes: "Independent review of a specific diff or failing check. Read the applicable project skills. Report concrete findings and evidence." },
];

const marker = "[Superpowers worker profiles]";
export const routingPolicy = marker + "\nKeep the selected chat and model in charge. Do small tasks directly. For an independent assignment, use the available Paseo orchestration tools and the paseo skill: read list_profiles and its notes, then explicitly pass the chosen provider, model, thinking level and options to create_agent. Use Research for lookup, Implementation for code and UI, and Review for a focused second read. Start one worker unless parallel tasks clearly save work. Give it a short brief, relevant files and project skills, and request a concise result. Use paseo-handoff for a real transfer and paseo-advisor for a second opinion. Never inherit Fable or escalate to Fable, Opus, Astra, fast tiers or large context for routine work. Respect an explicit user choice. If no suitable profile, tool or quota is available, do the work locally or explain the fallback before starting an expensive turn.";

function pickModel(catalog: Catalog, family: Family) {
  const { provider, pattern } = families[family];
  const candidates = (catalog[provider] ?? []).flatMap(model => {
    const match = pattern.exec(model.id);
    return match ? [{ model, major: Number(match[1]), minor: Number(match[2] ?? 0) }] : [];
  });
  candidates.sort((a,b) => b.major - a.major || b.minor - a.minor || b.model.id.localeCompare(a.model.id));
  return candidates[0] && { provider, model: candidates[0].model };
}

export function planWorkerProfiles(existing: Profile[], catalog: Catalog) {
  const profiles = [...existing];
  let added = 0, upgraded = 0, available = 0;
  for (const role of roles) {
    const selected = role.families.map(family => pickModel(catalog, family)).find(Boolean);
    if (!selected) continue;
    available++;
    const { provider, model } = selected;
    const id = "superpowers-worker-" + role.id;
    const options = provider === "codex" ? { service_tier: "default" } : { ultracode: false };
    const effort = model.thinkingOptions?.some(option => option.id === role.effort) ? role.effort : undefined;
    const position = profiles.findIndex(p => p.id === id);
    if (position >= 0) {
      const saved = profiles[position]!;
      // Hand edits take ownership. Never switch providers or replace personal launch settings on refresh.
      if (saved.provider === provider && saved.model && saved.model === saved.superpowersSeedModel && saved.model !== model.id && model.id.localeCompare(saved.model, "en", { numeric: true }) > 0 &&
          (!saved.thinkingOptionId || model.thinkingOptions?.some(option => option.id === saved.thinkingOptionId))) {
        profiles[position] = { ...saved, model: model.id, superpowersSeedModel: model.id };
        upgraded++;
      }
      continue;
    }
    if (profiles.some(p => p.name.trim().toLowerCase() === role.name.toLowerCase() ||
        (p.provider === provider && p.model === model.id && p.thinkingOptionId === effort && !p.modeId && !p.systemPrompt &&
         Object.entries(p.options ?? p.featureValues ?? {}).every(([key, value]) => Object.entries(options).some(([k, v]) => k === key && v === value))))) continue;
    profiles.push({ id, name: role.name, provider, model: model.id, superpowersSeedModel: model.id,
      ...(effort ? { thinkingOptionId: effort } : {}), notes: role.notes, options, featureValues: options });
    added++;
  }
  return { profiles, added, upgraded, available };
}

export async function syncProfiles(paseo: Paseo) {
  const snapshot = await paseo.providers.waitForReady({ timeoutMs: 15000 });
  const catalog: Catalog = {};
  for (const entry of snapshot.entries) {
    if ((entry.provider === "claude" || entry.provider === "codex") && entry.status === "ready" && entry.enabled !== false) {
      catalog[entry.provider] = entry.models ?? [];
    }
  }
  const { config } = await paseo.config.get();
  const plan = planWorkerProfiles(config.agentProfiles ?? [], catalog);
  if (!plan.available) throw Error("No supported worker models are available on this host.");
  const text = config.appendSystemPrompt ?? "";
  const policyMissing = !text.includes(marker);
  if (plan.added || plan.upgraded || policyMissing) {
    await paseo.config.patch({
      ...(plan.added || plan.upgraded ? { agentProfiles: plan.profiles } : {}),
      ...(policyMissing ? { appendSystemPrompt: text + (text ? "\n\n" : "") + routingPolicy } : {}),
    });
    const saved = (await paseo.config.get()).config;
    if (!saved.appendSystemPrompt.includes(marker) || plan.profiles.some(p =>
      !saved.agentProfiles?.some(row => row.id === p.id && row.model === p.model))) {
      throw Error("The host did not retain the worker profiles. Check its configuration before retrying.");
    }
  }
  return { added: plan.added, upgraded: plan.upgraded, available: plan.available };
}

export function registerWorkerProfiles(server: PluginServerContext) {
  let pending: ReturnType<typeof syncProfiles> | undefined;
  server.handle(syncWorkerProfiles, (_, { paseo }) => {
    pending ??= syncProfiles(paseo).finally(() => { pending = undefined; });
    return pending;
  });
}
