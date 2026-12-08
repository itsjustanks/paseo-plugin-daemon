import React, { type ReactNode } from "react";
import { Text, View } from "react-native";
import { SPACE, TYPE } from "./kit";

type HeadingProps = {
  title: string;
  colors: { fg: string; muted: string; border: string };
  compact: boolean;
  panel?: boolean;
  caption?: ReactNode;
  statusColor?: string;
  action?: ReactNode;
};

export function PageHeading({ title, colors, compact, panel, caption, statusColor, action }: HeadingProps) {
  const heading = panel || compact ? TYPE.tabTitle : TYPE.page;
  return <View testID="tools-page-heading" style={{
    gap: SPACE.xs, borderBottomWidth: 1, borderColor: colors.border, paddingBottom: compact || panel ? SPACE.row : SPACE.md,
  }}>
    <View style={{ flexDirection: "row", alignItems: "center", minHeight: action ? 44 : heading.lineHeight, gap: SPACE.row }}>
      <Text accessibilityRole="header" aria-level={1} style={{
        flex: 1, minWidth: 0, ...heading, color: colors.fg,
      }}>{title}</Text>
      {action ? <View style={{ maxWidth: "50%", flexShrink: 0 }}>{action}</View> : null}
    </View>
    {caption ? <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE.sm }}>
      {statusColor ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: statusColor }} /> : null}
      <Text style={{ ...TYPE.secondary, color: colors.muted, flexShrink: 1 }}>{caption}</Text>
    </View> : null}
  </View>;
}
