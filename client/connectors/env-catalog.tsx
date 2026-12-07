import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import React, { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { envCatalogue, issueCredential, saveCredential } from "../../shared/env-catalog";
import { accessFields, kinds, type Credential, type Kind } from "../../shared/vault-record";
import { Button, Field, useTokens } from "./ui";

const labels: Record<string,string> = { privateKey: "Private key", passphrase: "Key passphrase", fingerprint: "Host fingerprint", root: "Remote directory", url: "Site URL", value: "Secret value" };
const sensitive = new Set(["value", "privateKey", "passphrase", "password"]);
const blank = (kind: Kind): Credential => ({ name: "", kind, value: kind === "secret" ? "" : null,
  access: kind === "secret" ? null : kind === "ssh" ? {port:22} : kind === "ftp" ? {protocol:"ftps", port:21} : {},
  createdAt: "", updatedAt: "" });

function Editor({ initial, done }: { initial: Credential; done: () => void }) {
  const t = useTokens(), save = useRpc(saveCredential);
  const [item, setItem] = useState(initial), [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const existing = Boolean(initial.name);
  async function submit() {
    setBusy(true); setError("");
    try { await save({ record: item, expectedRevision: existing ? initial.updatedAt : null }); done(); }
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
  return <View style={{ gap: t.space.sm }}>
    {existing ? <Text style={t.text.label}>{item.name} · {item.kind}</Text> : <>
      <Field label="Credential name" value={item.name} onChangeText={name => setItem({...item, name})} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.space.xs }}>{kinds.map(kind => <Button key={kind} label={kind} variant={item.kind === kind ? "primary" : "secondary"} onPress={() => { setShow(false); setItem({...blank(kind), name:item.name}); }} />)}</View>
    </>}
    {accessFields[item.kind].map(key => {
      const label = labels[key] ?? key[0].toUpperCase() + key.slice(1);
      return <View key={key} style={{ gap: t.space.xs }}>
        <Text style={t.text.label}>{label}</Text>
        <TextInput accessibilityLabel={label} value={String(key === "value" ? item.value ?? "" : item.access?.[key] ?? "")}
          autoCorrect={false} autoCapitalize="none" autoComplete="off"
          secureTextEntry={sensitive.has(key) && !show} multiline={show && (key === "privateKey" || key === "value")}
          style={{ ...t.text.body, borderColor:t.color.border, borderWidth:1, borderRadius:t.radius.sm, padding:t.space.sm }}
          onChangeText={text => change(key, text)} />
      </View>;
    })}
    <Button label={show ? "Hide secret fields" : "Show secret fields"} onPress={() => setShow(!show)} />
    {!!error && <Text style={t.text.body}>{error}</Text>}
    <View style={{ flexDirection:"row", flexWrap:"wrap", gap:t.space.sm }}>
      <Button label="Save credential" loading={busy} disabled={!item.name.trim()} onPress={() => { void submit(); }} />
      <Button label="Close" disabled={busy} onPress={done} />
    </View>
  </View>;
}

export function EnvCatalogue({ hostId }: { hostId: string }) {
  return <HostCatalogue key={hostId} hostId={hostId} />;
}
function HostCatalogue({ hostId }: { hostId: string }) {
  const t = useTokens(), read = useRpc(envCatalogue), issue = useRpc(issueCredential);
  const [query, setQuery] = useState(""), [limit, setLimit] = useState(10);
  const [entry, setEntry] = useState<Credential | null>(null), [opening, setOpening] = useState(false), [error,setError] = useState("");
  const list = useQuery({ queryKey: ["daemon-link", hostId, "vault-labels"], queryFn: () => read({}), staleTime: 60_000, retry: false });
  const rows = list.data?.entries.filter(row => (row.name + " " + row.kind).toLowerCase().includes(query.trim().toLowerCase())) ?? [];
  async function open(name: string) {
    setOpening(true); setError("");
    try { setEntry(await issue({ name })); }
    catch { setError("Could not open this credential."); } finally { setOpening(false); }
  }
  if (entry) return <Editor initial={entry} done={() => { setEntry(null); void list.refetch(); }} />;
  return <View style={{ gap: t.space.sm }}>
    {list.isPending ? <Text style={t.text.body}>Opening this host’s vault…</Text> : list.data?.available ? <>
      <Text style={t.text.body}>Encrypted on this Paseo host · {list.data.entries.length} credentials</Text>
      <Field value={query} onChangeText={v => { setQuery(v); setLimit(10); }} placeholder="Find a credential by name or type" />
      {rows.slice(0, limit).map(row => <Button key={row.name} label={row.name + " · " + row.kind} disabled={opening} onPress={() => { void open(row.name); }} />)}
      {!rows.length && <Text style={t.text.body}>No matching credentials.</Text>}
      {rows.length > limit && <Button label="Show more" onPress={() => setLimit(limit + 10)} />}
      <Button label="Add credential" disabled={opening} onPress={() => setEntry(blank("secret"))} />
    </> : <Text style={t.text.body}>This host could not open its encrypted vault.</Text>}
    {!!error && <Text style={t.text.body}>{error}</Text>}
    <Button label="Refresh catalogue" onPress={() => { void list.refetch(); }} />
  </View>;
}
