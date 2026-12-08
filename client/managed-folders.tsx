import { settingsRpc } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Text, View } from "react-native";
import { createManagedFolder, managedFolderSettings, managedFolderStatus } from "../shared/managed-folders";
import { DetailField } from "./detail-controls";
import { Button, Card, useTokens } from "./ui";

/** Embed in Machines; parent owns navigation and settings-screen registration. */
export function ManagedFolders({ hostId }: { hostId: string }) {
  const t = useTokens();
  const read = useRpc(managedFolderStatus), create = useRpc(createManagedFolder);
  const settings = settingsRpc(managedFolderSettings.id);
  const readSettings = useRpc(settings.read), writeSettings = useRpc(settings.write);
  const status = useQuery({ queryKey: ["machines", hostId, "managed-folders"], queryFn: () => read({}), retry: false });
  const [name, setName] = useState(""), [root, setRoot] = useState("");
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const color = { ...t.color, placeholder: t.color.muted };
  async function act(action: () => Promise<void>) {
    setBusy(true); setMessage("");
    try { await action(); } catch { setMessage("Could not complete the action. Check the root and folder name; existing folders are never reused."); }
    finally { setBusy(false); }
  }
  return <Card>
    <Text style={t.text.heading}>New content folder</Text>
    <Text style={t.text.body}>Create new content inside the managed projects root. Existing checkouts, worktrees and native chat attachment keep their paths. This applies only to folders created here.</Text>
    <Text selectable style={t.text.caption}>{status.data ? `Destination root: ${status.data.root}` : status.isError ? "Root unavailable. Refresh before creating." : "Reading root…"}</Text>
    <DetailField color={color} label="Projects root (absolute host path; blank restores managed default)" value={root} onChangeText={setRoot} />
    <Button label="Save root" disabled={busy} onPress={() => void act(async () => {
      const current = await readSettings({});
      if (current.status !== "ready") throw Error("Settings unavailable");
      const result = await writeSettings({ revision: current.revision, values: { projectsRoot: root } });
      if (result.status !== "saved") throw Error("Settings changed");
      await status.refetch(); setMessage("Root saved. Review the destination before creating a folder.");
    })} />
    <DetailField color={color} label="New folder name" value={name} onChangeText={setName} />
    <View><Button label="Create folder and workspace" disabled={busy || !status.data || !name.trim()} onPress={() => void act(async () => {
      const result = await create({ name, expectedRoot: status.data!.root });
      setMessage(result.workspaceId ? `Workspace ready: ${result.directory}` : `Folder preserved at ${result.directory}. Workspace registration was not confirmed; inspect it before retrying. Attach it using Paseo’s existing-folder flow.`);
    })} /></View>
    {!!message && <Text accessibilityLiveRegion="polite" style={t.text.caption}>{message}</Text>}
  </Card>;
}
