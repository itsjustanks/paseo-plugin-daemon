import type { PluginTheme } from "@getpaseo/plugin";
import React from "react";
import { View } from "react-native";
import { HostIcon, ItemTitle, Meta, SPACE } from "./kit";

export function MachineIdentity({ theme, kind, name, state }: {
  theme: PluginTheme; kind: "computer" | "worker"; name: string; state: string;
}) {
  return <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE.row }}>
    {HostIcon && <View style={{ width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surface2 }}>
      <HostIcon name={kind === "computer" ? "Monitor" : "Box"} size={18} color={theme.colors.foregroundMuted} />
    </View>}
    <View style={{ flex: 1, minWidth: 0 }}><ItemTitle theme={theme}>{name}</ItemTitle><Meta theme={theme}>{state}</Meta></View>
  </View>;
}
