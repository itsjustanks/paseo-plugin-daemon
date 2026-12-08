import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import React, { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { envCatalogue, issueCredential, saveCredential, removeCredential, credentialHistory } from "../../shared/env-catalog";
import { accessFields, kinds, type Credential, type Kind } from "../../shared/vault-record";
import type { VaultRequest } from "../../shared/vault-access";
import { Button, Field, useTokens } from "./ui";

const labels: Record<string,string> = { privateKey: "Private key", passphrase: "Key passphrase", fingerprint: "Host fingerprint", root: "Remote directory", url: "Site URL", value: "Secret value" };
const sensitive = new Set(["value", "privateKey", "passphrase", "password"]);
const blank = (kind: Kind): Credential => ({ name: "", kind, value: kind === "secret" ? "" : null,
  access: kind === "secret" ? null : kind === "ssh" ? {port:22} : kind === "ftp" ? {protocol:"ftps", port:21} : {},
  createdAt: "", updatedAt: "" });

function Editor({ initial, done, hostId, requestedName }: { initial: Credential; done: () => void; hostId: string; requestedName?: string }) {
  const t = useTokens(), save = useRpc(saveCredential);
  const [item, setItem] = useState(() => requestedName ? { ...initial, name: requestedName } : initial), [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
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
      <Button label="Save credential" loading={busy} disabled={!item.name.trim()} onPress={() => { void submit(); }} />
      <Button label="Close" disabled={busy} onPress={done} />
      {existing && !confirmRemoval && <Button label="Remove credential" variant="ghost" disabled={busy} onPress={() => confirm(true)} />}
    </View>
  </View>;
}

export function EnvCatalogue({ hostId, request }: { hostId: string; request?: VaultRequest }) {
  return <HostCatalogue key={JSON.stringify([hostId, request?.name, request?.kind, request?.purpose])} hostId={hostId} request={request} />;
}
function HostCatalogue({ hostId, request }: { hostId: string; request?: VaultRequest }) {
  const t = useTokens(), read = useRpc(envCatalogue), issue = useRpc(issueCredential);
  const [query, setQuery] = useState(""), [limit, setLimit] = useState(10);
  const [pendingName, setPendingName] = useState<string | null>(null), [purpose, setPurpose] = useState("");
  const [entry, setEntry] = useState<Credential | null>(() => request ? { ...blank(request.kind), name: "" } : null), [opening, setOpening] = useState(false), [error,setError] = useState("");
  const list = useQuery({ queryKey: ["daemon-link", hostId, "vault-labels"], queryFn: () => read({}), staleTime: 60_000, retry: false });
  const rows = list.data?.entries.filter(row => (row.name + " " + row.kind).toLowerCase().includes(query.trim().toLowerCase())) ?? [];
  async function open(name: string) {
    if (!purpose.trim() || opening) return;
    setOpening(true); setError("");
    try { setEntry(await issue({ name, purpose: purpose.trim() })); setPendingName(null); }
    catch { setError("Could not open this credential."); } finally { setOpening(false); }
  }
  if (pendingName) return <View style={{ gap: t.space.sm }}>
    <Text style={t.text.label}>Open {pendingName}</Text>
    <Field label="Purpose" value={purpose} onChangeText={setPurpose} placeholder="What will you use this credential for?" />
    <Text style={t.text.caption}>Only this named credential is issued. The purpose is recorded in the owner’s activity history.</Text>
    {!!error && <Text accessibilityRole="alert" style={t.text.body}>{error}</Text>}
    <Button label="Open credential" disabled={opening || !purpose.trim()} onPress={() => { void open(pendingName); }} />
    <Button label="Cancel" disabled={opening} onPress={() => setPendingName(null)} />
  </View>;
  if (entry) return <Editor requestedName={!entry.name ? request?.name : undefined} hostId={hostId} initial={entry} done={() => { setEntry(null); void list.refetch(); }} />;
  return <View style={{ gap: t.space.sm }}>
    <Text style={t.text.caption}>This catalogue belongs to the selected host. To use another owner, open the dedicated Env Catalog screen and use Paseo’s header host picker.</Text>
    {list.isPending ? <Text style={t.text.body}>Opening this host’s vault…</Text> : list.data?.available ? <>
      <Text style={t.text.body}>Encrypted on this Paseo host · {list.data.entries.length} {list.data.entries.length === 1 ? "credential" : "credentials"}</Text>
      <Field value={query} onChangeText={v => { setQuery(v); setLimit(10); }} placeholder="Find a credential by name or type" />
      {rows.slice(0, limit).map(row => <Button key={row.name} label={row.name + " · " + row.kind} disabled={opening} onPress={() => { setPurpose(""); setPendingName(row.name); }} />)}
      {!rows.length && <Text style={t.text.body}>{list.data.entries.length ? "No matching credentials." : "No credentials saved on this host."}</Text>}
      {rows.length > limit && <Button label="Show more" onPress={() => setLimit(limit + 10)} />}
      <Button label="Add credential" disabled={opening} onPress={() => setEntry(blank("secret"))} />
    </> : <Text style={t.text.body}>This host could not open its encrypted vault.</Text>}
    {!!error && <Text style={t.text.body}>{error}</Text>}
    <Button label="Refresh catalogue" loading={list.isFetching} onPress={() => { void list.refetch(); }} />
  </View>;
}
