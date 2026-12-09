import type { PluginHandlerContext, PluginServerContext } from "@getpaseo/plugin/server";
import { syncWorkerProfiles } from "../shared/profile-routing";

type Paseo = PluginHandlerContext["paseo"];
type Config = Awaited<ReturnType<Paseo["config"]["get"]>>["config"];
type Profile = NonNullable<Config["agentProfiles"]>[number];
type Model = { id: string; thinkingOptions?: { id: string }[] };
type Catalog = Partial<Record<"claude" | "codex", Model[]>>;
type Family = "haiku" | "luna" | "sol" | "sonnet" | "astra" | "fable";

const families = {
  fable: { provider: "claude", pattern: /^claude-fable-(\d+)(?:-(\d+))?(?:-\d{8})?$/ },
  astra: { provider: "codex", pattern: /^gpt-(\d+)(?:\.(\d+))?-astra$/ },
  haiku: { provider: "claude", pattern: /^claude-haiku-(\d+)(?:-(\d+))?(?:-\d{8})?$/ },
  sonnet: { provider: "claude", pattern: /^claude-sonnet-(\d+)(?:-(\d+))?(?:-\d{8})?$/ },
  luna: { provider: "codex", pattern: /^gpt-(\d+)(?:\.(\d+))?-luna$/ },
  sol: { provider: "codex", pattern: /^gpt-(\d+)(?:\.(\d+))?-sol$/ },
} as const;

type Role = { id: string; name: string; families: Family[]; effort: string; notes: string };
const roles: Role[] = [
  { id: "research", name: "Research", families: ["haiku", "luna"], effort: "low",
    notes: "Bounded read-only discovery, inventory and summaries. Use the relevant project skills. Return evidence and gaps to the parent." },
  { id: "implementation", name: "Implementation", families: ["sol", "sonnet"], effort: "medium",
    notes: "Build or fix one scoped feature, including UI and tests. Use relevant design, coding and verification skills. Report changed files and checks." },
  { id: "review", name: "Review", families: ["sonnet", "sol"], effort: "medium",
    notes: "Independent review of a specific diff or failing check. Read the applicable project skills. Report concrete findings and evidence." },
];

const specialistRoles: Role[] = [
  { ...roles[0]!, effort: "high" },
  { ...roles[1]!, effort: "high" },
  { id: "review", name: "Review", families: ["astra", "sonnet", "sol"], effort: "high",
    notes: "Independently review a consequential change or failing check. Also use for complex implementation or research synthesis when a cheaper worker cannot settle it. Return evidence and tradeoffs." },
  { id: "orchestration", name: "Orchestration & design", families: ["fable"], effort: "high",
    notes: "Coordinate ambiguous multi-step work or design a complex interface. Use relevant design and orchestration skills. A Fable parent owns this role itself. Delegate bounded tasks to the other profiles." },
];

const specialistMarker = "[Superpowers specialist routing]";
const legacySpecialistGuidance = specialistMarker + "\nUse one coordinator. Choose Orchestration & design for complex planning or design; when already in Fable, do that work here. Use Research at medium effort for discovery and Implementation at high effort for everyday code. Use Review at high effort for independent review, difficult implementations or research synthesis. Pick one suitable worker, copy its settings explicitly and keep its context scoped. Routine work does not need a second coordinator.";
const specialistGuidance = legacySpecialistGuidance.replace(
  "Use Research at medium effort for discovery and Implementation at high effort for everyday code.",
  "Use Research for discovery and Implementation for everyday code, at the effort saved in each profile.",
);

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

function launchOptions(provider: string): Record<string, unknown> {
  return provider === "codex" ? { service_tier: "default" } : { ultracode: false };
}

function onlyDefaultOptions(options: unknown, defaults: Record<string, unknown>) {
  if (!options) return true;
  return typeof options === "object" && Object.entries(options).every(([key, value]) => defaults[key] === value);
}

function matchesLaunch(profile: Profile, desired: Profile) {
  const defaults = launchOptions(desired.provider);
  return profile.provider === desired.provider && profile.model === desired.model &&
    profile.thinkingOptionId === desired.thinkingOptionId && !profile.modeId && !profile.systemPrompt &&
    onlyDefaultOptions(profile.options, defaults) && onlyDefaultOptions(profile.featureValues, defaults);
}

