import { z } from "zod";
import { useState } from "react";
import type { PluginClientContext, PluginAgentPanelProps, PluginSurfaceProps } from "@getpaseo/plugin/client";
import { useRpc, useSettings } from "@getpaseo/plugin/client";
import { SettingsAction, SettingsCard, SettingsSection, SettingsSelect } from "@getpaseo/plugin/client/ui";
import { ScrollView, View } from "react-native";
import { Button, Meta, Note, SPACE } from "../kit";
import { matchingSettings, previewMatches } from "../../shared/request-matching";
import { applyMatches, type Access } from "./composer";

type Result = z.infer<typeof previewMatches.output>;
export function SkillMatchingSettings({ theme }: Pick<PluginSurfaceProps, "theme">) {
  const settings = useSettings(matchingSettings);
  if (settings.status !== "ready") return <Note theme={theme}>{settings.status === "loading" ? "Loading matching settings…" : settings.error}</Note>;
  const save = (patch: Partial<typeof settings.values>) => { void settings.save({ ...settings.values, ...patch }, settings.revision); };
  return <SettingsSection title="Skill matching" info="Local metadata ranking, with explicit preview and consent. No model calls.">
    <SettingsCard>
      <SettingsSelect label="Matching" value={settings.values.enabled ? "manual" : "off"} options={[{ value: "off", label: "Off" }, { value: "manual", label: "Manual preview" }]} disabled={settings.saving} onValueChange={v => save({ enabled: v === "manual" })} />
      <SettingsSelect label="Maximum matches" value={String(settings.values.maxMatches)} options={Array.from({ length: 8 }, (_, i) => i + 1).map(n => ({ value: String(n), label: String(n) }))} disabled={settings.saving} onValueChange={v => save({ maxMatches: Number(v) })} />
      <SettingsSelect label="Maximum added bytes" value={String(settings.values.maxBytes)} options={[256, 512, 1024, 2048, 4096, 8192].map(n => ({ value: String(n), label: String(n) }))} disabled={settings.saving} onValueChange={v => save({ maxBytes: Number(v) })} />
    </SettingsCard>
    <Meta theme={theme}>Open “Match skills for this draft” in the chat’s Command Center, or use /match-skills followed by your request. Preview reads bounded skill headers from this provider’s user folders and this checkout’s ancestors. Private Tools imports are eligible; provider-folder skills must also be reported as loaded by this provider.</Meta>
    <Meta theme={theme}>Paseo 0.20.2 has no prompt-transform hook. Matching is manual, does not shrink the provider’s native catalogue, and adds only selected file references to an unsent draft. Unsupported providers retain their native skill picker. Categories and classifier models are separate.</Meta>
    {settings.saveError && <Note theme={theme} tone="warning">{settings.saveError}</Note>}
  </SettingsSection>;
}

