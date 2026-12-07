import type { ComponentType } from "react";
import * as sdk from "@getpaseo/plugin/client";
import * as ui from "@getpaseo/plugin/client/ui";
import { listPeers } from "../shared/cross-daemon/cross-daemon.shared";
import { machineKey, machineWorkspaces, readMachine, type MachineTarget } from "../shared/thread-machine";

// These native composer controls postdate Tools' minimum SDK. Paseo supplies the desktop
// badge, mobile sheet, keyboard navigation, pending state and errors.
type Option = { id: string; label: string; description?: string };
type Control = ComponentType<{ title: string; icon: string; value: Option | null;
  search(event: { query: string }): Promise<Option[]>;
  onSelect(event: { item: Option }): Promise<void> }>;
type Composer = { context: string; agent: { metadata: Record<string, unknown> };
  setMetadata(patch: Record<string, MachineTarget | null>): Promise<void> };
const { useComposer } = sdk as unknown as { useComposer?: () => Composer };
const { Combobox } = ui as unknown as { Combobox?: Control };
const local = { id: "@local", label: "This machine" };
const matching = (rows: Option[], query: string) => rows.filter(row =>
  (row.label + " " + (row.description ?? "")).toLowerCase().includes(query.trim().toLowerCase()));

function MachinePicker() {
  const composer = useComposer!();
  const peers = sdk.useRpc(listPeers);
  const workspaces = sdk.useRpc(machineWorkspaces);
  if (composer.context === "new-workspace") return null;
  let selected: MachineTarget | null = null;
  let value: Option = local;
  try {
    selected = readMachine(composer.agent.metadata);
    if (selected) value = { id: selected.serverId, label: selected.name };
  } catch { value = { id: "invalid", label: "Choose machine again" }; }
  const Picker = Combobox!;
  const save = (target: MachineTarget | null) => composer.setMetadata({ [machineKey]: target });
  const target = selected;
  return <>
    <Picker title="Machine" icon="Monitor" value={value}
      search={async ({ query }) => matching([local, ...(await peers({})).peers.map(peer =>
        ({ id: peer.serverId, label: peer.name }))], query)}
      onSelect={async ({ item }) => {
        if (item.id === local.id) return save(null);
        if (target?.serverId === item.id) return;
        // An unreachable machine stays selected, so a failed lookup cannot route work locally.
        const rows = await workspaces({ serverId: item.id }).catch(() => []);
        const only = rows.length === 1 ? rows[0] : null;
        await save({ serverId: item.id, name: item.label, workspace: only && { id: only.id, name: only.name } });
      }} />
    {target && <Picker title="Remote workspace" icon="Folder" value={target.workspace
      ? { id: target.workspace.id, label: target.workspace.name } : null}
      search={async ({ query }) => matching((await workspaces({ serverId: target.serverId })).map(row =>
        ({ id: row.id, label: row.name, description: row.directory === "[redacted]" ? row.id : row.directory + " · " + row.id })), query)}
      onSelect={({ item }) => save({ ...target, workspace: { id: item.id, name: item.label } })} />}
  </>;
}

export function registerMachinePicker(client: sdk.PluginClientContext) {
  const modern = client as unknown as { addComposerItem?(item: { id: string; Component: typeof MachinePicker }): () => void };
  if (useComposer && Combobox) return modern.addComposerItem?.({ id: "thread-machine", Component: MachinePicker });
}
