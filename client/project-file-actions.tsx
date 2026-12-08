import { useRef, useState } from "react";
import { Modal, ScrollView, Text, TextInput, View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { Button, Meta, SPACE, TYPE } from "./kit";
import { projectChange } from "../shared/project-browser";

export function FileActions({
  theme,
  projectId,
  path,
  text,
  revision,
  openNative,
  changed,
}: {
  theme: PluginTheme;
  projectId: string;
  path: string;
  text: string | null;
  revision?: string;
  openNative?: () => void;
  changed(removed: boolean, backup?: string): void;
}) {
  const change = useRpc(projectChange);
  const [form, setForm] = useState<{
    mode: "edit" | "remove";
    revision: string;
  } | null>(null);
  const [draft, setDraft] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const pending = useRef(false);
  function start(mode: "edit" | "remove") {
    if (!revision) return;
    setForm({ mode, revision });
    setDraft(text ?? "");
    setError("");
  }
  function cancel() {
    if (!pending.current) setForm(null);
  }
  async function submit() {
    if (!form || pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const removed = form.mode === "remove";
      const result = await change({
        projectId,
        path,
        expected: form.revision,
        change: removed
          ? { kind: "remove", confirmedPath: path }
          : { kind: "save", text: draft },
      });
      setForm(null);
      changed(removed, result.backup);
    } catch (e) {
      setError(e instanceof Error ? e.message : "File change failed.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <View style={{ gap: SPACE.sm }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE.sm }}>
        {openNative && (
          <Button
            theme={theme}
            label="Open in Paseo"
            icon="ExternalLink"
            onPress={openNative}
          />
        )}
        {revision && text !== null && (
          <Button
            theme={theme}
            label="Edit"
            icon="Pencil"
            onPress={() => start("edit")}
          />
        )}
        {revision && (
          <Button
            theme={theme}
            label="Delete…"
            danger
            onPress={() => start("remove")}
          />
        )}
      </View>
      {form && (
        <Modal visible transparent onRequestClose={cancel}>
          <View
            style={{
              flex: 1,
              justifyContent: "center",
              padding: SPACE.md,
              backgroundColor: "#0008",
            }}
          >
            <View
              accessibilityViewIsModal
              style={{
                maxWidth: 720,
                width: "100%",
                maxHeight: "90%",
                alignSelf: "center",
                padding: SPACE.md,
                gap: SPACE.sm,
                backgroundColor: theme.colors.surface0,
                borderRadius: 10,
              }}
            >
              <Text
                accessibilityRole="header"
                style={{ ...TYPE.section, color: theme.colors.foreground }}
              >
                {form.mode === "edit" ? "Edit file" : "Delete this file?"}
              </Text>
              <Text
                selectable
                style={{
                  ...TYPE.secondary,
                  color: theme.colors.foregroundMuted,
                }}
              >
                {path}
              </Text>
              {form.mode === "edit" ? (
                <ScrollView keyboardShouldPersistTaps="handled">
                  <TextInput
                    accessibilityLabel="File contents"
                    multiline
                    autoCapitalize="none"
                    autoCorrect={false}
                    value={draft}
                    onChangeText={setDraft}
                    editable={!busy}
                    style={{
                      fontFamily: "monospace",
                      fontSize: 13,
                      minHeight: 160,
                      textAlignVertical: "top",
                      color: theme.colors.foreground,
                    }}
                  />
                </ScrollView>
              ) : (
                <Meta theme={theme}>
                  The file will be removed from this path. A recoverable copy
                  stays beside it in .memories-backup.
                </Meta>
              )}
              {!!error && (
                <Text
                  accessibilityRole="alert"
                  style={{ ...TYPE.body, color: theme.colors.statusDanger }}
                >
                  {error}
                </Text>
              )}
              <View style={{ flexDirection: "row", gap: SPACE.sm }}>
                <Button
                  theme={theme}
                  label="Cancel"
                  disabled={busy}
                  onPress={cancel}
                />
                <Button
                  theme={theme}
                  label={form.mode === "edit" ? "Save" : "Delete file"}
                  danger={form.mode === "remove"}
                  primary={form.mode === "edit"}
                  busy={busy}
                  disabled={form.mode === "edit" && draft === text}
                  onPress={() => void submit()}
                />
              </View>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}
