import { Pressable, Text } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { HostIcon } from "../kit";

/** Compact explorer chrome; phone controls retain a 44px touch target. */
export function ExplorerAction({ theme, label, icon, iconOnly, compact = false, disabled, busy, onPress, danger, primary }: {
  theme: PluginTheme; label: string; icon?: string; iconOnly?: boolean; compact?: boolean;
  disabled?: boolean; busy?: boolean; onPress(): void; danger?: boolean; primary?: boolean;
}) {
  const inactive = disabled || busy;
  const color = danger ? theme.colors.statusDanger : primary ? theme.colors.accent : theme.colors.foregroundMuted;
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={{ disabled: !!inactive, busy: !!busy }} disabled={inactive}
    onPress={onPress} {...{ onKeyDown: (event: any) => {
      if (event.key === " " && !inactive) { event.preventDefault(); onPress(); }
    } }} style={({ pressed }) => ({ minHeight: compact ? 44 : 28, minWidth: compact ? 44 : 28,
      paddingHorizontal: iconOnly ? 4 : 8, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4,
      opacity: inactive ? 0.5 : 1, backgroundColor: pressed ? theme.colors.surface2 : "transparent" })}>
    {icon && HostIcon && <HostIcon name={icon} size={15} color={color} />}
    {(!iconOnly || !HostIcon) && <Text style={{ color, fontSize: 12, lineHeight: 18 }}>{label}</Text>}
  </Pressable>;
}
