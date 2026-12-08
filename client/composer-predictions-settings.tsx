import { useSettings } from "@getpaseo/plugin/client";
import { SettingsCard, SettingsSection, SettingsSelect } from "@getpaseo/plugin/client/ui";
import { Text, View } from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { composerPredictionsSettings } from "../shared/composer-predictions";
import { Meta, SPACE, TYPE } from "./kit";

/** Reusable in Tools and the plugin settings screen. Parent registers the definition. */
export function ComposerPredictionsSettings({ theme }: Pick<PluginSurfaceProps, "theme">) {
  const settings = useSettings(composerPredictionsSettings);
  return <View style={{ gap: SPACE.row }}>
    <SettingsSection title="Composer Predictions" info="Reuse Prompt Suggestions predictions as editable reply drafts. Nothing is sent automatically.">
      <SettingsCard>
        <SettingsSelect label="Reply drafts" value={settings.status === "ready" ? settings.values.mode : "off"}
          options={[{ value: "automatic", label: "Automatic" }, { value: "manual", label: "Manual acceptance" }, { value: "off", label: "Off" }]}
          disabled={settings.status !== "ready" || settings.saving}
          onValueChange={value => { if (settings.status === "ready" && (value === "automatic" || value === "manual" || value === "off")) void settings.save({ mode: value }, settings.revision); }} />
      </SettingsCard>
    </SettingsSection>
    <Meta theme={theme}>Automatic fills only an empty, focused existing chat using Paseo’s public composer API. Your text and attachments are preserved. Clearing or editing a prediction keeps it dismissed until the conversation changes. Older hosts without scoped composer access leave insertion to the stock plugin.</Meta>
    <Meta theme={theme}>Prompt Suggestions must remain enabled to generate predictions. Its installed version has no separate switch to hide its own suggestion display.</Meta>
    {settings.status === "error" || settings.status === "invalid" || settings.saveError ? <Text accessibilityRole="alert" style={{ ...TYPE.secondary, color: theme.colors.statusDanger }}>{settings.status === "error" || settings.status === "invalid" ? settings.error : settings.saveError}</Text> : null}
  </View>;
}
