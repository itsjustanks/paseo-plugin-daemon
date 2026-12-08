import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import React, { useEffect, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { saveCredential, removeCredential, credentialHistory } from "../../shared/env-catalog";
import { accessFields, kinds, type Credential, type Kind } from "../../shared/vault-record";
import { Button, Field, useTokens } from "./ui";

const labels: Record<string,string> = { privateKey: "Private key", passphrase: "Key passphrase", fingerprint: "Host fingerprint", root: "Remote directory", url: "Site URL", value: "Secret value" };
export function credentialFieldLabel(field: string) {
  return labels[field] ?? field.charAt(0).toUpperCase() + field.slice(1);
}
const sensitive = new Set(["value", "privateKey", "passphrase", "password"]);
export const blank = (kind: Kind): Credential => ({ name: "", kind, value: kind === "secret" ? "" : null,
  access: kind === "secret" ? null : kind === "ssh" ? {port:22} : kind === "ftp" ? {protocol:"ftps", port:21} : {},
  createdAt: "", updatedAt: "" });

export function CredentialEditor({ initial, done, hostId, requestedName, onBusyChange, hideClose }: { initial: Credential; done: () => void; hostId: string; requestedName?: string; hideClose?: boolean; onBusyChange?: (busy: boolean) => void }) {
  const t = useTokens(), save = useRpc(saveCredential);
  const [item, setItem] = useState(() => requestedName ? { ...initial, name: requestedName } : initial), [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
  const existing = Boolean(initial.name);
  const remove = useRpc(removeCredential), readHistory = useRpc(credentialHistory);
  const [confirmRemoval, confirm] = useState(false), [showHistory, toggleHistory] = useState(false);
  const [tags, setTags] = useState(initial.tags?.join(", ") ?? "");
  const history = useQuery({queryKey:["daemon-link",hostId,"credential-history",initial.name],
    queryFn:() => readHistory({name:initial.name}),enabled:existing && showHistory,staleTime:0,retry:false});
  async function erase() {
    setBusy(true); setError("");
    try { await remove({name: initial.name, expectedRevision: initial.updatedAt}); done(); }
    catch { setError("Could not remove this credential. Reopen it and try again."); }
    finally { setBusy(false); }
  }
  async function submit() {
    setBusy(true); setError("");
    try { await save({ record: { ...item, tags: tags === (initial.tags?.join(", ") ?? "") ? initial.tags : tags.split(",").map(s => s.trim()).filter(Boolean) }, expectedRevision: existing ? initial.updatedAt : null }); done(); }
    catch { setError("Could not save. Check the fields or reopen this credential if it changed."); }
    finally { setBusy(false); }
  }
  function change(key: string, text: string) {
    if (item.kind === "secret") return setItem({ ...item, value: text });
    const access = { ...item.access };
    if (text === "") delete access[key];
    else access[key] = key === "port" ? Number(text) : text;
    setItem({ ...item, access });
  }
  return <View style={{ gap: t.space.md }}>
    {existing ? <Text style={t.text.mono}>{item.name}</Text> : <>
      <Field label="Credential name" autoFocus value={item.name} onChangeText={name => setItem({...item, name})} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.space.xs }}>{kinds.map(kind => <Button key={kind} label={kind} variant={item.kind === kind ? "primary" : "secondary"} onPress={() => { setShow(false); setItem({...blank(kind), name:item.name}); }} />)}</View>
    </>}
    {accessFields[item.kind].map(key => {
      const label = credentialFieldLabel(key);
      return <View key={key} style={{ gap: t.space.xs }}>
        <Text style={t.text.label}>{label}</Text>
        <TextInput accessibilityLabel={label} value={String(key === "value" ? item.value ?? "" : item.access?.[key] ?? "")}
          autoCorrect={false} autoCapitalize="none" autoComplete="off"
          editable={!busy} autoFocus={existing && key === accessFields[item.kind][0]} secureTextEntry={sensitive.has(key) && !show} multiline={show && (key === "privateKey" || key === "value")}
          style={{ ...t.text.body, borderColor:t.color.border, borderWidth:1, borderRadius:t.radius.sm, padding:t.space.row, minHeight:44 }}
          onChangeText={text => change(key, text)} />
      </View>;
    })}
    <Button label={show ? "Hide secret fields" : "Show secret fields"} onPress={() => setShow(!show)} />
    <Field label="Service" value={item.service ?? ""} onChangeText={service => setItem({...item, service})} />
    <Field label="Description" value={item.description ?? ""} onChangeText={description => setItem({...item, description})} />
    <Field label="Tags" placeholder="Comma-separated tags" value={tags} onChangeText={setTags} />
    {existing && <Button label={showHistory ? "Hide activity" : "Recent activity"} onPress={() => toggleHistory(!showHistory)} />}
    {showHistory && (history.isError ? <Text style={t.text.body}>Activity is unavailable.</Text> :
      history.isPending ? <Text style={t.text.body}>Loading activity…</Text> :
      history.data.map((event, i) => <Text key={i} style={t.text.caption}>{new Date(event.at).toLocaleString()} · {event.action}{event.purpose ? ` · ${event.purpose}` : ""}</Text>))}
    {!!error && <Text accessibilityRole="alert" style={t.text.body}>{error}</Text>}
    {confirmRemoval && <View style={{ gap:t.space.xs }}>
      <Text style={t.text.body}>Remove {initial.name} from this host’s vault?</Text>
      <Button label="Confirm removal" variant="danger" disabled={busy} onPress={() => { void erase(); }} />
      <Button label="Keep credential" disabled={busy} onPress={() => confirm(false)} />
    </View>}
    <View style={{ flexDirection:"row", flexWrap:"wrap", gap:t.space.sm }}>
      <Button label="Save credential" variant="primary" loading={busy} disabled={!item.name.trim()} onPress={() => { void submit(); }} />
      {!hideClose && <Button label="Close" disabled={busy} onPress={done} />}
      {existing && !confirmRemoval && <Button label="Remove credential" variant="ghost" disabled={busy} onPress={() => confirm(true)} />}
    </View>
  </View>;
}
