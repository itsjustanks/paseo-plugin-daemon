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
  return <View style={{ gap: SPACE.row }}>
    <Meta theme={theme}>Add Research, Implementation and Review from this host’s available models. Adds delegation guidance to the host prompt. Run again to refresh managed models.</Meta>
    <Button theme={theme} label="Set up worker profiles" disabled={busy} onPress={async () => {
      setBusy(true);
      try {
        const result = await sync({});
        setNotice(`Added ${result.added} and updated ${result.upgraded} worker profiles.`);
      } catch { setNotice("Could not set up worker profiles. Check the host’s available providers and retry."); }
      finally { setBusy(false); }
    }} />
    {notice ? <Text accessibilityLiveRegion="polite" style={{ ...TYPE.small, color: theme.colors.foregroundMuted }}>{notice}</Text> : null}
  </View>;
}
