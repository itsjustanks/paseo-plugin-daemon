import { Pressable, Text, View } from "react-native";
import type { PluginTheme as Theme } from "@getpaseo/plugin";
import { Button, HostIcon, SPACE, TYPE } from "./kit";

export function ProjectRow({
  theme,
  title,
  detail,
  icon,
  press,
  selected,
}: {
  theme: Theme;
  title: string;
  detail?: string;
  icon: string;
  press?(): void;
  selected?: boolean;
}) {
  const c = theme.colors;
  const content = (
    <>
      {HostIcon && <HostIcon name={icon} size={18} color={c.foregroundMuted} />}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text numberOfLines={1} ellipsizeMode="tail" style={{ ...TYPE.item, color: c.foreground }}>
          {title}
        </Text>
        {!!detail && (
          <Text numberOfLines={1} ellipsizeMode="middle" style={{ ...TYPE.secondary, color: c.foregroundMuted }}>
            {detail}
          </Text>
        )}
      </View>
      {press && HostIcon && <HostIcon name="ChevronRight" size={14} color={c.foregroundMuted} />}
    </>
  );
  const style = {
    minHeight: 48,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: SPACE.row,
    paddingVertical: SPACE.sm,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  };
  return press ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ selected }}
      onPress={press}
      style={({ pressed }) => ({ ...style, backgroundColor: pressed || selected ? c.surface2 : "transparent" })}
    >
      {content}
    </Pressable>
  ) : (
    <View style={style}>{content}</View>
  );
}
export function ProjectRetry({ theme, retry, label }: { theme: Theme; retry(): void; label: string }) {
  return (
    <View>
      <Text accessibilityRole="alert" style={{ ...TYPE.body, color: theme.colors.foreground }}>
        {label}
      </Text>
      <Button theme={theme} label="Retry" onPress={retry} />
    </View>
  );
}
