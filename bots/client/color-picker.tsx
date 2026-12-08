import { useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from "react";
import { View, type GestureResponderEvent, type TextInput } from "react-native";
import { toHex, toHsv, type Hsv } from "./colors";
import { Input, Status, row, useUiMetrics, type Theme } from "./ui";

const columns = Array.from({ length: 24 }, (_, index) => index / 23);
const rows = Array.from({ length: 12 }, (_, index) => index / 11);
const takeGesture = () => true;
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const validHex = /^#[0-9A-F]{6}$/i;

export type ColorValidation = { validate(): boolean };

export function ColorPicker({ theme, color, onChange, labels, validationRef }: {
  theme: Theme; color: string; onChange(color: string): void;
  labels: { field: string; hue: string; hex: string; invalidHex: string };
  validationRef?: Ref<ColorValidation>;
}) {
  const { fontFamily, fontSize, target } = useUiMetrics();
  const [hsv, setHsv] = useState(() => toHsv(color));
  const [hex, setHex] = useState(color);
  const [touched, setTouched] = useState(false);
  const [focusRequest, requestFocus] = useState(0);
  const hexInput = useRef<TextInput>(null);
  const errorId = useId();
  const invalid = touched && !validHex.test(hex);
  useLayoutEffect(() => {
    if (focusRequest) hexInput.current?.focus();
  }, [focusRequest]);
  useImperativeHandle(validationRef, () => ({
    validate() {
      if (validHex.test(hex)) return true;
      setTouched(true);
      requestFocus((request) => request + 1);
      return false;
    },
  }), [hex]);
  const [fieldWidth, setFieldWidth] = useState(0);
  const [hueWidth, setHueWidth] = useState(0);
  const cells = useMemo(() => rows.map((y) => columns.map((saturation) =>
    toHex({ hue: hsv.hue, saturation, value: 1 - y }))), [hsv.hue]);

  function pick(next: Hsv) {
    const color = toHex(next);
    setHsv(next);
    setHex(color);
    onChange(color);
  }

  function pickField({ nativeEvent: { locationX, locationY } }: GestureResponderEvent) {
    if (fieldWidth) pick({ ...hsv, saturation: clamp(locationX / fieldWidth), value: 1 - clamp(locationY / 120) });
  }

  function pickHue({ nativeEvent: { locationX } }: GestureResponderEvent) {
    if (hueWidth) pick({ ...hsv, hue: 360 * clamp(locationX / hueWidth) });
  }

  const { colors } = theme;
  const marker = { position: "absolute" as const, width: 14, height: 14, borderRadius: 7,
    marginLeft: -7, marginTop: -7, borderWidth: 2, borderColor: hsv.value * (1 - hsv.saturation / 2) > .72 ? "#202020" : "#fff", backgroundColor: color };

  return <View style={{ gap: 12, padding: 16, borderWidth: 1, borderColor: colors.border,
    borderRadius: 12, backgroundColor: colors.surface1 }}>
    <View testID="paseo-bot-color-field" accessibilityLabel={labels.field}
      onLayout={({ nativeEvent }) => setFieldWidth(nativeEvent.layout.width)}
      onStartShouldSetResponder={takeGesture} onResponderGrant={pickField} onResponderMove={pickField}
      style={{ height: 120, borderRadius: 8, overflow: "hidden" }}>
      <View pointerEvents="none" style={{ flex: 1 }}>
        {cells.map((colors, index) => <View key={index} style={{ flex: 1, flexDirection: "row" }}>
          {colors.map((backgroundColor, column) => <View key={column} style={{ flex: 1, backgroundColor }} />)}
        </View>)}
        <View style={{ ...marker, left: hsv.saturation * fieldWidth, top: (1 - hsv.value) * 120 }} />
      </View>
    </View>
    <View style={{ ...row, gap: 12 }}>
      <View testID="paseo-bot-color-hue" accessibilityLabel={labels.hue}
        onLayout={({ nativeEvent }) => setHueWidth(nativeEvent.layout.width)}
        onStartShouldSetResponder={takeGesture} onResponderGrant={pickHue} onResponderMove={pickHue}
        style={{ flex: 1, height: target, justifyContent: "center" }}>
        <View pointerEvents="none" style={{ flexDirection: "row", height: 12, borderRadius: 6, overflow: "hidden" }}>
          {columns.map((position) => <View key={position} style={{ flex: 1,
            backgroundColor: toHex({ hue: position * 360, saturation: 1, value: 1 }) }} />)}
        </View>
        <View pointerEvents="none" style={{ ...marker, left: hsv.hue / 360 * hueWidth, top: target / 2,
          backgroundColor: toHex({ hue: hsv.hue, saturation: 1, value: 1 }) }} />
      </View>
      <Input ref={hexInput} theme={theme} invalid={invalid} accessibilityLabel={labels.hex} value={hex} maxLength={7}
        aria-describedby={invalid ? errorId : undefined}
        autoCorrect={false} autoCapitalize="characters"
        onChangeText={(text) => {
          setHex(text);
          setTouched(true);
          if (validHex.test(text)) {
            setHsv(toHsv(text));
            onChange(text.toUpperCase());
          }
        }}
        style={{ width: Math.max(88, fontSize * 6), height: target, textAlign: "center",
          fontFamily, fontSize, fontVariant: ["tabular-nums"] }} />
    </View>
    {invalid && <View nativeID={errorId}><Status theme={theme} text={labels.invalidHex} /></View>}
  </View>;
}
