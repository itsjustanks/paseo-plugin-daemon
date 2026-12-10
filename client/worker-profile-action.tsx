import React, { useState } from "react";
import { Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { syncWorkerProfiles } from "../shared/profile-routing";
import { Button, Meta, SPACE, TYPE } from "./kit";

export function WorkerProfileAction({ theme }: { theme: PluginTheme }) {
  const sync = useRpc(syncWorkerProfiles);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function apply(enableSpecialists: boolean) {
    setBusy(true);
    try {
      const result = await sync({ enableSpecialists });
      setNotice(`Added ${result.added} and updated ${result.upgraded} worker profiles.`);
    } catch { setNotice("Could not set up worker profiles. Check the host’s available providers and retry."); }
    finally { setBusy(false); }
  }
  return <View style={{ gap: SPACE.row }}>
    <Meta theme={theme}>Optional presets: prefer Haiku for research, Sol for implementation and Sonnet for review. Setup adds delegation guidance; existing host text is preserved.</Meta>
    <Button theme={theme} label="Set up worker profiles" disabled={busy} onPress={() => apply(false)} />
    <Meta theme={theme}>Use high effort for specialist research and engineering where supported. Hosts with Fable and Astra can also route design, orchestration and complex review to those models.</Meta>
    <Button theme={theme} label="Enable specialist profiles" disabled={busy} onPress={() => apply(true)} />
    {notice ? <Text accessibilityLiveRegion="polite" style={{ ...TYPE.small, color: theme.colors.foregroundMuted }}>{notice}</Text> : null}
  </View>;
}
