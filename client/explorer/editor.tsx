import { MarkdownPreview, isMarkdown } from "./markdown-preview";
import { useEffect, useRef, useState } from "react";
import { Image, ScrollView, Text, TextInput, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRpc } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { projectChange, projectFile } from "../../shared/project-browser";
import { Meta, SPACE } from "../kit";
import { ProjectRetry } from "../project-row";
import { ExplorerAction as Button } from "./chrome";
import { Sheet } from "../feedback";

export function ExplorerEditor({ theme, projectId, path, base, active, changed, openNative, onStatus, autoEdit, disabled = false, compact = false }: {
  theme: PluginTheme; projectId: string; path: string; base: string[]; active: boolean; autoEdit?: boolean; compact?: boolean; disabled?: boolean;
  changed(removed: boolean, backup?: string): void; onStatus(path: string, dirty: boolean, busy: boolean): void; openNative?: () => void;
}) {
  const read = useRpc(projectFile), change = useRpc(projectChange), cache = useQueryClient();
  const preview = useQuery({ queryKey: [...base, "preview", path], queryFn: () => read({ projectId, path }), enabled: active });
  const [edit, setEdit] = useState<{ expected: string; original: string; draft: string } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const pending = useRef(false), beganAutoEdit = useRef(false);
  useEffect(() => {
    const file = preview.data;
    if (autoEdit && !beganAutoEdit.current && file?.revision && file.text !== null && !file.truncated) {
      beganAutoEdit.current = true;
      setEdit({ expected: file.revision, original: file.text, draft: file.text });
    }
  }, [autoEdit, preview.data]);
  const dirty = !!edit && edit.draft !== edit.original;
  useEffect(() => { onStatus(path, dirty, busy); }, [path, dirty, busy, onStatus]);
  async function submit(remove: boolean) {
    const expected = remove ? deleting : edit?.expected;
    if (disabled || !expected || pending.current) return;
    pending.current = true; setBusy(true); setError("");
    try {
      const result = await change({ projectId, path, expected,
        change: remove ? { kind: "remove", confirmedPath: path } : { kind: "save", text: edit!.draft } });
      setEdit(null); setDeleting(null);
      void cache.invalidateQueries({ queryKey: base });
      changed(remove, result.backup);
    } catch (e) { setError(e instanceof Error ? e.message : "File change failed."); }
    finally { pending.current = false; setBusy(false); }
  }
  const [source, setSource] = useState(false);
  const file = preview.data;
  return <View style={{ flex: 1, minHeight: 0, display: active ? "flex" : "none", gap: 0 }}>
    <Text selectable numberOfLines={2} style={{ fontSize: 12, lineHeight: 24, paddingHorizontal: 8, color: theme.colors.foregroundMuted }}>{path}</Text>
    {preview.isError ? <ProjectRetry theme={theme} label="Couldn’t open this file." retry={() => void preview.refetch()} /> : !file ? <Meta theme={theme}>Loading file…</Meta> : <>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE.sm }}>
        {edit ? <>
          <Button compact={compact} theme={theme} label="Save" primary busy={busy} disabled={disabled || edit.original === edit.draft || edit.draft.length > 65536} onPress={() => void submit(false)} />
          <Button compact={compact} theme={theme} label="Discard changes" disabled={disabled || busy} onPress={() => { setEdit(null); setError(""); }} />
          <Meta theme={theme}>{edit.original !== edit.draft ? "Unsaved changes" : "No changes"}</Meta>
        </> : <>
          {isMarkdown(path) && file.text !== null && <Button compact={compact} theme={theme} label={source ? "Preview" : "Source"} onPress={() => setSource(!source)} />}
          {file.revision && file.text !== null && !file.truncated && <Button compact={compact} theme={theme} label="Edit" disabled={disabled} icon="Pencil" onPress={() => { setEdit({ expected: file.revision!, original: file.text!, draft: file.text! }); setError(""); }} />}
          {file.revision && <Button compact={compact} theme={theme} label="Delete…" disabled={disabled} danger onPress={() => { setDeleting(file.revision!); setError(""); }} />}
          {openNative && <Button compact={compact} theme={theme} label="Open in workspace" icon="ExternalLink" onPress={openNative} />}
        </>}
      </View>
      {!!error && !deleting && <Text accessibilityRole="alert" style={{ color: theme.colors.statusDanger }}>{error}</Text>}
      {edit ? <TextInput accessibilityLabel={`Edit ${path}`} multiline autoCapitalize="none" autoCorrect={false} editable={!disabled && !busy}
        value={edit.draft} onChangeText={draft => { if (!disabled) setEdit(previous => previous && { ...previous, draft }); }}
        style={{ flex: 1, minHeight: 200, paddingHorizontal: 8, fontFamily: "monospace", fontSize: 13, lineHeight: 18, textAlignVertical: "top", color: theme.colors.foreground }} /> :
        <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 8 }}>
          {file.image ? <Image accessibilityLabel={path} source={{ uri: file.image }} resizeMode="contain" style={{ width: "100%", height: 300 }} /> :
            file.text === null ? <Meta theme={theme}>{file.message}</Meta> :
              isMarkdown(path) && !source ? <MarkdownPreview theme={theme} text={file.text} /> : <Text selectable style={{ fontFamily: "monospace", fontSize: 13, lineHeight: 18, color: theme.colors.foreground }}>{file.text || "Empty file"}</Text>}
        </ScrollView>}
      <Meta theme={theme}>{file.bytes.toLocaleString()} bytes{file.truncated ? " · First 64 KiB · Read only" : ""}</Meta>
    </>}
    {/* Unmounted when inactive so a delete dialog never floats above a different tab. */}
    {deleting && active && <Sheet open busy={busy} title="Delete this file?" onClose={() => { if (!busy) setDeleting(null); }}
      colors={{ surface: theme.colors.surface0, border: theme.colors.border, foreground: theme.colors.foreground }}>
      <View style={{ padding: SPACE.md, gap: SPACE.sm }}>
        <Text selectable style={{ color: theme.colors.foreground }}>{path}</Text>
        <Meta theme={theme}>The file will be removed from this path. A recoverable copy stays beside it in .memories-backup.</Meta>
        {!!error && <Text accessibilityRole="alert" style={{ color: theme.colors.statusDanger }}>{error}</Text>}
        <View style={{ flexDirection: "row", gap: SPACE.sm }}>
          <Button compact={compact} theme={theme} label="Cancel" disabled={disabled || busy} onPress={() => setDeleting(null)} />
          <Button compact={compact} theme={theme} label="Delete file" disabled={disabled} danger busy={busy} onPress={() => void submit(true)} />
        </View>
      </View>
    </Sheet>}
  </View>;
}
