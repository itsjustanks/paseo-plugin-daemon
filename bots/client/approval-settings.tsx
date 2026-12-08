import { useSettings, useTranslation, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsAction, SettingsCard, SettingsRow, SettingsSection, SettingsSwitch } from "@getpaseo/plugin/client/ui";
import { approvalSettings } from "../shared/approval-settings";
import { messages } from "./strings";
import { ModalLoading } from "./ui";

export function ApprovalSettings({ theme }: PluginSurfaceProps) {
  const { t } = useTranslation(messages);
  const settings = useSettings(approvalSettings);
  if (settings.status === "loading") return <ModalLoading theme={theme} label={t("loading")} />;

  return <SettingsSection title={t("approvals")}>
    <SettingsCard>
      {settings.status === "ready" ? <>
        <SettingsSwitch label={t("approveSkillChanges")} value={settings.values.approveSkillChanges} disabled={settings.saving}
          onValueChange={(approveSkillChanges) => { void settings.save({ ...settings.values, approveSkillChanges }, settings.revision); }} />
        <SettingsSwitch label={t("approveTaskChanges")} hint={t("approveTaskChangesHint")} value={settings.values.approveTaskChanges} disabled={settings.saving}
          onValueChange={(approveTaskChanges) => { void settings.save({ ...settings.values, approveTaskChanges }, settings.revision); }} />
        <SettingsSwitch label={t("approveMcpChanges")} hint={t("approveMcpChangesHint")} value={settings.values.approveMcpChanges} disabled={settings.saving}
          onValueChange={(approveMcpChanges) => { void settings.save({ ...settings.values, approveMcpChanges }, settings.revision); }} />
        <SettingsSwitch label={t("autoExtractMemories")} hint={t("autoExtractHint")} value={settings.values.autoExtractMemories} disabled={settings.saving}
          onValueChange={(autoExtractMemories) => { void settings.save({ ...settings.values, autoExtractMemories }, settings.revision); }} />
        <SettingsRow label={t("approvalScope")} />
        {settings.saveError && <SettingsAction label={t("failed")} actionLabel={t("retry")} onPress={settings.reload} />}
      </> : <SettingsAction label={t("failed")} actionLabel={t("retry")} onPress={settings.reload} />}
    </SettingsCard>
  </SettingsSection>;
}
