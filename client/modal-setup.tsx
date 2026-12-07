import { useRpc } from "@getpaseo/plugin/client";
import React, { useState } from "react";
import { Text, View } from "react-native";
import { idleChoices, modalPreferences, saveModalPreferences, setModalAccount, type ModalPreferences } from "../shared/modal-setup";
import { DetailField } from "./detail-controls";
import { Button, Card, Section, useTokens } from "./ui";

type Setup = { prefs: ModalPreferences; revision: string | null; tokenRevision: string | null };
export function ModalAccountForm({ revision, refresh }: { revision: string | null; refresh(): void }) {
  const t = useTokens(), call = useRpc(setModalAccount);
  const color = { ...t.color, placeholder: t.color.muted };
  const [id, setId] = useState(""), [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  async function submit(profile: boolean) {
    setBusy(true); setMessage("");
    try {
      await call({ revision, tokens: profile ? null : { tokenId: id.trim(), tokenSecret: secret.trim() } });
      setSecret(""); setId(""); setMessage(profile ? "Using the host profile." : "Verified and saved for this host.");
      refresh();
    } catch { setMessage("Could not change the account. Check the token and reload if someone else edited it. Existing workers need their original Modal environment."); }
    finally { setBusy(false); }
  }
  return <Section title="Modal account">
    <Text style={t.text.caption}>{revision ? "Using the token saved in this host’s Tools vault." : "Using this host’s Modal profile."}</Text>
    <DetailField color={color} label="Token ID" secure value={id} onChangeText={setId} />
    <DetailField color={color} label="Token secret" secure value={secret} onChangeText={setSecret} />
    <Button label="Verify and save token" disabled={busy || !id.trim() || !secret.trim()} loading={busy} onPress={() => void submit(false)} />
    {revision && <Button label="Use host profile" disabled={busy} onPress={() => void submit(true)} />}
    {!!message && <Text accessibilityLiveRegion="polite" style={t.text.caption}>{message}</Text>}
  </Section>;
}

export function ModalPreferencesForm({ setup, saved }: { setup: Setup; saved(): void }) {
  const t = useTokens(), save = useRpc(saveModalPreferences);
  const [draft, setDraft] = useState(setup.prefs), [revision, setRevision] = useState(setup.revision);
  const [sizeIdx, setSizeIdx] = useState(0), [imageIdx, setImageIdx] = useState(0);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const size = draft.sizes[sizeIdx], image = draft.images[imageIdx];
  const color = { ...t.color, placeholder: t.color.muted };
  const row = { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: t.space.sm };
  const update = (patch: Partial<ModalPreferences>) => { setMessage(""); setDraft({ ...draft, ...patch }); };
  const patchSize = (patch: Partial<typeof size>) => update({ sizes: draft.sizes.map((s,i) => i === sizeIdx ? { ...s, ...patch } : s),
    defaultSize: size.name === draft.defaultSize ? patch.name ?? size.name : draft.defaultSize });
  const patchImage = (patch: Partial<typeof image>) => update({ images: draft.images.map((s,i) => i === imageIdx ? { ...s, ...patch } : s),
    defaultImage: image.name === draft.defaultImage ? patch.name ?? image.name : draft.defaultImage });
  async function commit() {
    const checked = modalPreferences.safeParse(draft);
    if (!checked.success) { setMessage(checked.error.issues.map(i => [i.path.join(" · "), i.message].filter(Boolean).join(" — ")).join("\n")); return; }
    setBusy(true);
    try {
      const result = await save({ revision, prefs: checked.data });
      setRevision(result.revision); setDraft(result.prefs); setMessage("Preferences saved."); saved();
    } catch { setMessage("Could not save. Reopen preferences to load the latest settings."); }
    finally { setBusy(false); }
  }
  return <Section title="Worker preferences">
    <Text style={t.text.caption}>New workers use these defaults. Existing workers keep their launch settings.</Text>
    <DetailField color={color} label="Modal app name" value={draft.app} onChangeText={app => update({ app })} />
    <Card><Text style={t.text.bodyStrong}>Pause when idle</Text>
      <Text style={t.text.caption}>Modal keeps running commands active. After idle shutdown, a successful exit snapshot can restore files for 30 days.</Text>
      <View style={row}>{idleChoices.map(minutes => <Button key={minutes} label={minutes ? minutes + " min" : "Off"}
        variant={(draft.idleMinutes ?? 0) === minutes ? "primary" : "secondary"} onPress={() => update({ idleMinutes: minutes })} />)}</View>
    </Card>
    <Card><Text style={t.text.bodyStrong}>Sizes</Text>
      <View style={row}>{draft.sizes.map((s,i) => <Button key={i} label={(s.name || "Unnamed") + (s.name === draft.defaultSize ? " · Default" : "")} variant={i === sizeIdx ? "primary" : "secondary"} onPress={() => setSizeIdx(i)} />)}</View>
      <DetailField color={color} label="Size name" value={size.name} onChangeText={name => patchSize({ name })} />
      <NumberField label="CPUs" value={size.cpu} onChange={cpu => patchSize({ cpu })} />
      <NumberField label="Memory (MiB)" value={size.memoryMiB} onChange={memoryMiB => patchSize({ memoryMiB })} />
      <View style={row}>
        <Button label="Default size" disabled={size.name === draft.defaultSize} onPress={() => update({ defaultSize: size.name })} />
        <Button label="Add size" disabled={draft.sizes.length >= 32} onPress={() => { setSizeIdx(draft.sizes.length); update({ sizes: [...draft.sizes, { name: "", cpu: 1, memoryMiB: 2048 }] }); }} />
        <Button label="Remove size" disabled={draft.sizes.length === 1} onPress={() => { const sizes = draft.sizes.filter((_,i) => i !== sizeIdx); setSizeIdx(0); update({ sizes, defaultSize: size.name === draft.defaultSize ? sizes[0].name : draft.defaultSize }); }} />
      </View>
    </Card>
    <Card><Text style={t.text.bodyStrong}>Images</Text>
      <View style={row}>{draft.images.map((s,i) => <Button key={i} label={(s.name || "Unnamed") + (s.name === draft.defaultImage ? " · Default" : "")} variant={i === imageIdx ? "primary" : "secondary"} onPress={() => setImageIdx(i)} />)}</View>
      <DetailField color={color} label="Image name" value={image.name} onChangeText={name => patchImage({ name })} />
      <DetailField color={color} label="Dockerfile or Modal image ID" multiline mono value={image.source} onChangeText={source => patchImage({ source })}
        hint="Start with FROM and add image instructions, or paste an im- ID. Local build contexts and multi-stage builds require a prebuilt image." />
      <View style={row}>
        <Button label="Default image" disabled={image.name === draft.defaultImage} onPress={() => update({ defaultImage: image.name })} />
        <Button label="Add image" disabled={draft.images.length >= 32} onPress={() => { setImageIdx(draft.images.length); update({ images: [...draft.images, { name: "", source: "FROM node:22-bookworm" }] }); }} />
        <Button label="Remove image" disabled={draft.images.length === 1} onPress={() => { const images = draft.images.filter((_,i) => i !== imageIdx); setImageIdx(0); update({ images, defaultImage: image.name === draft.defaultImage ? images[0].name : draft.defaultImage }); }} />
      </View>
    </Card>
    <Button label="Save worker preferences" loading={busy} disabled={busy} onPress={() => void commit()} />
    {!!message && <Text accessibilityLiveRegion="polite" style={t.text.caption}>{message}</Text>}
  </Section>;
}

function NumberField({ label, value, onChange }: { label: string; value: number; onChange(value: number): void }) {
  const t = useTokens();
  const [raw, setRaw] = useState(String(value));
  return <DetailField color={{ ...t.color, placeholder: t.color.muted }} label={label}
    value={Object.is(Number(raw), value) ? raw : String(value)}
    onChangeText={v => { setRaw(v); onChange(Number(v)); }} />;
}
