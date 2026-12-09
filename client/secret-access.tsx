import { useRef, useState } from "react";
import { Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useRpc, useSettings } from "@getpaseo/plugin/client";
import { secretsReadiness, secretsSettings } from "../shared/secrets-settings";
import { decideSecretRequest, secretRequests } from "../shared/secret-requests";
import { Button, useTokens } from "./connectors/ui";
import { credentialFieldLabel } from "./connectors/credential-editor";
import { Sheet } from "./feedback";
import { SPACE, TYPE, RADIUS } from "./design";

export function SecretAccess({ hostId, hostLabel, standalone = false }: {hostId: string; hostLabel?: string; standalone?: boolean}) {
  const t = useTokens();
  const prefs = useSettings(secretsSettings);
  const pending = useRpc(secretRequests), decide = useRpc(decideSecretRequest);
  const readReadiness = useRpc(secretsReadiness);
  const enabled = prefs.status === "ready" && prefs.values.enabled === true;
  const readiness = useQuery({
    queryKey: ["daemon-link", hostId, "secret-readiness", prefs.status === "ready" ? prefs.revision : null],
    queryFn: () => readReadiness({}), enabled, staleTime: 30_000, retry: false,
  });
  const unavailable = enabled && (readiness.isError || readiness.data?.ready === false);
  const requests = useQuery({queryKey: ["daemon-link", hostId, "secret-requests"], queryFn: () => pending({}),
    enabled, refetchInterval: enabled ? 4000 : false, retry: false});
  const [manage, setManage] = useState(false), [reviewId, setReviewId] = useState<string | null>(null);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const rows = enabled ? requests.data?.requests ?? [] : [];
  const review = rows.find(row => row.id === reviewId);
  const close = () => { if (!inFlight.current) { setManage(false); setReviewId(null); setError(""); } };
  async function answer(decision: "approve" | "deny") {
    if (!review || inFlight.current || review.expiresAt <= Date.now()) return;
    inFlight.current = true; setBusy(true); setError("");
    try {
      await decide({id:review.id, decision});
      await requests.refetch();
      setReviewId(null);
    } catch { setError("Couldn’t record your decision. Refresh the request and try again."); }
    finally { inFlight.current = false; setBusy(false); }
  }
  const status = prefs.status === "ready" ? enabled ? "On" : "Off" : prefs.status === "loading" ? "Loading…" : "Unavailable";
  const description = requests.isError && enabled ? "Requests unavailable" : rows.length ? `${rows.length} awaiting approval` : unavailable ? "Enabled · MCP unavailable" : enabled && readiness.isPending ? "Checking connection…" : status;
  const colors = {surface: t.color.surface1, border: t.color.border, foreground: t.color.fg};
  const controls = <>
    {standalone && <Text accessibilityLiveRegion="polite" style={t.text.caption}>{description}</Text>}
    <Text style={t.text.body}>New chats on this host can find credentials by name and type. Each value requires a separate approval here.</Text>
    <View style={{alignItems:"flex-start"}}>
      <Button label={enabled ? "Turn off Secrets MCP" : "Turn on Secrets MCP"} disabled={prefs.status !== "ready" || prefs.saving} onPress={async () => {
        if (prefs.status !== "ready") return;
        setError("");
        try { if (!await prefs.save({enabled:!enabled},prefs.revision)) setError("Couldn’t save agent access. Reopen this screen and try again."); }
        catch { setError("Couldn’t save agent access. Check this host’s connection."); }
      }} />
    </View>
    {unavailable && <View style={{gap:SPACE.xs,alignItems:"flex-start"}}>
      <Text style={t.text.body}>Paseo couldn’t start the Secrets MCP on this host. Check the Superpowers install in Settings → Plugins.</Text>
      <Button label="Check again" disabled={readiness.isFetching} onPress={() => void readiness.refetch()} />
    </View>}
    {enabled && <Text accessibilityRole="header" style={{...TYPE.section,color:t.color.fg}}>Pending requests</Text>}
    {enabled && !rows.length && <Text style={t.text.caption}>{requests.isError ? "Couldn’t load requests. Reopen this screen to retry." : requests.isPending ? "Loading requests…" : "No requests pending."}</Text>}
    {rows.map(row => <View key={row.id} style={{flexDirection:"row",alignItems:"center",gap:SPACE.row,borderTopWidth:1,borderColor:t.color.border,paddingVertical:SPACE.sm}}>
      <View style={{flex:1,minWidth:0}}><Text selectable style={t.text.mono}>{row.name} · {credentialFieldLabel(row.field)}</Text><Text numberOfLines={2} style={t.text.caption}>{row.purpose}</Text></View>
      <Button label="Review" onPress={() => {setError("");setReviewId(row.id);}} />
    </View>)}
  </>;
  const errorMessage = error ? <Text accessibilityRole="alert" style={{...t.text.body,color:t.color.danger}}>{error}</Text> : null;
  return <View style={{ gap: SPACE.row }}>
    {standalone ? <>{controls}{!reviewId && errorMessage}</> : <View style={{flexDirection:"row", alignItems:"center", gap:SPACE.row, borderWidth:1, borderColor:t.color.border,
      borderRadius:RADIUS.control, paddingHorizontal:SPACE.row, paddingVertical:SPACE.xs}}>
      <View style={{flex:1, minWidth:0}}>
        <Text style={{...TYPE.item, color:t.color.fg}}>Agent access</Text>
        <Text accessibilityLiveRegion="polite" style={t.text.caption}>{description}</Text>
      </View>
      <Button label={rows.length ? "Review requests" : "Manage access"} variant="ghost" onPress={() => {setError("");setManage(true);}} />
    </View>}
    <Sheet open={standalone ? Boolean(reviewId) : manage} title={reviewId ? "Release one credential field?" : "Agent access"} colors={colors}
      contentContainerStyle={{padding: SPACE.card, gap: SPACE.row}} onClose={close} busy={busy} fallbackCloseLabel="Close agent access">
      {reviewId ? review ? <>
        <Text selectable style={t.text.mono}>{review.name} · {credentialFieldLabel(review.field)}</Text>
        <Text selectable style={t.text.body}>{review.purpose}</Text>
        <Text style={t.text.caption}>{review.origin} · {hostLabel ?? hostId} · Expires {new Date(review.expiresAt).toLocaleTimeString()}</Text>
        <Text style={t.text.body}>Approving once lets the requesting agent retrieve this field. The value can appear in its transcript.</Text>
        <View style={{flexDirection:"row",flexWrap:"wrap",gap:SPACE.sm}}>
          <Button label="Deny request" disabled={busy} onPress={() => void answer("deny")} />
          <Button label="Approve once" variant="primary" disabled={busy || review.expiresAt <= Date.now()} onPress={() => void answer("approve")} />
        </View>
      </> : <>
        <Text style={t.text.body}>This request is no longer pending.</Text>
        <Button label="Back to requests" onPress={() => {setReviewId(null);setError("");}} />
      </> : controls}
      {errorMessage}
    </Sheet>
  </View>;
}
