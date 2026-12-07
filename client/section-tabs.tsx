import React from "react";
import { Pressable, Text, View } from "react-native";
import { RADIUS, SPACE, TYPE } from "./design";
import { HostIcon } from "./kit";

export type SectionTab<Id extends string> = { id: Id; label: string; icon: string };
type Colors = { fg: string; muted: string; accent: string; surface2: string };

export function SectionTabs<Id extends string>({ tabs, active, onSelect, name, compact, colors }: {
  tabs: readonly SectionTab<Id>[]; active: Id; onSelect(id: Id): void;
  name: string; compact: boolean; colors: Colors;
}) {
  return <View accessibilityRole="tablist" accessibilityLabel={name}
    style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE.xs, alignItems: "center", borderBottomWidth: 1, borderBottomColor: colors.surface2, paddingBottom: SPACE.xs }}>
    {tabs.map(({ id, label, icon }) => {
      const selected = id === active;
      const color = selected ? colors.fg : colors.muted;
      return <Pressable key={id} accessibilityRole="tab" accessibilityLabel={label}
        accessibilityState={{ selected }} aria-selected={selected} onPress={() => onSelect(id)}
        style={({ pressed }) => ({ minHeight: 44, maxWidth: "100%", justifyContent: "center", borderBottomWidth: 2, borderBottomColor: selected ? colors.accent : "transparent", borderRadius: RADIUS.control, backgroundColor: selected || pressed ? colors.surface2 : "transparent" })}>
        <View style={{ borderRadius: RADIUS.control, flexDirection: "row", alignItems: "center", gap: SPACE.sm,
          paddingVertical: SPACE.sm, paddingHorizontal: compact ? SPACE.sm : SPACE.row }}>
          {!compact && HostIcon ? <HostIcon name={icon} size={16} color={selected ? colors.accent : color} /> : null}
          <Text style={{ ...TYPE.secondary, color, flexShrink: 1, fontWeight: selected ? "600" : "400" }}>{label}</Text>
        </View>
      </Pressable>;
    })}
  </View>;
}