function updateManaged(saved: Profile, desired: Profile, legacy: Role | undefined, specialist: boolean) {
  if (!saved.model || saved.model !== saved.superpowersSeedModel) return saved;
  const previousRole = legacy && legacy.families.some(family =>
    families[family].provider === saved.provider && families[family].pattern.test(saved.model!));
  const sameProvider = saved.provider === desired.provider;
  const switchFamily = specialist && previousRole && desired.provider === "codex" &&
    /^gpt-[\d.]+-astra$/.test(desired.model!) && legacy?.id === "review";
  const sameFamily = Object.values(families).some(family =>
    family.provider === saved.provider && family.pattern.test(saved.model!) && family.pattern.test(desired.model!));
  if (!switchFamily && (!sameProvider || !sameFamily)) return saved;
  if (!sameFamily && (saved.modeId || saved.systemPrompt ||
    !onlyDefaultOptions(saved.options, launchOptions(saved.provider)) ||
    !onlyDefaultOptions(saved.featureValues, launchOptions(saved.provider)))) return saved;
  const seedEffort = saved.superpowersSeedEffort ?? (previousRole ? legacy?.effort : undefined);
  const managedEffort = saved.thinkingOptionId === seedEffort;
  // A hand-selected effort belongs to the current provider/model.
  if (!managedEffort && saved.model !== desired.model) return saved;
  const newer = desired.model!.localeCompare(saved.model, "en", { numeric: true }) > 0;
  const model = switchFamily || newer ? desired.model : saved.model;
  const effort = managedEffort && model === desired.model ? desired.thinkingOptionId : saved.thinkingOptionId;
  const notes = legacy && saved.notes === legacy.notes ? desired.notes : saved.notes;
  if (saved.model === model && saved.thinkingOptionId === effort && saved.notes === notes) return saved;
  return { ...saved, model, provider: desired.provider, superpowersSeedModel: model, thinkingOptionId: effort,
    superpowersSeedEffort: managedEffort ? effort : seedEffort, notes,
    ...(!sameProvider ? { options: desired.options, featureValues: desired.featureValues } : {}) };
}

export function planWorkerProfiles(existing: Profile[], catalog: Catalog, specialist = false) {
  const profiles = [...existing];
  let added = 0, upgraded = 0, available = 0;
  for (const role of specialist ? specialistRoles : roles) {
    const selected = role.families.map(family => pickModel(catalog, family)).find(Boolean);
    if (!selected) continue;
    available++;
    const { provider, model } = selected;
    const id = "superpowers-worker-" + role.id;
    const options = launchOptions(provider);
    const effort = [role.effort, ...(role.effort === "high" ? ["medium", "low"] : ["low"])]
      .find(level => model.thinkingOptions?.some(option => option.id === level));
    const desired: Profile = { id, name: role.name, provider, model: model.id, superpowersSeedModel: model.id,
      ...(effort ? { thinkingOptionId: effort, superpowersSeedEffort: effort } : {}), notes: role.notes, options, featureValues: options };
    const position = profiles.findIndex(p => p.id === id);
    if (position >= 0) {
      const saved = profiles[position]!;
      const next = updateManaged(saved, desired, roles.find(r => r.id === role.id), specialist);
      if (next !== saved && !profiles.some(other => other.id !== id && matchesLaunch(other, next))) {
        profiles[position] = next;
        upgraded++;
      }
      continue;
    }
    if (profiles.some(p => p.name.trim().toLowerCase() === role.name.toLowerCase() ||
        matchesLaunch(p, desired))) continue;
    profiles.push(desired);
    added++;
  }
  return { profiles, added, upgraded, available };
}

export async function syncProfiles(paseo: Paseo, enableSpecialists = false) {
  const snapshot = await paseo.providers.waitForReady({ timeoutMs: 15000 });
  const catalog: Catalog = {};
  for (const entry of snapshot.entries) {
    if ((entry.provider === "claude" || entry.provider === "codex") && entry.status === "ready" && entry.enabled !== false) {
      catalog[entry.provider] = entry.models ?? [];
    }
  }
  const { config } = await paseo.config.get();
  const text = config.appendSystemPrompt ?? "";
  const specialist = enableSpecialists || text.includes(specialistMarker);
  const plan = planWorkerProfiles(config.agentProfiles ?? [], catalog, specialist);
  if (!plan.available) throw Error("No supported worker models are available on this host.");
  const additions = [];
  if (!text.includes(marker)) additions.push(routingPolicy);
  if (specialist && !text.includes(specialistMarker)) additions.push(specialistGuidance);
  // Replace only the stock 0.31.0 guidance; preserve host-authored routing text.
  const updated = text.replace(legacySpecialistGuidance, specialistGuidance);
  const prompt = [updated, ...additions].filter(Boolean).join("\n\n");
  if (plan.added || plan.upgraded || prompt !== text) {
    await paseo.config.patch({
      ...(plan.added || plan.upgraded ? { agentProfiles: plan.profiles } : {}),
      ...(prompt !== text ? { appendSystemPrompt: prompt } : {}),
    });
    const saved = (await paseo.config.get()).config;
    if (saved.appendSystemPrompt !== prompt || plan.profiles.some(p =>
      !saved.agentProfiles?.some(row => row.id === p.id && row.provider === p.provider && row.model === p.model && row.thinkingOptionId === p.thinkingOptionId))) {
      throw Error("The host did not retain the worker profiles. Check its configuration before retrying.");
    }
  }
  return { added: plan.added, upgraded: plan.upgraded, available: plan.available };
}

export function registerWorkerProfiles(server: PluginServerContext) {
  let queue: Promise<unknown> = Promise.resolve();
  server.handle(syncWorkerProfiles, ({ enableSpecialists }, { paseo }) => {
    const next = queue.then(() => syncProfiles(paseo, enableSpecialists));
    queue = next.catch(() => {});
    return next;
  });
}
