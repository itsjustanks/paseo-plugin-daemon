import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { Pressable, View, type TextInput } from "react-native";
import { defaultBotColor, portraitChoices, type Profile } from "../shared/bots";
import { BotAgentSettings } from "./bot-agent-settings";
import { ColorPicker, type ColorValidation } from "./color-picker";
import { swatchOutline } from "./colors";
import type { AssistantData } from "./data";
import { Button, Field, ModalText, Portrait, wrapRow, useUiMetrics, type Theme } from "./ui";

const colors = [
  ["powderGreen", defaultBotColor],
  ["hyacinthPurple", "#C8ADC4"],
  ["lightTangerine", "#FBA414"],
  ["autumnWaveBlue", "#8ABCD1"],
  ["hydrangeaPink", "#EC9BAD"],
  ["ivoryYellow", "#F0D695"],
  ["peridotGreen", "#B2CF87"],
  ["greenVitriol", "#2C9678"],
  ["swallowBlue", "#144A74"],
  ["lightGray", "#DAD4CB"],
] as const;

export function BotProfileFields({ theme, data, profile, onChange, id, hostId, hostField, pending = data.pending,
  swatchSurface = theme.colors.surface1,
  nameError, nameFocusRequest, colorValidation, agentFocusRequest, agentIssue }: {
  theme: Theme; data: AssistantData; profile: Profile; onChange(fields: Partial<Profile>): void;
  id?: string; hostId?: string; hostField?: ReactNode; pending?: boolean; nameError?: string; nameFocusRequest?: number;
  swatchSurface?: string;
  colorValidation?: Ref<ColorValidation>;
  agentFocusRequest?: number;
  agentIssue?: React.ComponentProps<typeof BotAgentSettings>["issue"];
}) {
  const { t } = data;
  const { target } = useUiMetrics();
  const { name, role, portrait, color, delegationNote, agentConfig } = profile;
  const [customizing, setCustomizing] = useState(false);
  const nameInput = useRef<TextInput>(null);
  useLayoutEffect(() => {
    if (nameFocusRequest) nameInput.current?.focus();
  }, [nameFocusRequest]);
  const column = { flexBasis: 140, flexGrow: 1, flexShrink: 1, minWidth: 0 };
  const setColor = (color: string) => onChange({ color });
  const agentSettings = <BotAgentSettings key={hostId} {...{ theme, data, id, hostId, pending }}
    focusRequest={agentFocusRequest} issue={agentIssue} config={agentConfig} onChange={(agentConfig) => onChange({ agentConfig })} />;

  return <View style={{ gap: 12 }}>
    <View style={{ ...wrapRow, alignItems: "flex-start", gap: 12 }}>
      <View style={column}>
        <Field theme={theme} label={t("name")} placeholder={t("namePlaceholder")} value={name}
          onChangeText={(name) => onChange({ name })} inputRef={nameInput} error={nameError}
          errorMessage={agentFocusRequest !== undefined} editable={!pending} maxLength={80} />
      </View>
      {hostField && <View style={[column, { gap: 8 }]}>
        <ModalText theme={theme} strong size="caption">{t("host")}</ModalText>
        {hostField}
      </View>}
    </View>
    {agentFocusRequest !== undefined && agentSettings}
    <View style={{ gap: 8 }}>
      <ModalText theme={theme} strong size="caption">{t("avatar")}</ModalText>
      <ScrollView horizontal contentContainerStyle={{ alignItems: "center", gap: 4 }}>
        {portraitChoices.map((value) => <Pressable key={value} accessibilityRole="button"
          accessibilityLabel={t(value)} aria-selected={value === portrait} disabled={pending} onPress={() => onChange({ portrait: value })}
          style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => ({
            width: Math.max(target, 48), height: Math.max(target, 48), alignItems: "center", justifyContent: "center", borderRadius: 8, borderWidth: 2,
            borderColor: value === portrait ? theme.colors.accent : "transparent",
            backgroundColor: value === portrait ? theme.colors.surface2 : hovered || pressed ? theme.colors.surface1 : "transparent",
          })}>
          <Portrait bot={{ portrait: value, color }} size={32} />
          {value === portrait && <View pointerEvents="none" aria-hidden style={{
            position: "absolute", top: 2, right: 2, width: 13, height: 13, borderRadius: 7,
            backgroundColor: theme.colors.accent, alignItems: "center", justifyContent: "center",
          }}>
            <Icon name="Check" size={10} color={theme.colors.accentForeground} />
          </View>}
        </Pressable>)}
      </ScrollView>
    </View>
    <View style={{ gap: 8 }}>
      <ModalText theme={theme} strong size="caption">{t("colors")}</ModalText>
      <View style={{ ...wrapRow, gap: 4 }}>
        {colors.map(([label, value]) => {
          const selected = color.toUpperCase() === value;
          const outline = swatchOutline(value, swatchSurface);
          return <Pressable key={value} accessibilityRole="button" accessibilityLabel={t(label)}
            accessibilityState={{ selected }} aria-pressed={selected} disabled={pending} onPress={() => { setColor(value); setCustomizing(false); }}
            style={{ width: target, height: target, alignItems: "center", justifyContent: "center",
              borderRadius: target / 2, borderWidth: 1, borderColor: selected ? theme.colors.foregroundMuted : "transparent" }}>
            <View style={{ width: 22, height: 22, backgroundColor: value, borderRadius: 11,
              borderWidth: outline ? 1 : 0, borderColor: outline }} />
          </Pressable>;
        })}
        <Button {...{ theme }} label={t("customColor")} icon="Palette" iconOnly disabled={pending} onPress={() => setCustomizing(!customizing)} />
      </View>
      {customizing && !pending && <ColorPicker {...{ theme, color }} onChange={setColor} validationRef={colorValidation}
        labels={{ field: t("colorField"), hue: t("colorHue"), hex: t("colorHex"), invalidHex: t("invalidColorHex") }} />}
    </View>
    <Field {...{ theme }} label={t("instructions")} placeholder={t("instructionsPlaceholder")} value={role} onChangeText={(role) => onChange({ role })} editable={!pending} multiline maxLength={16_000} />
    <Field {...{ theme }} label={t("delegationNote")} placeholder={t("delegationNotePlaceholder")}
      value={delegationNote ?? ""} onChangeText={(delegationNote) => onChange({ delegationNote })} editable={!pending} maxLength={120} />
    {agentFocusRequest === undefined && agentSettings}
  </View>;
}
