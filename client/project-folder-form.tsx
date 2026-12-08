import { useRef, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { projectCreateFolder } from "../shared/project-browser";
import { Button, SPACE } from "./kit";

export function ProjectFolderForm({ theme, projectId, parent, created, close }: {
  theme: PluginTheme; projectId: string; parent: string; created(path: string): void; close(): void;
}) {
  const create = useRpc(projectCreateFolder);
  const busy = useRef(false);
  const [name, setName] = useState(""), [saving, setSaving] = useState(false), [error, setError] = useState("");
  async function submit() {
    if (busy.current || !name.trim()) return;
    busy.current = true; setSaving(true); setError("");
    try {
      const result = await create({ projectId, path: parent, name: name.trim() });
      created(result.path);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t create the folder.");
    } finally { busy.current = false; setSaving(false); }
  }
  return <View style={{gap:SPACE.sm}}>
    <TextInput autoFocus accessibilityLabel="Folder name" placeholder="Folder name" value={name}
      onChangeText={setName} onSubmitEditing={() => void submit()} editable={!saving} maxLength={255}
      autoCapitalize="none" autoCorrect={false} placeholderTextColor={theme.colors.foregroundMuted}
      style={{minHeight:44, color:theme.colors.foreground, paddingHorizontal:SPACE.sm, borderRadius:8,
        borderWidth:1, borderColor:theme.colors.border}} />
    {!!error && <Text accessibilityRole="alert" style={{color:theme.colors.statusDanger}}>{error}</Text>}
    <View style={{flexDirection:"row",gap:SPACE.sm}}>
      <Button theme={theme} label={saving ? "Creating…" : "Create folder"} onPress={() => void submit()} disabled={saving || !name.trim()} />
      <Button theme={theme} label="Cancel" onPress={close} disabled={saving} />
    </View>
  </View>;
}
