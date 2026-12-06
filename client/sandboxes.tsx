import { useRpc } from "@getpaseo/plugin/client";
import { useMutation, useQuery } from "@tanstack/react-query";
import React, { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { sandboxAccount, sandboxChange, sandboxList, sandboxName, sizes, type SandboxRecord } from "../shared/sandboxes";
import { Button, Card, ConfirmButton, Section, useTokens } from "./ui";

export function SandboxesSection({ hostId }: { hostId: string }) {
  const t = useTokens();
  const list = useRpc(sandboxList), check = useRpc(sandboxAccount), change = useRpc(sandboxChange);
  const machines = useQuery({ queryKey: ["daemon-link", hostId, "modal-machines"], queryFn: () => list({}) });
  const account = useMutation({ mutationFn: () => check({}) });
  const mutation = useMutation({ mutationFn: change, onSettled: () => machines.refetch() });
  const [name, setName] = useState(""), [size, setSize] = useState<SandboxRecord["size"]>("Light");
  const busy = mutation.isPending;
  return <View style={{ gap: t.space.md }}>
    <Text style={t.text.body}>Modal workers use this host’s Modal profile. Creating or resuming starts billed compute. A session runs for up to 24 hours. Pause before expiry to save files.</Text>
    <Button label="Check Modal connection" loading={account.isPending} onPress={() => account.mutate()} />
    {account.data && <Text style={t.text.caption}>{account.data.connected ? "Connected to Modal." : "Modal could not authenticate. Check this host’s Modal profile."}</Text>}
    <Section title="New sandbox">
      <TextInput accessibilityLabel="Sandbox name" placeholder="Sandbox name" autoCapitalize="none" value={name} onChangeText={setName} style={{ ...t.text.body, padding: t.space.sm, borderWidth: 1, borderColor: t.color.border }} />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: t.space.sm }}>
        {(Object.keys(sizes) as (keyof typeof sizes)[]).map(s => <Button key={s} label={s} variant={s === size ? "primary" : "secondary"} onPress={() => setSize(s)} />)}
      </View>
      <Text style={t.text.caption}>{sizes[size].cpu} CPUs · {sizes[size].memoryMiB / 1024} GiB · Node 22 on Debian</Text>
      {sandboxName.safeParse(name).success && !machines.data?.some(s => s.name === name)
        ? <ConfirmButton label="Create sandbox…" confirmLabel="Start billed worker" title="Create this Modal worker?" target={name} text="The worker uses your Modal account. Its cloud identifier appears here once it starts." loading={busy} onConfirm={() => mutation.mutate({ name, size, action: "create" })} />
        : <Text style={t.text.caption}>Choose a unique name using lowercase letters, digits or hyphens. Start with a letter.</Text>}
    </Section>
    {mutation.isError && <Text style={t.text.body}>Modal could not finish the operation. Check the connection and retry the same operation.</Text>}
    {machines.isError && <Button label="Retry sandbox inventory" onPress={() => { void machines.refetch(); }} />}
    {machines.data?.map(s => <Card key={s.name}>
      <Text style={t.text.bodyStrong}>{s.name}</Text><Text style={t.text.caption}>{s.size} · Saved state: {s.phase}</Text>
      {!!s.id && <Text selectable style={t.text.body}>{s.id}</Text>}
      {(s.phase === "running" || s.phase === "pausing") && <ConfirmButton label="Pause…" confirmLabel="Save and pause" title="Pause this worker?" target={s.name} text="Finish active commands first. Tools saves the filesystem to a private Modal image before stopping compute." loading={busy} onConfirm={() => mutation.mutate({ name: s.name, action: "pause" })} />}
      {(s.phase === "paused" || s.phase === "creating") && <ConfirmButton label={s.phase === "paused" ? "Resume…" : "Finish startup…"} confirmLabel="Start billed worker" title="Start this worker?" target={s.name} text="Modal may allocate compute. Tools looks up an existing launch before requesting another." loading={busy} onConfirm={() => mutation.mutate({ name: s.name, action: s.phase === "paused" ? "resume" : "create" })} />}
      <ConfirmButton label="Remove…" confirmLabel="Remove worker and images" title="Remove this sandbox?" target={s.name} text="This stops its compute and permanently deletes all saved filesystem images for this worker." loading={busy} onConfirm={() => mutation.mutate({ name: s.name, action: "remove" })} />
    </Card>)}
  </View>;
}
