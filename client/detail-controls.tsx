import { tabActivation } from "./tab-activation";
import React, { useRef, useState, type ReactNode } from "react";
import { Pressable, Text, TextInput, View, type TextStyle } from "react-native";
import { RADIUS, SPACE, TYPE } from "./design";

type Palette = {
  fg: string; muted: string; accent: string; placeholder: string; disabled: string;
  border: string; borderSubtle: string; surface0: string; surface2: string; accentWash: string;
};

export type DetailRowProps = {
  leading?: ReactNode; title: ReactNode; subtitle?: ReactNode; meta?: ReactNode;
  trailing?: ReactNode; expanded?: ReactNode; onPress?: () => void; selected?: boolean; first?: boolean;
};

/** Keep identity together when actions wrap. Actions and expanded editors have their own press targets. */
export function DetailRow({ color, rule, leading, title, subtitle, meta, trailing, expanded, onPress, selected, first }: DetailRowProps & { color: Palette; rule?: string }) {
  const identity = <>
    {leading ? <View>{leading}</View> : null}
    <View style={{ flex: 1, minWidth: 0, gap: SPACE.hair }}>
      {typeof title === "string" ? <Text style={{ ...TYPE.item, color: color.fg }}>{title}</Text> : title}
      {typeof subtitle === "string" ? <Text style={{ ...TYPE.secondary, color: color.muted }}>{subtitle}</Text> : subtitle}
      {meta}
    </View>
  </>;
  const face = { flexDirection: "row", alignItems: "center", flexGrow: 1, flexShrink: 1, flexBasis: 184, maxWidth: "100%", minWidth: 0,
    minHeight: 44, gap: SPACE.sm, paddingVertical: SPACE.xs } as const;
  return <View style={{ minWidth: 0, paddingHorizontal: SPACE.row, paddingVertical: SPACE.sm, gap: SPACE.sm,
    borderTopWidth: first ? 0 : 1, borderTopColor: color.borderSubtle, borderLeftWidth: rule || selected ? 3 : 0,
    borderLeftColor: rule || color.accent, backgroundColor: selected ? color.accentWash : "transparent" }}>
    <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", columnGap: SPACE.row, rowGap: SPACE.xs }}>
      {onPress ? <Pressable accessibilityRole="button" accessibilityState={{ selected: !!selected }} onPress={onPress}
        style={({ pressed }) => [face, { borderRadius: RADIUS.control, backgroundColor: pressed ? color.surface2 : "transparent" }]}>
        {identity}<Text accessible={false} importantForAccessibility="no" style={{ ...TYPE.item, color: color.muted }}>›</Text>
      </Pressable> : <View style={face}>{identity}</View>}
      {trailing ? <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", maxWidth: "100%", minWidth: 0, gap: SPACE.sm }}>{trailing}</View> : null}
    </View>
    {expanded}
  </View>;
}

export type DetailFieldProps = {
  label?: string; value: string; onChangeText(value: string): void; placeholder?: string; multiline?: boolean;
  fullWidth?: boolean; mono?: boolean; minHeight?: number; autoFocus?: boolean; hint?: string; secure?: boolean; clearLabel?: string; maxLength?: number; inputLabel?: string;
};

export function DetailField({ color, monoStyle, label, value, onChangeText, placeholder, multiline, mono, minHeight, autoFocus, hint, secure, clearLabel, maxLength, inputLabel, fullWidth }: DetailFieldProps & { color: Pick<Palette, "fg" | "accent" | "muted" | "placeholder" | "surface0" | "border">; monoStyle?: TextStyle }) {
  const [focused, setFocused] = useState(false);
  const input = useRef<TextInput>(null);
  return <View style={{ width: "100%", minWidth: 0, maxWidth: multiline || fullWidth ? undefined : 640, gap: SPACE.xs }}>
    {label ? <Text style={{ ...TYPE.control, color: color.fg }}>{label}</Text> : null}
    <View style={{ flexDirection: "row", alignItems: "center", borderRadius: RADIUS.control, borderWidth: 1,
      borderColor: focused ? color.accent : color.border, backgroundColor: color.surface0 }}>
      <TextInput ref={input} accessibilityLabel={inputLabel ?? label ?? placeholder} maxLength={maxLength} accessibilityHint={hint} value={value} onChangeText={onChangeText}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} placeholder={placeholder} placeholderTextColor={color.placeholder}
        autoFocus={autoFocus} multiline={multiline} secureTextEntry={secure} autoCapitalize="none" autoCorrect={false} spellCheck={false}
        style={[mono ? [TYPE.mono, monoStyle] : TYPE.body, { minWidth: 0, minHeight: Math.max(44, minHeight ?? (multiline ? 120 : 44)),
          color: color.fg, flex: 1,
          textAlignVertical: multiline ? "top" : "center", borderRadius: RADIUS.control, paddingVertical: SPACE.sm, paddingHorizontal: SPACE.row }]} />
      {clearLabel && value.length > 0 &&
        <Pressable accessibilityRole="button" accessibilityLabel={clearLabel}
          onPress={() => { onChangeText(""); input.current?.focus(); }}
          style={({ pressed }) => ({ minHeight: 44, minWidth: 44, justifyContent: "center", paddingHorizontal: SPACE.sm, opacity: pressed ? 0.65 : 1 })}>
          <Text style={{ ...TYPE.control, color: color.accent }}>Clear</Text>
        </Pressable>}
    </View>
    {hint ? <Text style={{ ...TYPE.small, color: color.muted }}>{hint}</Text> : null}
  </View>;
}

export type ChoiceProps<T extends string> = { options: Array<{ value: T; label: string; disabled?: boolean }>; value: T; onChange: (value: T) => void };
export function DetailChoices<T extends string>({ options, value, onChange, color }: ChoiceProps<T> & { color: Palette }) {
  return <View accessibilityRole="tablist" style={{ flexDirection: "row", flexWrap: "wrap", alignSelf: "flex-start", maxWidth: "100%",
    minWidth: 0, padding: SPACE.hair, backgroundColor: color.surface2, borderRadius: RADIUS.control }}>
    {options.map(option => {
      const selected = option.value === value;
      return <Pressable key={option.value} accessibilityRole="tab" accessibilityState={{ selected, disabled: !!option.disabled }}
        aria-selected={selected} disabled={option.disabled} {...(option.disabled ? {} : tabActivation(() => onChange(option.value)))}
        style={({ pressed }) => ({ maxWidth: "100%", minHeight: 44, paddingVertical: SPACE.xs, paddingHorizontal: SPACE.row, justifyContent: "center",
          borderWidth: 1, borderColor: selected ? color.border : "transparent", borderRadius: RADIUS.control,
          backgroundColor: selected || pressed ? color.surface0 : "transparent" })}>
        <Text style={{ ...TYPE.control, textAlign: "center", color: option.disabled ? color.disabled : selected ? color.fg : color.muted }}>{option.label}</Text>
      </Pressable>;
    })}
  </View>;
}
