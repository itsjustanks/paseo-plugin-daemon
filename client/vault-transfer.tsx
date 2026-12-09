import type { PluginTheme, RpcOutput } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { useQueryClient } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState } from "react";
import { Text, TextInput, View } from "react-native";
import {
  applyVaultImport, issueVaultExport, MAX_TRANSFER_BYTES, previewVaultExport, previewVaultImport, type TransferFormat,
} from "../shared/vault-transfer";
import { Button, Field, Segmented, Toggle, TokensProvider, useTokens, useUi } from "./connectors/ui";
import { copyToClipboard, Sheet } from "./feedback";
import { canDownload, downloadText } from "./memories/web";

type Props = { hostId: string; hostLabel?: string; theme: PluginTheme; compact: boolean };
type ImportReview = RpcOutput<typeof previewVaultImport>;
type ExportReview = RpcOutput<typeof previewVaultExport>;
type Phase = "paste" | "import-review" | "import-result" | "format" | "export-review" | "export-ready" | "export-result";
type Start = "paste" | "format";

const stepTitle: Record<Phase, string> = {
  paste: "Paste credentials",
  "import-review": "Review import",
  "import-result": "Import complete",
  format: "Choose export format",
  "export-review": "Review export",
  "export-ready": "Export ready",
  "export-result": "Export complete",
};

const formats: { value: TransferFormat; label: string }[] = [
  { value: "json", label: "JSON" }, { value: "env", label: ".env" },
];

function transferError(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : "";
  const known = [
    "The review expired or changed. Review the transfer again.",
    "Add at least one credential.",
    "Duplicate credential names. Use each name once.",
    "The transfer exceeds the 2 MiB limit.",
    "Split the import into batches of up to 1,000 credentials.",
    "This vault exceeds the 1,000-credential transfer limit.",
    "Some credential names require JSON export.",
  ];
  return known.includes(message) || /^Check the (?:\.env(?: near line \d+)?|JSON(?: at entry \d+)?) input\.$/.test(message)
    ? message : fallback;
}

export function VaultTransfer({ theme, compact, hostId, hostLabel }: Props) {
  const tokens = useUi(theme, compact);
  return <TokensProvider value={tokens}>
    <HostTransfer key={hostId} hostId={hostId} hostLabel={hostLabel ?? hostId} />
  </TokensProvider>;
}

function HostTransfer({ hostId, hostLabel }: { hostId: string; hostLabel: string }) {
  const t = useTokens();
  const [start, setStart] = useState<Start | null>(null);
  const importButton = useRef<View>(null), exportButton = useRef<View>(null);
  const restoreTo = useRef<Start | null>(null);
  useLayoutEffect(() => {
    if (start || !restoreTo.current) return;
    const timer = globalThis.setTimeout(() => {
      const button = restoreTo.current === "paste" ? importButton : exportButton;
      restoreTo.current = null;
      button.current?.focus?.();
    }, 0);
    return () => globalThis.clearTimeout(timer);
  }, [start]);

  return <View style={{ gap: t.space.sm }}>
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.space.sm }}>
      <Button buttonRef={importButton} label="Import credentials" onPress={() => setStart("paste")} />
      <Button buttonRef={exportButton} label="Export credentials" onPress={() => setStart("format")} />
    </View>
    {start && <TransferSheet key={start} start={start} hostId={hostId} hostLabel={hostLabel} close={() => {
      restoreTo.current = start;
      setStart(null);
    }} />}
  </View>;
}

