import { createContext, useContext, useId, useState, useSyncExternalStore, type ReactNode, type Ref, type RefObject } from "react";
import type { PluginHostProps } from "@getpaseo/plugin/client";
import { Icon, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { ActivityIndicator, Platform, Pressable, Text, View, type PressableStateCallbackType, type TextInput as NativeTextInput, type TextInputProps, type TextStyle } from "react-native";
import type { Bot } from "../shared/bots";
import { avatarBackingColor } from "./avatar-color";
import type { AssistantData } from "./data";
import { getUiTypography, subscribeToUiTypography } from "./web";

export type Theme = PluginHostProps["theme"];
export const row = { flexDirection: "row" as const, gap: 8, alignItems: "center" as const };
export const wrapRow = { ...row, flexWrap: "wrap" as const };

const uiMetrics = createContext<ReturnType<typeof getUiTypography> & { target: number; inset: number } | null>(null);
export const ReviewControlReveal = createContext<((control: View, focus: boolean) => void) | undefined>(undefined);
export const ModalDismiss = createContext<RefObject<(() => void) | null> | null>(null);

export function UiMetrics({ compact, children }: { compact: boolean; children: ReactNode }) {
  const typography = useSyncExternalStore(subscribeToUiTypography, getUiTypography, getUiTypography);
  const target = Math.max(compact ? 44 : 32, Math.ceil(typography.fontSize * 1.4) + 12);
  return <uiMetrics.Provider value={{ ...typography, target, inset: compact ? 16 : 24 }}>{children}</uiMetrics.Provider>;
}

export function useUiMetrics() {
  return useContext(uiMetrics) ?? { ...getUiTypography(), target: 44, inset: 16 };
}

export function ModalText({ theme, children, muted, strong, size = "body", numberOfLines, color }: {
  theme: Theme; children: ReactNode; muted?: boolean; strong?: boolean; size?: "body" | "caption" | "title"; numberOfLines?: number; color?: string;
}) {
  const { fontFamily, fontSize } = useUiMetrics();
  const sizePoints = size === "title" ? fontSize + 4 : size === "caption" ? Math.max(10, fontSize - 2) : fontSize;
  return <Text numberOfLines={numberOfLines} style={{ color: color ?? (muted ? theme.colors.foregroundMuted : theme.colors.foreground),
    fontFamily, fontSize: sizePoints, lineHeight: Math.ceil(sizePoints * 1.5), fontWeight: strong ? "600" : "400" }}>{children}</Text>;
}

export function ModalLoading({ theme, label }: { theme: Theme; label: string }) {
  return <View accessibilityRole="progressbar" accessibilityLabel={label}
    style={{ minHeight: 128, alignItems: "center", justifyContent: "center" }} testID="paseo-bots-settings-loading">
    <ActivityIndicator color={theme.colors.foregroundMuted} size="small" />
  </View>;
}

export function ModalState({ theme, text, icon, children, error }: {
  theme: Theme; text: string; icon: string; children?: ReactNode; error?: boolean;
}) {
  return <View style={{ paddingVertical: 32, paddingHorizontal: 16, gap: 12, alignItems: "center", justifyContent: "center" }}>
    <Icon name={icon} size={18} color={theme.colors.foregroundMuted} />
    {error ? <Status theme={theme} text={text} /> : <ModalText theme={theme} muted>{text}</ModalText>}
    {children && <View style={{ ...wrapRow, justifyContent: "center", marginTop: 4 }}>{children}</View>}
  </View>;
}


type PortraitGeometry = {
  body: { width: number; height: number; top: number; radius: number; bottomRadius?: number; rotation?: string };
  eyes: { x: number; top: number; width: number; height: number; rightWidth?: number };
};

const portraitGeometry: Record<Bot["portrait"], PortraitGeometry> = {
  bean: { body: { width: .82, height: .76, top: .12, radius: .39, rotation: "-9deg" },
    eyes: { x: .42, top: .34, width: .085, height: .225 } },
  square: { body: { width: .76, height: .76, top: .12, radius: .235, rotation: "6deg" },
    eyes: { x: .54, top: .39, width: .13, height: .21 } },
  cushion: { body: { width: .8, height: .78, top: .11, radius: .26 },
    eyes: { x: .43, top: .32, width: .095, height: .22 } },
  bun: { body: { width: .86, height: .69, top: .16, radius: .39, bottomRadius: .21 },
    eyes: { x: .59, top: .39, width: .205, height: .09 } },
  diamond: { body: { width: .62, height: .62, top: .19, radius: .185, rotation: "43deg" },
    eyes: { x: .5, top: .47, width: .09, height: .15 } },
  arch: { body: { width: .68, height: .77, top: .09, radius: .33, bottomRadius: .165 },
    eyes: { x: .51, top: .47, width: .075, height: .19 } },
  riverStone: { body: { width: .8, height: .73, top: .14, radius: .36, rotation: "-10deg" },
    eyes: { x: .44, top: .31, width: .072, rightWidth: .13, height: .25 } },
  pudding: { body: { width: .84, height: .71, top: .16, radius: .24, bottomRadius: .36 },
    eyes: { x: .47, top: .46, width: .19, rightWidth: .23, height: .12 } },
};

export function Portrait({ bot, size = 36, avatar, testID }: { bot: Pick<Bot, "portrait" | "color">; size?: number; avatar?: { surface: string; foreground: string }; testID?: string }) {
  const { color, portrait } = bot;
  const rgb = [1, 3, 5].map((part) => parseInt(color.slice(part, part + 2), 16) / 255);
  const light = rgb.map((value) => value < 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  const eyeColor = 0.2126 * light[0] + 0.7152 * light[1] + 0.0722 * light[2] > 0.18 ? "#15231D" : "#FFFAF3";
  const { body, eyes } = portraitGeometry[portrait];
  const leftEye = Math.max(2, size * eyes.width);
  const rightEye = Math.max(2, size * (eyes.rightWidth ?? eyes.width));
  const eyeGap = size * .09;
  const eyeStyle = { height: Math.max(2, size * eyes.height), borderRadius: 999, backgroundColor: eyeColor };
  return (
    // A chat avatar paints the full slot. Keep the saved face and its proportions
    // over a contrasting solid backing; the decorative insets remain on other surfaces.
    <View accessible={false} testID={testID} style={{ width: size, height: size, flexShrink: 0,
      ...(avatar ? { backgroundColor: avatarBackingColor(color, avatar.surface, avatar.foreground), borderRadius: size / 2 } : {}) }}>
      <View style={{ position: "absolute", top: size * body.top, left: size * (1 - body.width) / 2,
        width: size * body.width, height: size * body.height, borderRadius: size * body.radius,
        borderBottomLeftRadius: size * (body.bottomRadius ?? body.radius),
        borderBottomRightRadius: size * (body.bottomRadius ?? body.radius),
        backgroundColor: color, transform: body.rotation ? [{ rotate: body.rotation }] : undefined }} />
      <View style={{ position: "absolute", top: size * eyes.top, left: size * eyes.x - (leftEye + eyeGap + rightEye) / 2,
        flexDirection: "row", gap: eyeGap }}>
        <View style={{ ...eyeStyle, width: leftEye }} />
        <View style={{ ...eyeStyle, width: rightEye }} />
      </View>
    </View>
  );
}

export function Button({ theme, label, onPress, icon, primary, danger, disabled, iconOnly, busy, quiet, outline, accessibleLabel, compact }: {
  theme: Theme; label: string; onPress(): void; icon?: string; primary?: boolean; danger?: boolean;
  disabled?: boolean; iconOnly?: boolean; busy?: boolean; quiet?: boolean; outline?: boolean; accessibleLabel?: string; compact?: boolean;
}) {
  const { colors } = theme;
  const { fontFamily, fontSize, target } = useUiMetrics();
  const size = compact ? Math.max(28, Math.ceil(fontSize * 1.4)) : target;
  const [focused, setFocused] = useState(false);
  const filled = primary && !danger;
  const tint = filled ? colors.accentForeground : danger && primary ? colors.statusDanger
    : quiet || iconOnly ? colors.foregroundMuted : colors.foreground;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibleLabel ?? label} accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy} hitSlop={compact ? 8 : undefined} onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={({ pressed, hovered }: PressableStateCallbackType & { hovered?: boolean }) => ({
        ...row, justifyContent: "center", maxWidth: "100%", minHeight: size, minWidth: size, paddingHorizontal: iconOnly ? 0 : compact ? 8 : 12,
        backgroundColor: filled ? colors.accent : pressed || hovered ? colors.surface2 : iconOnly || quiet || outline ? "transparent" : colors.surface1,
        borderWidth: 1, borderRadius: 8,
        borderColor: focused && !primary ? colors.accent : danger && primary ? colors.statusDanger : iconOnly || quiet || filled ? "transparent" : outline ? colors.foregroundMuted : colors.border,
        opacity: disabled && !busy ? .5 : filled && (pressed || hovered) ? .86 : 1,
      })}>
      {primary && focused && <View pointerEvents="none" aria-hidden style={{
        position: "absolute", top: -4, bottom: -4, left: -4, right: -4,
        borderWidth: 2, borderRadius: 11, borderColor: colors.foreground,
      }} />}
      {busy ? <ActivityIndicator size={14} color={tint} /> : icon && <Icon name={icon} size={16} color={tint} />}
      {!iconOnly && <Text style={{ flexShrink: 1, color: tint, fontWeight: primary ? "600" : "500", fontFamily,
        fontSize: compact ? Math.max(10, fontSize - 2) : fontSize }}>{label}</Text>}
    </Pressable>
  );
}

