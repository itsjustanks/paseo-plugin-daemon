import type { ComponentType } from "react";
import * as sdk from "@getpaseo/plugin/client";
import * as ui from "@getpaseo/plugin/client/ui";
import { listPeers } from "../shared/cross-daemon/cross-daemon.shared";
import { useCrossDaemonHosts } from "./cross-daemon/hosts.client";
import { modalChoices } from "../shared/modal-setup";
import { machineKey, machineWorkspaces, readMachine, type MachineTarget, type ModalTarget } from "../shared/thread-machine";

// These native composer controls postdate Tools' minimum SDK. Paseo supplies the desktop
// badge, mobile sheet, keyboard navigation, pending state and errors.
type Option = { id: string; label: string; description?: string };
type Control = ComponentType<{ title: string; icon: string; value: Option | null;
  search(event: { query: string }): Promise<Option[]>;
  onSelect(event: { item: Option }): Promise<void> }>;
type Composer = { context: string; agent: { metadata: Record<string, unknown> };
  setMetadata(patch: Record<string, MachineTarget | ModalTarget | null>): Promise<void> };
const { useComposer } = sdk as unknown as { useComposer?: () => Composer };
const { Combobox } = ui as unknown as { Combobox?: Control };
const modal = { id: "@modal", label: "Modal worker", description: "Billed Linux compute for this chat’s commands" };
const useDefault = { id: "@default", label: "Host default" };
const review = { id: "@review", label: "Review chat checkout…", description: "Compare native working folders and revisions with /machine-setup" };
const add = { id: "@add", label: "Add machine…", description: "Connect a computer or configure Modal workers" };
const local = { id: "@local", label: "This machine", description: "Use this chat’s files and local edits in place" };
const copy = { id: "@copy", label: "Copy a project…", description: "Share committed files with a paired computer" };
const matching = (rows: Option[], query: string) => rows.filter(row =>
  (row.label + " " + (row.description ?? "")).toLowerCase().includes(query.trim().toLowerCase()));

function MachinePicker({ openSetup, openCopy, openCheckout }: { openSetup(): void; openCopy?: () => void; openCheckout?: () => void }) {
  const hosts = useCrossDaemonHosts();
  const composer = useComposer!();
  const setup = sdk.useRpc(modalChoices);
  const peers = sdk.useRpc(listPeers);
  const workspaces = sdk.useRpc(machineWorkspaces);
  let selected: MachineTarget | ModalTarget | null = null;
  let value: Option = local;
  try {
    selected = readMachine(composer.agent.metadata);
    if (selected) value = "kind" in selected ? modal : { id: selected.serverId, label: selected.name };
  } catch { value = { id: "invalid", label: "Choose machine again" }; }
  const Picker = Combobox!;
  const save = (target: MachineTarget | ModalTarget | null) => composer.setMetadata({ [machineKey]: target });
  const cloud = selected && "kind" in selected ? selected : null;
  const target = selected && "serverId" in selected ? selected : null;
  return <>
    <Picker title="Machine" icon="Monitor" value={value}
      search={async ({ query }) => {
        // A failed registry read is actionable; do not silently present a local-only list.
        const registered = (await peers({})).peers;
        const ids = new Set(registered.map(peer => peer.serverId));
        const known = (hosts ?? []).filter(host => !ids.has(host.serverId)).map(host => ({
          id: "@register/" + host.serverId, label: host.label,
          description: host.status + " · Review agent access in Machines to register for chat commands",
        }));
        return matching([local, ...registered.map(peer => ({ id: peer.serverId, label: peer.name,
          description: "Choose an existing checkout · Review with /machine-setup" })), ...known, modal,
          ...(openCheckout ? [review] : []), add, ...(openCopy ? [copy] : [])], query);
      }}
      onSelect={async ({ item }) => {
        if (item.id === review.id) return openCheckout?.();
        if (item.id.startsWith("@register/")) return openSetup();
        if (item.id === copy.id) return openCopy?.();
        if (item.id === add.id) return openSetup();
        if (item.id === local.id) return save(null);
        if (item.id === modal.id) return save(cloud ?? { kind: "modal", size: null, image: null });
        if (target?.serverId === item.id) return;
        // An unreachable machine stays selected, so a failed lookup cannot route work locally.
        await save({ serverId: item.id, name: item.label, workspace: null });
      }} />
    {cloud && (["size", "image"] as const).map(key => <Picker key={key} title={key === "size" ? "Worker size" : "Worker image"} icon={key === "size" ? "Cpu" : "Box"}
      value={cloud[key] ? { id: "preset/" + cloud[key], label: cloud[key] } : useDefault}
      search={async ({ query }) => {
        const prefs = await setup({});
        return matching([useDefault, ...(key === "size" ? prefs.sizes.map(s => s.name) : prefs.images).map(name => ({ id: "preset/" + name, label: name }))], query);
      }} onSelect={({ item }) => save({ ...cloud, [key]: item.id === useDefault.id ? null : item.label })} />)}
    {target && <Picker title="Chat checkout" icon="Folder" value={target.workspace
      ? { id: target.workspace.id, label: target.workspace.name } : null}
      search={async ({ query }) => matching((await workspaces({ serverId: target.serverId })).map(row =>
        ({ id: row.id, label: row.name, description: row.directory === "[redacted]" ? row.id : row.directory + " · " + row.id })), query)}
      onSelect={({ item }) => save({ ...target, workspace: { id: item.id, name: item.label } })} />}
  </>;
}

export function registerMachinePicker(client: sdk.PluginClientContext, openSetup: () => void, openCopy?: () => void, openCheckout?: () => void) {
  const modern = client as unknown as { addComposerItem?(item: { id: string; Component: ComponentType }): () => void };
  if (useComposer && Combobox) return modern.addComposerItem?.({ id: "thread-machine", Component: () => <MachinePicker openSetup={openSetup} openCopy={openCopy} openCheckout={openCheckout} /> });
}