function TransferSheet({ start, hostId, hostLabel, close }: { start: Start; hostId: string; hostLabel: string; close: () => void }) {
  const t = useTokens();
  const cache = useQueryClient();
  const importPreview = useRpc(previewVaultImport), importApply = useRpc(applyVaultImport);
  const exportPreview = useRpc(previewVaultExport), exportIssue = useRpc(issueVaultExport);
  const [phase, setPhase] = useState<Phase>(start);
  const [hasDraft, setHasDraft] = useState(false), [showDraft, setShowDraft] = useState(false);
  const [purpose, setPurpose] = useState(""), [format, setFormat] = useState<TransferFormat>("json");
  const [overwrite, setOverwrite] = useState(false), [visible, setVisible] = useState(20);
  const [importReview, setImportReview] = useState<ImportReview | null>(null);
  const [exportReview, setExportReview] = useState<ExportReview | null>(null);
  const [error, setError] = useState(""), [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  // Keep the pasted text and export out of React Query and review state.
  const draft = useRef(""), exported = useRef("");
  const operation = useRef<object | null>(null);
  const stepHeading = useRef<View>(null);
  useLayoutEffect(() => {
    const timer = globalThis.setTimeout(() => stepHeading.current?.focus?.(), 0);
    return () => globalThis.clearTimeout(timer);
  }, [phase]);
  useLayoutEffect(() => () => {
    operation.current = null;
    draft.current = "";
    exported.current = "";
  }, []);

  function dismiss() {
    operation.current = null;
    draft.current = "";
    exported.current = "";
    close();
  }

  async function run<T>(task: () => Promise<T>, accept: (value: T) => void, fallback: string) {
    if (operation.current) return;
    const active = {};
    operation.current = active;
    setBusy(true);
    setError("");
    try {
      const value = await task();
      if (operation.current === active) accept(value);
    } catch (failure) {
      if (operation.current === active) setError(transferError(failure, fallback));
    } finally {
      if (operation.current === active) {
        operation.current = null;
        setBusy(false);
      }
    }
  }

  function reviewImport() {
    if (!draft.current.trim()) return;
    void run(() => importPreview({ hostId, content: draft.current }), review => {
      setImportReview(review);
      setOverwrite(false);
      setShowDraft(false);
      setVisible(20);
      setPhase("import-review");
    }, "Could not review the import. Check the pasted text and try again.");
  }

  function confirmImport() {
    if (!importReview || !draft.current) return;
    void run(async () => {
      const counts = await importApply({
        hostId, content: draft.current, revision: importReview.revision, confirmed: true, overwrite,
      });
      void cache.invalidateQueries({ queryKey: ["daemon-link", hostId, "vault-labels"] });
      void cache.invalidateQueries({ queryKey: ["daemon-link", hostId, "credential-history"] });
      return counts;
    }, ({ added, skipped, overwritten }) => {
      draft.current = "";
      setHasDraft(false);
      setImportReview(null);
      setOverwrite(false);
      setResult(`${added} added · ${skipped} skipped · ${overwritten} overwritten`);
      setPhase("import-result");
    }, "Could not import the credentials. Review the import again.");
  }

  function reviewExport() {
    void run(() => exportPreview({ hostId, format }), review => {
      setExportReview(review);
      setPurpose("");
      setPhase("export-review");
    }, "Could not review the export. Try again.");
  }

  function confirmExport() {
    if (!exportReview?.revision || !purpose.trim()) return;
    const revision = exportReview.revision;
    void run(() => exportIssue({ hostId, format, purpose, revision, confirmed: true }), ({ content }) => {
      exported.current = content;
      setPurpose("");
      setPhase("export-ready");
      void cache.invalidateQueries({ queryKey: ["daemon-link", hostId, "credential-history"] });
    }, "Could not prepare the export. Review it again and check the purpose.");
  }

  function deliver(method: "copy" | "download") {
    if (!exported.current) return;
    void run(async () => {
      const content = exported.current;
      const done = method === "copy"
        ? await copyToClipboard(content, { verbatim: true })
        : downloadText(format === "json" ? "secrets.json" : "secrets.env", content, format === "json" ? "application/json" : "text/plain");
      if (!done) throw Error("Export delivery failed.");
    }, () => {
      exported.current = "";
      setExportReview(null);
      setResult(method === "copy" ? "Export copied to your clipboard." : "Export download started.");
      setPhase("export-result");
    }, method === "copy" ? "Could not copy the export. Try again." : "Could not download the export. Try again.");
  }

  const buttons = { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm } as const;
  const existing = importReview?.entries.filter(row => row.existing).length ?? 0;

  return <Sheet title={start === "paste" ? "Import credentials" : "Export credentials"} open onClose={dismiss}
      colors={{ surface: t.color.surface1, border: t.color.border, foreground: t.color.fg }}
      contentContainerStyle={{ padding: t.space.card, gap: t.space.row }} scrollable>
    <View key={phase} ref={stepHeading} accessibilityRole="header" accessibilityLabel={stepTitle[phase]} tabIndex={-1}>
      <Text style={t.text.heading}>{stepTitle[phase]}</Text>
    </View>
    <Text style={t.text.caption}>{hostLabel}</Text>
    {phase === "paste" && <>
      <Text style={t.text.body}>Paste .env assignments or a JSON export from BB or Paseo.</Text>
      {/* Native secure inputs are single-line. Conceal the multiline draft
          visually and unmount the input entirely for review and results. */}
      <TextInput accessibilityLabel="Paste credential text" multiline
        defaultValue={draft.current} autoCorrect={false} autoCapitalize="none" autoComplete="off" spellCheck={false}
        editable={!busy} placeholder="Paste .env or JSON" placeholderTextColor={t.color.placeholder}
        onChangeText={text => { draft.current = text; setHasDraft(Boolean(text.trim())); setError(""); }}
        cursorColor={t.color.fg} selectionColor={showDraft ? undefined : "transparent"}
        style={{ ...t.text.mono, color: showDraft ? t.color.fg : "transparent", minHeight: 120,
          borderWidth: 1, borderColor: t.color.border, borderRadius: t.radius.sm, padding: t.space.row, textAlignVertical: "top" }} />
      <View style={buttons}>
        <Button label={showDraft ? "Hide pasted text" : "Show pasted text"} variant="ghost" disabled={busy} onPress={() => setShowDraft(!showDraft)} />
        <Button label="Review import" variant="primary" disabled={!hasDraft} loading={busy} onPress={reviewImport} />
      </View>
    </>}
    {phase === "import-review" && importReview && <>
      <Text style={t.text.body}>{importReview.entries.length - existing} new · {existing} already in this vault</Text>
      {!!existing && <View style={{ flexDirection: "row", alignItems: "center", gap: t.space.sm }}>
        <Text style={[t.text.body, { flex: 1 }]}>Overwrite existing credentials</Text>
        <Toggle label="Overwrite existing credentials" value={overwrite} disabled={busy} onChange={setOverwrite} />
      </View>}
      {importReview.entries.slice(0, visible).map(row => <Text key={row.name} style={t.text.caption}>
        {row.name} · {row.kind} · {row.existing ? overwrite ? "Overwrite" : "Skip" : "Add"}
      </Text>)}
      {visible < importReview.entries.length && <Button label="Show more credentials" variant="ghost" onPress={() => setVisible(visible + 20)} />}
      <View style={buttons}>
        <Button label="Edit pasted text" variant="ghost" disabled={busy} onPress={() => {
          setImportReview(null); setOverwrite(false); setError(""); setPhase("paste");
        }} />
        {!!error && <Button label="Review import again" disabled={busy} onPress={reviewImport} />}
        <Button label={overwrite ? "Confirm overwrite and import" : "Confirm import"}
          variant={overwrite ? "danger" : "primary"} loading={busy} onPress={confirmImport} />
      </View>
    </>}
    {phase === "format" && <>
      <Segmented options={formats} value={format} onChange={value => { if (!operation.current) setFormat(value); }} />
      <Text style={t.text.body}>{format === "json"
        ? "JSON preserves account fields, descriptions, services and tags."
        : ".env writes assignments and encodes account fields as JSON strings. Choose JSON to preserve all metadata."}</Text>
      <Button label="Review export" variant="primary" loading={busy} onPress={reviewExport} />
    </>}
    {phase === "export-review" && exportReview && <>
      {exportReview.revision ? <>
        <Text style={t.text.body}>Export all {exportReview.count} {exportReview.count === 1 ? "credential" : "credentials"} as {format === "json" ? "JSON" : ".env"}.</Text>
        <Field label="Export purpose" value={purpose} maxLength={240} onChangeText={setPurpose} />
        <Text style={t.text.caption}>The export contains plaintext credentials. The vault records your purpose in each credential’s activity.</Text>
      </> : <Text style={t.text.body}>This vault has no credentials to export.</Text>}
      <View style={buttons}>
        <Button label="Change export format" variant="ghost" disabled={busy} onPress={() => {
          setPurpose(""); setExportReview(null); setError(""); setPhase("format");
        }} />
        {!!error && <Button label="Review export again" disabled={busy} onPress={reviewExport} />}
        {!!exportReview.revision && <Button label="Confirm plaintext export" variant="primary" loading={busy}
          disabled={!purpose.trim()} onPress={confirmExport} />}
      </View>
    </>}
    {phase === "export-ready" && <>
      <Text style={t.text.body}>Your plaintext export is ready. Copy it to this device’s clipboard or download it where available.</Text>
      <View style={buttons}>
        <Button label="Copy export" variant="primary" disabled={busy} onPress={() => deliver("copy")} />
        {canDownload() && <Button label="Download export" disabled={busy} onPress={() => deliver("download")} />}
      </View>
    </>}
    {!!result && <Text accessibilityLiveRegion="polite" style={t.text.body}>{result}</Text>}
    {!!error && <Text accessibilityRole="alert" style={{ ...t.text.body, color: t.color.danger }}>{error}</Text>}
    <Button label="Close transfer" variant="ghost" onPress={dismiss} />
  </Sheet>;
}