function MatchingPanel({ client, seed: initialSeed, ...props }: PluginAgentPanelProps & { client: PluginClientContext; seed?: string; onSeedUsed(): void }) {
  const settings = useSettings(matchingSettings);
  const preview = useRpc(previewMatches);
  const [seed, setSeed] = useState(initialSeed);
  const [result, setResult] = useState<Result | null>(null);
  const [capture, setCapture] = useState<{ baseline: string; prompt: string; revision: string } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const access = (client as unknown as { composers?: Access }).composers?.bind(client);
  async function match(refresh: boolean) {
    if (!access || busy || settings.status !== "ready") return;
    const [mine] = access({ agentId: props.agentId });
    if (!mine || mine !== access({ focused: true })[0] || mine.context !== "agent") { setMessage("Focus this chat’s composer before previewing."); return; }
    const baseline = mine.prompt;
    const prompt = baseline || seed || "";
    if (!prompt.trim()) { setMessage("Write a request in this chat’s composer, then preview."); return; }
    setBusy(true); setResult(null); setCapture(null); setMessage("");
    try {
      const found = await preview({ agentId: props.agentId, prompt, refresh });
      props.onSeedUsed();
      setResult(found); setSelected(new Set(found.matches.map(s => s.path)));
      setCapture({ baseline, prompt, revision: settings.revision });
    } catch (error) { setMessage(error instanceof Error ? error.message : "Matching failed."); }
    finally { setBusy(false); }
  }
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: SPACE.md, gap: SPACE.row }}>
    <SkillMatchingSettings theme={props.theme} />
    {!access ? <Note theme={props.theme}>This client has no scoped composer API. Use the native skill picker; no draft will be changed.</Note> : <>
      <Button theme={props.theme} label={busy ? "Matching…" : "Preview current draft"} disabled={busy || settings.status !== "ready" || !settings.values.enabled} onPress={() => void match(false)} />
      <Button theme={props.theme} label="Refresh metadata and preview" disabled={busy || settings.status !== "ready" || !settings.values.enabled} onPress={() => void match(true)} />
    </>}
    {capture && <Note theme={props.theme}>{capture.prompt}</Note>}
    {result && <Meta theme={props.theme}>{result.note}</Meta>}
    {result?.matches.map(skill => <View key={skill.path} style={{ gap: SPACE.xs }}>
      <Button theme={props.theme} label={(selected.has(skill.path) ? "✓ " : "+ ") + skill.name} onPress={() => setSelected(old => { const next = new Set(old); if (next.has(skill.path)) next.delete(skill.path); else next.add(skill.path); return next; })} />
      <Meta theme={props.theme}>{skill.description}</Meta><Meta theme={props.theme}>{skill.scope} · {skill.path} · matched: {skill.terms.join(", ")}</Meta>
    </View>)}
    {result && !result.matches.length && <Note theme={props.theme}>No confident metadata match. Your explicit skill choices remain available.</Note>}
    <Button theme={props.theme} label="Add selected references to draft" disabled={busy || !selected.size || !capture || !result || settings.status !== "ready" || !settings.values.enabled} onPress={() => {
      if (!capture || !result || settings.status !== "ready" || settings.revision !== capture.revision) { setMessage("Settings changed. Preview again."); return; }
      const applied = applyMatches(access, props.agentId, capture.baseline, capture.prompt, result.matches.filter(s => selected.has(s.path)), settings.values);
      setMessage(applied ? "References added. Review the composer and send when ready." : "The draft or focus changed. Preview again before adding references.");
      if (applied) { setSeed(undefined); setResult(null); setCapture(null); setSelected(new Set()); }
    }} />
    {message && <Note theme={props.theme}>{message}</Note>}
  </ScrollView>;
}
export function registerMatchingClient(client: PluginClientContext) {
  const seeds = new Map<string, { text?: string; serial: number }>();
  let serial = 0;
  const panel = client.addWorkspacePanel({ id: "skill-matching", title: "Skill matching", icon: "Sparkles", locations: ["explorer"], context: "agent", Component: props => {
    const seed = seeds.get(props.agentId);
    return <MatchingPanel key={JSON.stringify([props.host.id, props.agentId, seed?.serial ?? 0])} {...props} client={client} seed={seed?.text} onSeedUsed={() => { if (seed && seeds.get(props.agentId) === seed) seed.text = undefined; }} />;
  } });
  const command = client.addCommandCenterItem({ id: "match-skills", title: "Match skills for this draft", icon: "Sparkles", context: "agent", onSelect({ agent, openPanel }) { if (seeds.size >= 16) seeds.clear(); seeds.set(agent.id, { serial: ++serial }); openPanel("skill-matching", { location: "explorer" }); } });
  const slash = typeof client.addSlashCommand === "function" ? client.addSlashCommand({ name: "match-skills", description: "Preview relevant skills for this request", argumentHint: "request", context: "agent", onSubmit({ agent, args, openPanel }) { if (seeds.size >= 16) seeds.clear(); seeds.set(agent.id, { text: args.slice(0, 16000), serial: ++serial }); openPanel("skill-matching", { location: "explorer" }); } }) : undefined;
  return () => { seeds.clear(); panel(); command(); slash?.(); };
}
