import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import React, { useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { envCatalogue, issueCredential } from "../../shared/env-catalog";
import { kinds, type Credential, type Kind } from "../../shared/vault-record";
import type { VaultRequest } from "../../shared/vault-access";
import { Button, Field, useTokens } from "./ui";
import { SPACE, TYPE } from "../design";
import { Sheet } from "../feedback";
import { tabActivation } from "../tab-activation";
import * as HostRN from "@getpaseo/plugin/client/react-native";
import { blank, CredentialEditor } from "./credential-editor";

const hostModal = (HostRN as unknown as { Modal?: unknown }).Modal;
const hasNativeModal = typeof hostModal === "function" || (typeof hostModal === "object" && hostModal !== null);
const kindLabel: Record<Kind, string> = { secret: "API key", ssh: "SSH", ftp: "FTP / SFTP", login: "Login" };

type Props = { hostId: string; hostLabel?: string; showHeading?: boolean; request?: VaultRequest };
export function EnvCatalogue(props: Props) {
  return <HostCatalogue key={JSON.stringify([props.hostId, props.request?.name, props.request?.kind, props.request?.purpose])} {...props} />;
}
function HostCatalogue({ hostId, hostLabel, showHeading = false, request }: Props) {
  const t = useTokens(), read = useRpc(envCatalogue), issue = useRpc(issueCredential);
  const [query, setQuery] = useState(""), [kind, setKind] = useState<Kind | "all">("all"), [limit, setLimit] = useState(20);
  const openingRef = useRef(false);
  const [width, setWidth] = useState<number | null>(null);
  const compactRows = t.compact || (width !== null && width < 720);
  const [editingBusy, setEditingBusy] = useState(false);
  const [pendingName, setPendingName] = useState<string | null>(null), [purpose, setPurpose] = useState("");
  const [entry, setEntry] = useState<Credential | null>(() => request ? blank(request.kind) : null), [opening, setOpening] = useState(false), [error,setError] = useState("");
  const list = useQuery({ queryKey: ["daemon-link", hostId, "vault-labels"], queryFn: () => read({}), staleTime: 60_000, retry: false });
  const rows = list.data?.entries.filter(row => (kind === "all" || row.kind === kind) && (row.name + " " + row.kind + " " + kindLabel[row.kind]).toLowerCase().includes(query.trim().toLowerCase())) ?? [];
  const close = () => { if (!openingRef.current && !editingBusy) { setEntry(null); setPendingName(null); setPurpose(""); setError(""); } };
  async function open(name: string) {
    if (!purpose.trim() || openingRef.current) return;
    openingRef.current = true;
    setOpening(true); setError("");
    try { setEntry(await issue({ name, purpose: purpose.trim() })); setPendingName(null); }
    catch { setError("Could not open this credential. Try again."); } finally { openingRef.current = false; setOpening(false); }
  }
  const available = list.data?.available === true;
  return <View onLayout={event => setWidth(event.nativeEvent.layout.width)} style={{ gap: SPACE.card }}>
    <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: SPACE.md, flexWrap: "wrap" }}>
      <View style={{ flex: 1, minWidth: 180, gap: SPACE.sm }}>
        {showHeading && <View style={{ flexDirection: "row", gap: SPACE.sm, alignItems: "center" }}>
          <Text accessibilityRole="header" style={{ ...t.text.heading, fontSize: TYPE.figure.fontSize }}>Env Catalog</Text>
          {available && <Text style={{ ...t.text.caption, backgroundColor: t.color.surface2, paddingHorizontal: SPACE.sm, paddingVertical: SPACE.xs, borderRadius: 20 }}>{list.data?.entries.length}</Text>}
        </View>}
        <Text style={t.text.caption}>{hostLabel ? `Owner: ${hostLabel} · ` : ""}Encrypted credentials on this host.</Text>
      </View>
      <Button label="Add credential" variant="primary" disabled={!available} onPress={() => setEntry(blank("secret"))} />
    </View>
    <View style={{ gap: SPACE.sm }}>
      <Field fullWidth label="Search credentials" value={query} onChangeText={value => { setQuery(value); setLimit(20); }} placeholder="Search by name or type…" />
      <View accessibilityRole="tablist" style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE.sm }}>
        {(["all", ...kinds] as const).map(value => <Pressable key={value} accessibilityRole="tab" accessibilityLabel={value === "all" ? "All credentials" : kindLabel[value]} accessibilityState={{ selected: kind === value }} aria-selected={kind === value} {...tabActivation(() => { setKind(value); setLimit(20); })}
          style={{minHeight:44,justifyContent:"center"}}>
          <View style={{ minHeight: 36, paddingHorizontal: SPACE.row, justifyContent: "center", borderRadius: 6, backgroundColor: kind === value ? t.color.fg : t.color.surface1, borderWidth: 1, borderColor: kind === value ? t.color.fg : t.color.border }}>
          <Text style={{ ...t.text.caption, color: kind === value ? t.color.surface0 : t.color.fg }}>{value === "all" ? "All" : kindLabel[value]}</Text></View>
        </Pressable>)}
      </View>
    </View>
    {list.isPending ? <CatalogueState text="Loading this host’s credentials…" /> : list.isError || !available ? <CatalogueState error text="This host’s encrypted vault is unavailable." /> : !rows.length ? <CatalogueState text={list.data.entries.length ? "No credentials match your search." : "No credentials yet. Add your first API key or account."} /> :
      <View style={{ borderWidth: 1, borderColor: t.color.border, borderRadius: 8, overflow: "hidden", backgroundColor: t.color.surface1 }}>
        {!compactRows && <View style={{ flexDirection: "row", paddingHorizontal: SPACE.md, paddingVertical: SPACE.row, backgroundColor: t.color.surface2, gap: SPACE.section }}>
          <Text style={{ ...t.text.caption, flex: 1 }}>NAME</Text><Text style={{ ...t.text.caption, width: 120 }}>TYPE</Text><Text style={{ ...t.text.caption, width: 140 }}>VALUE</Text><Text style={{ ...t.text.caption, width: 64, textAlign: "right" }}>ACTIONS</Text>
        </View>}
        {rows.slice(0,limit).map((row,index) => <Pressable key={row.name} accessibilityRole="button" accessibilityLabel={row.name + " · " + row.kind} onPress={() => { setPurpose(""); setError(""); setPendingName(row.name); }}
          style={({pressed}) => ({ paddingHorizontal: SPACE.md, paddingVertical: compactRows ? SPACE.md : SPACE.row, borderTopWidth: index > 0 || !compactRows ? 1 : 0, borderColor: t.color.border, gap: compactRows ? SPACE.sm : SPACE.section, flexDirection: compactRows ? "column" : "row", alignItems: compactRows ? "stretch" : "center", backgroundColor: pressed ? t.color.surface2 : t.color.surface1 })}>
          <Text numberOfLines={2} style={{ ...t.text.mono, fontSize: TYPE.body.fontSize, fontWeight: "600", flex: compactRows ? undefined : 1 }}>{row.name}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE.section }}>
            <Text style={{ ...t.text.caption, width: compactRows ? undefined : 120 }}>{kindLabel[row.kind]}</Text>
            <Text accessibilityLabel="Credential hidden" style={{ ...t.text.mono, color: t.color.muted, width: compactRows ? undefined : 140 }}>••••••••</Text>
            <Text style={{ ...t.text.caption, width: 64, textAlign: "right" }}>Open</Text>
          </View>
        </Pressable>)}
      </View>}
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SPACE.row }}>
      <Text style={t.text.caption}>{available ? `${Math.min(rows.length,limit)} of ${rows.length} ${rows.length === 1 ? "credential" : "credentials"}` : ""}</Text>
      <View style={{ flexDirection: "row", gap: SPACE.sm }}>
        {rows.length > limit && <Button label="Show more" variant="ghost" onPress={() => setLimit(limit + 20)} />}
        <Button label="Refresh catalogue" variant="ghost" loading={list.isFetching} onPress={() => { void list.refetch(); }} />
      </View>
    </View>
    <Sheet title={pendingName ? "Open credential" : entry?.name ? "Edit credential" : "Add credential"}
      open={Boolean(pendingName || entry)} busy={opening || editingBusy} onClose={close}
      colors={{ surface: t.color.surface1, border: t.color.border, foreground: t.color.fg }} contentContainerStyle={{ padding: compactRows ? SPACE.card : SPACE.section, gap: SPACE.card }}>
            {pendingName ? <>
              <Text style={t.text.mono}>{pendingName}</Text>
              <Field label="Purpose" autoFocus maxLength={240} value={purpose} onChangeText={setPurpose} placeholder="What will you use this credential for?" />
              <Text style={t.text.caption}>Only this credential is issued. Your purpose is recorded in the owner’s activity history.</Text>
              {!!error && <Text accessibilityRole="alert" style={{ ...t.text.body, color: t.color.danger }}>{error}</Text>}
              <Button label="Open credential" disabled={opening || !purpose.trim()} loading={opening} onPress={() => { void open(pendingName); }} />
              {!hasNativeModal && <Button label="Cancel" variant="ghost" disabled={opening} onPress={close} />}
            </> : entry ? <CredentialEditor hideClose={hasNativeModal} onBusyChange={setEditingBusy} requestedName={!entry.name ? request?.name : undefined} hostId={hostId} initial={entry} done={() => { setEntry(null); setPendingName(null); setPurpose(""); setError(""); setEditingBusy(false); void list.refetch(); }} /> : null}
    </Sheet>
  </View>;
}
function CatalogueState({ text, error = false }: { text: string; error?: boolean }) {
  const t = useTokens();
  return <View style={{ padding: SPACE.section, borderWidth: 1, borderStyle: "dashed", borderColor: t.color.border, borderRadius: 8 }}><Text accessibilityRole={error ? "alert" : "text"} style={{ ...t.text.body, textAlign: "center", color: error ? t.color.danger : t.color.muted }}>{text}</Text></View>;
}
