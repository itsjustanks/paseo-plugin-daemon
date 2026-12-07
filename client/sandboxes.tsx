import { useRpc } from "@getpaseo/plugin/client";
import { useMutation, useQuery } from "@tanstack/react-query";
import React, { useState } from "react";
import { Text, View } from "react-native";
import { sandboxAccount, sandboxChange, sandboxList, sandboxName } from "../shared/sandboxes";
import { modalSetup } from "../shared/modal-setup";
import { ModalAccountForm, ModalPreferencesForm } from "./modal-setup";
import { DetailField } from "./detail-controls";
import { Button, Card, ConfirmButton, Section, useTokens } from "./ui";

export function SandboxesSection({ hostId }: { hostId: string }) {
  const t = useTokens();
  const list = useRpc(sandboxList), check = useRpc(sandboxAccount), change = useRpc(sandboxChange);
  const getSetup = useRpc(modalSetup);
  const setup = useQuery({ queryKey: ["daemon-link", hostId, "modal-setup"], queryFn: () => getSetup({}) });
  const machines = useQuery({ queryKey: ["daemon-link", hostId, "modal-machines"], queryFn: () => list({}), refetchInterval: query => query.state.data?.some(s => s.spec?.idleMinutes && (s.phase === "running" || s.phase === "saving-exit")) ? 60_000 : false });
  const account = useMutation({ mutationFn: () => check({}) });
  const mutation = useMutation({ mutationFn: change, onSettled: () => machines.refetch() });
  const [name, setName] = useState(""), [size, setSize] = useState(""), [image, setImage] = useState("");
  const [panel, setPanel] = useState<"account" | "prefs" | null>(null);
  const prefs = setup.data?.prefs;
  const selected = prefs?.sizes.find(x => x.name === size) ?? prefs?.sizes.find(x => x.name === prefs.defaultSize);
  const imageName = prefs?.images.some(x => x.name === image) ? image : prefs?.defaultImage;
  const busy = mutation.isPending;
  return <View style={{ gap: t.space.md }}>
    <Text style={t.text.body}>Creating or resuming starts billed compute. A session runs for up to 24 hours. Pause before expiry to save files.</Text>
    <Button label="Check Modal connection" loading={account.isPending} onPress={() => account.mutate()} />
    {account.data && <Text style={t.text.caption}>{account.data.connected ? "Connected to Modal." : "Modal could not authenticate. Open Modal account to check the credentials."}</Text>}
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.space.sm }}>
      <Button label="Modal account" disabled={!setup.data} onPress={() => setPanel(panel === "account" ? null : "account")} />
      <Button label="Worker preferences" disabled={!setup.data} onPress={() => setPanel(panel === "prefs" ? null : "prefs")} />
    </View>
    {setup.isError && <Button label="Reload Modal settings" onPress={() => void setup.refetch()} />}
    {panel === "account" && setup.data && <ModalAccountForm revision={setup.data.tokenRevision} refresh={() => { void setup.refetch(); account.reset(); }} />}
    {panel === "prefs" && setup.data && <ModalPreferencesForm setup={setup.data} saved={() => void setup.refetch()} />}
    <Section title="New sandbox">
      <DetailField color={{ ...t.color, placeholder: t.color.muted }} label="Sandbox name" placeholder="build-worker" value={name} onChangeText={setName} />
      <Text style={t.text.bodyStrong}>Size</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.space.sm }}>
        {prefs?.sizes.map(s => <Button key={s.name} label={s.name} variant={s.name === selected?.name ? "primary" : "secondary"} onPress={() => setSize(s.name)} />)}
      </View>
      {selected && <Text style={t.text.caption}>{selected.cpu} CPUs · {selected.memoryMiB} MiB</Text>}
      <Text style={t.text.bodyStrong}>Image</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.space.sm }}>
        {prefs?.images.map(i => <Button key={i.name} label={i.name} variant={i.name === imageName ? "primary" : "secondary"} onPress={() => setImage(i.name)} />)}
      </View>
      {selected && imageName && sandboxName.safeParse(name).success && !machines.data?.some(s => s.name === name)
        ? <ConfirmButton label="Create sandbox…" confirmLabel="Start billed worker" title="Create this Modal worker?" target={name} text="The worker uses your Modal account. Its cloud identifier appears here once it starts." loading={busy} onConfirm={() => mutation.mutate({ name, size: selected.name, image: imageName, action: "create" })} />
        : <Text style={t.text.caption}>Choose a unique name using lowercase letters, digits or hyphens. Start with a letter.</Text>}
    </Section>
    {mutation.isError && <Text style={t.text.body}>Modal could not finish the operation. Check the connection and retry the same operation.</Text>}
    {(machines.isError || !!machines.data?.length) && <Button label="Refresh sandbox inventory" onPress={() => { void machines.refetch(); }} />}
    {machines.data?.map(s => <Card key={s.name}>
      <Text style={t.text.bodyStrong}>{s.name}</Text><Text style={t.text.caption}>{s.size} · Saved state: {s.phase === "saving-exit" ? "Saving filesystem" : s.phase === "snapshot-failed" ? "Recovery unavailable" : s.phase}</Text>
      {!!s.spec?.idleMinutes && <Text style={t.text.caption}>Idle pause after {s.spec.idleMinutes} min</Text>}
      {s.syncUnavailable && <Text style={t.text.caption}>Showing saved state. Refresh to check Modal again.</Text>}
      {s.phase === "saving-exit" && <Text style={t.text.caption}>Compute has stopped. Modal is preparing the filesystem snapshot.</Text>}
      {s.phase === "snapshot-failed" && <Text style={t.text.caption}>Modal could not recover the latest filesystem. Check the worker in Modal before removing it.</Text>}
      {s.phase === "paused" && s.exitImage && <Text style={t.text.caption}>Restore within 30 days of shutdown.</Text>}
      {!!s.id && <Text selectable style={t.text.body}>{s.id}</Text>}
      {(s.phase === "running" || s.phase === "pausing") && <ConfirmButton label="Pause…" confirmLabel="Save and pause" title="Pause this worker?" target={s.name} text="Finish active commands first. Tools saves the filesystem to a private Modal image before stopping compute." loading={busy} onConfirm={() => mutation.mutate({ name: s.name, action: "pause" })} />}
      {(s.phase === "paused" || s.phase === "creating") && <ConfirmButton label={s.phase === "paused" ? "Resume…" : "Finish startup…"} confirmLabel="Start billed worker" title="Start this worker?" target={s.name} text="Modal may allocate compute. Tools looks up an existing launch before requesting another." loading={busy} onConfirm={() => mutation.mutate({ name: s.name, action: s.phase === "paused" ? "resume" : "create" })} />}
      <ConfirmButton label="Remove…" confirmLabel="Remove worker and images" title="Remove this sandbox?" target={s.name} text="This stops its compute and permanently deletes all saved filesystem images for this worker." loading={busy} onConfirm={() => mutation.mutate({ name: s.name, action: "remove" })} />
    </Card>)}
  </View>;
}
