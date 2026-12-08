import { useRef, useState } from "react";
import { View, Text } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import {
  attachManagedFolder,
  createManagedFolder,
  folderName,
  managedFolderStatus,
} from "../shared/managed-folders";
import { Button, Card, Field, Meta, SPACE } from "./kit";

export function NewProject({
  theme,
  hostId,
  opened,
  close,
}: {
  theme: PluginTheme;
  hostId: string;
  opened(directory: string): Promise<void>;
  close(): void;
}) {
  const read = useRpc(managedFolderStatus),
    create = useRpc(createManagedFolder),
    attach = useRpc(attachManagedFolder);
  const root = useQuery({
    queryKey: ["machines", hostId, "managed-folders"],
    queryFn: () => read({}),
    retry: false,
  });
  const [name, setName] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const running = useRef(false);
  async function submit(existing: boolean) {
    if (running.current || !root.data) return;
    const checked = folderName.safeParse(name);
    if (!checked.success) {
      setError("Use a single folder name with letters, numbers, dots, hyphens or underscores.");
      return;
    }
    running.current = true;
    setBusy(true);
    setError("");
    try {
      let directory = created;
      if (!directory) {
        const result = await (existing ? attach : create)({
          name: checked.data,
          expectedRoot: root.data.root,
        });
        directory = result.directory;
        setCreated(directory);
        if (!result.workspaceId) {
          setError(
            "Folder created; workspace registration was not confirmed. Use Attach existing folder to recover, or inspect it in Paseo. No files were removed."
          );
          setCreated(null);
          return;
        }
      }
      await opened(directory);
    } catch {
      setError(
        "Could not open the project. Refresh the root and check access. If the folder already exists, use Attach existing folder. After a creation timeout, inspect the folder before retrying."
      );
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return (
    <Card theme={theme} title="New project" icon="FolderPlus">
      <Meta theme={theme}>
        Create a folder under this host’s managed root, or attach an existing folder inside that root.
        Existing files stay in place.
      </Meta>
      <Meta theme={theme} selectable>
        {root.data
          ? root.data.root
          : root.isError
          ? "Projects root unavailable. Refresh to retry."
          : "Reading projects root…"}
      </Meta>
      {busy || created ? (
        <Meta theme={theme}>{name}</Meta>
      ) : (
        <Field
          theme={theme}
          label="Folder name"
          value={name}
          onChangeText={(value) => {
            setName(value);
            setCreated(null);
          }}
          placeholder="my-project"
        />
      )}
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: theme.colors.foreground }}>
          {error}
        </Text>
      )}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE.sm }}>
        <Button
          theme={theme}
          primary
          icon="FolderPlus"
          label={created ? "Retry opening project" : "Create project"}
          busy={busy}
          disabled={!root.data || !name.trim()}
          onPress={() => void submit(false)}
        />
        {!created && (
          <Button
            theme={theme}
            icon="FolderOpen"
            label="Attach existing folder"
            disabled={busy || !root.data || !name.trim()}
            onPress={() => void submit(true)}
          />
        )}
        <Button
          theme={theme}
          icon="RefreshCw"
          label="Refresh root"
          disabled={busy}
          onPress={() => {
            void root.refetch();
          }}
        />
        <Button theme={theme} label="Cancel" disabled={busy} onPress={close} />
      </View>
    </Card>
  );
}
