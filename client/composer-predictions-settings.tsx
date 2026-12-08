import { useState } from "react";
import * as sdk from "@getpaseo/plugin/client";
import { useRpc, useSettings } from "@getpaseo/plugin/client";
import { ExternalLink, SettingsAction, SettingsCard, SettingsSection, SettingsSelect } from "@getpaseo/plugin/client/ui";
import { Text, View } from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { predictionDiagnostics } from "../shared/prediction-diagnostics";
import { composerPredictionsSettings } from "../shared/composer-predictions";
import { Meta, SPACE, TYPE } from "./kit";

/** Reusable in Tools and the plugin settings screen. Parent registers the definition. */
export function ComposerPredictionsSettings({ theme }: Pick<PluginSurfaceProps, "theme">) {
  const settings = useSettings(composerPredictionsSettings);
  const diagnose = useRpc(predictionDiagnostics);
  const [checking, setChecking] = useState(false), [report, setReport] = useState("");
  const scoped = typeof (sdk as unknown as {useComposers?: unknown}).useComposers === "function";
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
    <SettingsSection title="Prediction troubleshooting" info="Checks this host without starting a model request or changing settings."><SettingsCard>
      <SettingsAction label="Check prediction setup" actionLabel="Check" disabled={checking} onPress={async () => {
        setChecking(true);
        try { const result = await diagnose({}); setReport(`Prompt Suggestions: ${result.generator}. Claude CLI: ${result.claudeInstalled ? "installed" : "unavailable"}. Scoped composer access: ${scoped ? "available" : "unavailable"}. CLI availability does not confirm sign-in or model access. No prediction was requested.`); }
        catch { setReport("Could not check prediction setup. Confirm this host is connected and Superpowers is updated."); }
        finally { setChecking(false); }
      }} />
    </SettingsCard></SettingsSection>
    {!!report && <Text accessibilityLiveRegion="polite" style={{ ...TYPE.secondary, color: theme.colors.foreground }}>{report}</Text>}
    <Meta theme={theme}>Prompt Suggestions uses Claude CLI and its own model/provider filter in Settings → Hosts → this host → Plugins → Prompt Suggestions. Superpowers controls insertion only. Automatic insertion needs a ready suggestion, the focused existing chat and an empty composer; an edited or cleared draft suppresses the same suggestion. A normal completed turn can produce no suggestion when the next step is unclear.</Meta>
    <ExternalLink href="paseo://settings/hosts" accessibilityLabel="Open prediction generator settings"><Text style={{ ...TYPE.item, color: theme.colors.foreground, minHeight: 44 }}>Open native host settings →</Text></ExternalLink>
    <Meta theme={theme}>Prompt Suggestions must remain enabled to generate predictions. Its installed version has no separate switch to hide its own suggestion display.</Meta>
    {settings.status === "error" || settings.status === "invalid" || settings.saveError ? <Text accessibilityRole="alert" style={{ ...TYPE.secondary, color: theme.colors.statusDanger }}>{settings.status === "error" || settings.status === "invalid" ? settings.error : settings.saveError}</Text> : null}
  </View>;
}
