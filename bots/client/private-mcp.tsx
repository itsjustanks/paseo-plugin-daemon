import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { SettingsSwitch } from "@getpaseo/plugin/client/ui";
import { View } from "react-native";
import type { McpChange, McpEntry, McpServer } from "../shared/private-mcp";
import { AgentSelect } from "./bot-agent-settings";
import { assistantErrorKey, type AssistantData } from "./data";
import { ActionBar, Button, ConfirmDelete, Field, ModalLoading, ModalState, ModalText, Muted, Status, wrapRow, type Theme } from "./ui";

const transports = { http: "mcpHttp", stdio: "mcpStdio" } as const;
const statusKeys = { pending: "mcpPending", applied: "mcpApplied", failed: "mcpReopenFailed", unsupported: "mcpUnsupported" } as const;
const initial = { name: "", enabled: true, type: "http" as const, url: "", command: "", args: "" };
const columnGap = 10;
const groupPadding = 16;
// AgentSelect uses 8 px padding, 1 px borders, an 8 px gap and a 13 px chevron.
const selectChromeWidth = 2 * (8 + 1) + 8 + 13;

export function McpSettings({ theme, data, id, hostId, hasChat }: {
  theme: Theme; data: AssistantData; id: string; hostId?: string; hasChat: boolean;
}) {
  const { t } = data;
  const query = useQuery({
    queryKey: ["assistants", id, "mcp", hostId],
    queryFn: () => data.call({ op: "mcp", id, hostId, change: { action: "list" } }),
    retry: false,
  });
  const [entry, setEntry] = useState<McpEntry | null>();
  const [form, setForm] = useState({ ...initial, type: initial.type as McpServer["connection"]["type"] });
  const [error, setError] = useState<ReturnType<typeof assistantErrorKey>>();
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [transportOpen, setTransportOpen] = useState(false);
  const [formWidth, setFormWidth] = useState(0);
  const [httpLabelWidth, setHttpLabelWidth] = useState(0);
  const servers = query.data?.mcpServers ?? [];
  const state = query.data?.mcpStatus;

  function open(item: McpEntry | null) {
    setEntry(item);
    setError(undefined);
    setDeleting(false);
    setTransportOpen(false);
    if (!item) setForm(initial);
    else {
      const { name, enabled, connection } = item;
      setForm({ ...initial, name, enabled, type: connection.type, ...(connection.type === "http"
        ? { url: connection.url } : { command: connection.command, args: connection.args.length ? JSON.stringify(connection.args) : "" }) });
    }
  }

  async function change(change: McpChange | { action: "reopen" }) {
    setBusy(true);
    setError(undefined);
    try {
      await data.call({ op: "mcp", id, hostId, change });
      setEntry(undefined);
      setDeleting(false);
    } catch (error) {
      setError(assistantErrorKey(error instanceof Error ? error.message : ""));
    } finally {
      await query.refetch();
      setBusy(false);
    }
  }

  function save() {
    let args: string[] = [];
    if (form.type === "stdio" && form.args.trim()) {
      try {
        const value: unknown = JSON.parse(form.args);
        if (!Array.isArray(value) || value.some((arg) => typeof arg !== "string")) throw new Error();
        args = value;
      } catch {
        setError("mcpArgsHint");
        return;
      }
    }
    const server: McpServer = {
      name: form.name, enabled: form.enabled,
      connection: form.type === "http" ? { type: "http", url: form.url } : { type: "stdio", command: form.command, args },
    };
    if (!server.name.trim() || (form.type === "http" ? !form.url.trim() : !form.command.trim())) {
      setError("mcpInvalid");
      return;
    }
    void change(entry ? { action: "edit", id: entry.id, version: entry.version, patch: server } : { action: "create", server });
  }

  if (!query.data) {
    if (!query.isError) return <ModalLoading theme={theme} label={t("loading")} />;
    return <ModalState theme={theme} text={data.label(query.error)} icon="CircleAlert" error>
      <Button theme={theme} label={t("retry")} onPress={() => void query.refetch()} />
    </ModalState>;
  }
  if (entry && deleting) return <ConfirmDelete theme={theme} data={{ t, error: error ? t(error) : "", pending: busy }}
    title={t("mcpDeleteTitle")} description={entry.name} onCancel={() => { setDeleting(false); setError(undefined); }}
    onDelete={() => void change({ action: "delete", id: entry.id, version: entry.version })} />;
  if (entry !== undefined) {
    const narrow = !httpLabelWidth ||
      formWidth < 2 * (groupPadding + Math.ceil(httpLabelWidth) + selectChromeWidth) + columnGap;
    const transportLabel = t("mcpTransport");
    const choices = (["http", "stdio"] as const).map((value) => ({ value, label: t(transports[value]) }));
    const patch = (value: Partial<typeof form>) => { setForm((previous) => ({ ...previous, ...value })); setError(undefined); };
    const fieldError = (key: typeof error) => error && error === key ? t(error) : undefined;
    const connectionField = form.type === "http" ? "mcpUrlHint" : "mcpCommandHint";
    return <View style={{ gap: 16 }}>
      <ModalText theme={theme} strong size="title">{t(entry ? "mcpEdit" : "mcpAdd")}</ModalText>
      <View onLayout={({ nativeEvent }) => setFormWidth(nativeEvent.layout.width)}
        style={{ gap: 12, padding: narrow ? 12 : groupPadding, borderRadius: 8, backgroundColor: theme.colors.surface2 }}>
        <View aria-hidden importantForAccessibility="no-hide-descendants" pointerEvents="none"
          style={{ position: "absolute", left: 0, right: 0, flexDirection: "row", opacity: 0 }}>
          <View style={{ flexShrink: 0 }} onLayout={({ nativeEvent }) => setHttpLabelWidth(nativeEvent.layout.width)}>
            <ModalText theme={theme} numberOfLines={1}>{t("mcpHttp")}</ModalText>
          </View>
        </View>
        <View style={{ flexDirection: narrow ? "column" : "row", gap: narrow ? 12 : columnGap }}>
          <View style={narrow ? undefined : { flex: 1, minWidth: 0 }}><Field theme={theme} label={t("name")}
            value={form.name} placeholder={t("mcpNamePlaceholder")} onChangeText={(name) => patch({ name })}
            maxLength={80} editable={!busy} autoFocus /></View>
          <View style={{ ...(narrow ? {} : { flex: 1 }), minWidth: 0, gap: 8 }}>
            <ModalText theme={theme} strong size="caption">{transportLabel}</ModalText>
            <AgentSelect key={narrow ? "column" : "row"} theme={theme} fillHeight={!narrow}
              field={{ key: "transport", label: transportLabel, value: form.type, choices,
              disabled: busy, change: (type) => patch({ type }) }}
              expanded={transportOpen} onToggle={() => setTransportOpen((open) => !open)}
              onClose={() => setTransportOpen(false)} />
          </View>
        </View>
        {form.type === "http" ? <Field theme={theme} label={t("mcpUrl")} value={form.url}
          placeholder="https://example.com/mcp" onChangeText={(url) => patch({ url })} keyboardType="url"
          editable={!busy} code error={fieldError("mcpUrlHint")} /> : <Field theme={theme} label={t("mcpCommand")}
          value={form.command} placeholder="/usr/local/bin/mcp-server" onChangeText={(command) => patch({ command })}
          editable={!busy} code error={fieldError("mcpCommandHint")} />}
        {error !== connectionField && <Muted theme={theme}>{t(connectionField)}</Muted>}
        {form.type === "stdio" && <>
          <Field theme={theme} label={t("mcpArgs")} value={form.args} placeholder={'["--mode", "read-only"]'}
            onChangeText={(args) => patch({ args })} editable={!busy} code multiline error={fieldError("mcpArgsHint")} />
          {error !== "mcpArgsHint" && <Muted theme={theme}>{t("mcpArgsHint")}</Muted>}
        </>}
        <SettingsSwitch label={t("mcpEnabled")} value={form.enabled} disabled={busy} onValueChange={(enabled) => patch({ enabled })} />
      </View>
      {error && error !== connectionField && error !== "mcpArgsHint" && <Status theme={theme} text={t(error)} />}
      <ActionBar leading={entry && <Button theme={theme} label={t("remove")} danger quiet disabled={busy}
        onPress={() => { setError(undefined); setDeleting(true); }} />}>
        <Button theme={theme} label={t("cancel")} outline disabled={busy} onPress={() => { setEntry(undefined); setError(undefined); }} />
        <Button theme={theme} label={t("save")} primary busy={busy} onPress={save} />
      </ActionBar>
    </View>;
  }
  const add = <Button theme={theme} label={t("mcpAdd")} icon="Plus" primary disabled={busy} onPress={() => open(null)} />;
  return <View style={{ gap: 16 }}>
    {servers.length ? <>
      <View style={{ ...wrapRow, justifyContent: "space-between" }}>
        <ModalText theme={theme} strong size="title">{t("mcpTitle")}</ModalText>{add}
      </View>
      <View style={{ gap: 8 }}>
        {servers.map((server) => <View key={server.id} style={{ ...wrapRow, padding: 12, borderRadius: 8,
          backgroundColor: theme.colors.surface1, borderWidth: 1, borderColor: theme.colors.border }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <ModalText theme={theme} strong>{server.name}</ModalText>
            <Muted theme={theme}>{t(transports[server.connection.type])} · {t(server.enabled ? "mcpEnabled" : "mcpDisabled")}</Muted>
          </View>
          <Button theme={theme} label={t("edit")} accessibleLabel={t("edit") + " " + server.name} quiet disabled={busy}
            onPress={() => open(server)} />
        </View>)}
      </View>
    </> : <ModalState theme={theme} text={t("mcpEmpty")} icon="Plug">{add}</ModalState>}
    {state && <View style={{ ...wrapRow, alignItems: "center", justifyContent: "space-between" }}>
      <View style={{ flex: 1, minWidth: 160 }}>{state === "failed" || state === "unsupported"
        ? <Status theme={theme} text={t(statusKeys[state])} />
        : <Muted theme={theme}>{t(statusKeys[state])}</Muted>}</View>
      {hasChat && (state === "pending" || state === "failed") && <Button theme={theme} label={t("mcpReopen")}
        outline busy={busy} onPress={() => void change({ action: "reopen" })} />}
    </View>}
    {error && !(state === "failed" && error === "mcpReopenFailed") && <Status theme={theme} text={t(error)} />}
    <Muted theme={theme}>{t("mcpStandaloneScheduleNote")}</Muted>
  </View>;
}