export function ActionBar({ leading, children }: { leading?: ReactNode; children: ReactNode }) {
  return <View style={{ ...wrapRow,
    justifyContent: leading ? "space-between" : "flex-end", paddingTop: 8 }}>
    {leading && <View style={wrapRow}>{leading}</View>}
    <View style={{ ...wrapRow, justifyContent: "flex-end", marginLeft: "auto" }}>{children}</View>
  </View>;
}

export function ConfirmDelete({ theme, data, title, description, onCancel, onDelete }: {
  theme: Theme; data: Pick<AssistantData, "t" | "error" | "pending">;
  title?: string; description?: string; onCancel(): void; onDelete(): void;
}) {
  const { t, error, pending } = data;
  return <View style={{ gap: 16 }}>
    <ModalText theme={theme} strong>{title ?? t("removeItem")}</ModalText>
    {description && <Muted theme={theme}>{description}</Muted>}
    <Status theme={theme} text={error} />
    <ActionBar>
      <Button theme={theme} outline label={t("cancel")} disabled={pending} onPress={onCancel} />
      <Button theme={theme} label={t("remove")} primary danger busy={pending} onPress={onDelete} />
    </ActionBar>
  </View>;
}

export function Input({ theme, invalid, ref, style, onFocus, onBlur, ...props }: TextInputProps & {
  theme: Theme; invalid?: boolean; ref?: Ref<NativeTextInput>;
}) {
  const [focused, setFocused] = useState(false);
  const { colors } = theme;
  const errorBorder = focused && Platform.OS === "web"
    ? `color-mix(in srgb, ${colors.statusDanger} 72%, ${colors.foreground})` : colors.statusDanger;
  const appearance: TextStyle = {
    borderWidth: 1, borderRadius: 8, backgroundColor: colors.surface0, color: colors.foreground,
    borderColor: invalid ? errorBorder : focused ? colors.accent : colors.foregroundMuted,
    ...(Platform.OS === "web" && { outlineWidth: 0, boxShadow: "none" }),
  };
  return <TextInput {...props} ref={ref} style={[style, appearance]} aria-invalid={invalid || undefined}
    onFocus={(event) => { setFocused(true); onFocus?.(event); }}
    onBlur={(event) => { setFocused(false); onBlur?.(event); }} />;
}

export function Field({ theme, label, placeholder, value, onChangeText, multiline, code, maxLength,
  autoFocus, editable, keyboardType, onSubmitEditing, invalid, icon, describedBy, hideLabel, inputRef, error, errorMessage }: {
  theme: Theme; label: string; value: string; onChangeText(value: string): void;
  placeholder?: string; multiline?: boolean; code?: boolean; maxLength?: number;
  autoFocus?: boolean; editable?: boolean; keyboardType?: "url"; onSubmitEditing?(): void;
  invalid?: boolean; icon?: string; describedBy?: string; hideLabel?: boolean;
  inputRef?: Ref<NativeTextInput>; error?: string; errorMessage?: boolean;
}) {
  const { fontFamily, fontSize, target } = useUiMetrics();
  const errorId = useId();
  return (
    <View style={{ gap: 8 }}>
      {!hideLabel && <ModalText theme={theme} strong size="caption">{label}</ModalText>}
      <View>
        <Input theme={theme} invalid={invalid || !!error} ref={inputRef} accessibilityLabel={label} value={value} onChangeText={onChangeText} multiline={multiline}
          autoFocus={autoFocus} editable={editable} keyboardType={keyboardType} inputMode={keyboardType}
          autoComplete={keyboardType === "url" ? "off" : undefined} spellCheck={keyboardType === "url" ? false : undefined}
          onSubmitEditing={onSubmitEditing}
          aria-describedby={error ? errorId : describedBy} returnKeyType={onSubmitEditing ? "go" : undefined}
          placeholder={placeholder} placeholderTextColor={theme.colors.foregroundMuted}
          autoCapitalize={code ? "none" : "sentences"} autoCorrect={!code} textAlignVertical={multiline ? "top" : "center"}
          maxLength={maxLength} style={{
            minHeight: multiline ? Math.max(96, Math.ceil(fontSize * 6)) : Math.max(target, 36),
            paddingHorizontal: 12, paddingStart: icon ? 36 : 12, paddingVertical: 8,
            fontFamily, fontSize, lineHeight: Math.ceil(fontSize * 1.5),
          }} />
        {icon && <View pointerEvents="none" aria-hidden style={{ position: "absolute", start: 12, top: 0, bottom: 0, justifyContent: "center" }}>
          <Icon name={icon} size={16} color={theme.colors.foregroundMuted} />
      </View>}
      </View>
      {error && <View nativeID={errorId}>
        {errorMessage ? <Message theme={theme} text={error} /> : <Status theme={theme} text={error} />}
      </View>}
    </View>
  );
}

export function Muted({ theme, children }: { theme: Theme; children: ReactNode }) {
  return <ModalText theme={theme} size="caption" muted>{children}</ModalText>;
}

export function Status({ theme, text }: { theme: Theme; text?: string }) {
  const { fontFamily, fontSize } = useUiMetrics();
  return text ? <Text accessibilityRole="alert" style={{ color: theme.colors.statusDanger, fontFamily, fontSize }}>{text}</Text> : null;
}

export function Message({ theme, text }: { theme: Theme; text: string }) {
  return <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={{
    ...row, alignItems: "flex-start", padding: 8, borderRadius: 8, backgroundColor: theme.colors.surface0,
  }}>
    <View aria-hidden style={{ marginTop: 2 }}>
      <Icon name="CircleAlert" size={16} color={theme.colors.statusDanger} />
    </View>
    <View style={{ flex: 1, minWidth: 0 }}><ModalText theme={theme} size="caption">{text}</ModalText></View>
  </View>;
}

export function useFloatingMessage() {
  const toast = useToast();
  return (text: string) => toast.error(text);
}

export function ErrorDescription({ id, text }: { id: string; text: string }) {
  return Platform.OS === "web" ? <Text nativeID={id} style={{ display: "none" }}>{text}</Text> : null;
}
