import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "@getpaseo/plugin/client";
import { Pressable, View } from "react-native";
import { useAssistantData, type AssistantData } from "./data";
import { BotProfileFields } from "./bot-profile-fields";
import type { ColorValidation } from "./color-picker";
import { McpSettings } from "./private-mcp";
import { Collection } from "./collection";
import { messages } from "./strings";
import { ActionBar, Button, ModalLoading, ModalState, ModalText, Status, useUiMetrics, type Theme } from "./ui";
import { type Bot, type Profile } from "../shared/bots";

const tabs = ["role", "memory", "skills", "mcp", "tasks"] as const;
export function AssistantSettings({ theme, id, live, onClose, hostId }: {
  theme: Theme; id: string; live: boolean; onClose(): void;
  hostId?: string;
}) {
  const { locale } = useTranslation(messages);
  const data = useAssistantData(live);
  const { target } = useUiMetrics();
  const [tab, setTab] = useState<typeof tabs[number]>("role");
  const { t } = data;
  const details = useQuery({ queryKey: ["assistants", id, "details", hostId], enabled: Boolean(id),
    queryFn: () => data.call({ op: "get", id: id!, hostId }), retry: false });
  if (!details.data?.bot) {
    if (!details.isError) return <ModalLoading theme={theme} label={t("loading")} />;
    return <ModalState theme={theme} text={data.label(details.error)} icon="CircleAlert" error>
      <Button theme={theme} label={t("retry")} onPress={() => void details.refetch()} />
    </ModalState>;
  }

  return <View style={{ gap: tab === "role" ? 12 : 24 }}>
    {id && <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: 4,
      borderBottomWidth: 1, borderBottomColor: theme.colors.border }}>
      {tabs.map((value) => <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: tab === value }}
        onPress={() => { data.setError(""); setTab(value); }}
        style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => ({
          minHeight: target, minWidth: 0, flex: 1, alignItems: "center", justifyContent: "center",
          paddingHorizontal: 4, paddingVertical: 4, borderBottomWidth: 2,
          borderBottomColor: tab === value ? theme.colors.foreground : "transparent",
          backgroundColor: hovered || pressed ? theme.colors.surface1 : "transparent",
        })}>
        <ModalText theme={theme} muted={tab !== value} strong={tab === value}>{t(value)}</ModalText>
      </Pressable>)}
    </View>}
    {tab === "role" ? <ProfileEditor key={id} {...{ theme, data, onClose, hostId }} bot={details.data.bot} />
      : id && (tab === "mcp" ? <McpSettings {...{ theme, id, data, hostId }} hasChat={Boolean(details.data?.bot?.agentId)} />
      : <Collection key={tab} {...{ theme, id, data, locale, tab, details, hostId }} />)}
  </View>;
}

function ProfileEditor({ theme, data, bot, hostId, onClose }: {
  theme: Theme; data: AssistantData; bot: Bot; hostId?: string; onClose(): void;
}) {
  const [profile, setProfile] = useState<Profile>(() => ({
    name: bot.name, role: bot.role, portrait: bot.portrait, color: bot.color,
    delegationNote: bot?.delegationNote ?? "",
  }));
  const [nameFocusRequest, requestNameFocus] = useState(0);
  const colorValidation = useRef<ColorValidation>(null);
  const { t, pending, error, change } = data;
  async function save() {
    if (!profile.name.trim()) {
      requestNameFocus((count) => count + 1);
      return;
    }
    if (colorValidation.current?.validate() === false) return;
    const { name, role, agentConfig, ...fields } = profile;
    const result = await change({ op: "update", id: bot.id, hostId, profile: {
        ...fields,
        agentConfig,
        ...(name !== bot.name && { name }),
        ...(role !== bot.role && { role }),
      } });
    if (result) onClose();
  }
  return <View style={{ gap: 12 }}>
    <BotProfileFields {...{ theme, data, nameFocusRequest, colorValidation }} id={bot.id} hostId={hostId}
      swatchSurface={theme.colors.surface0}
      nameError={nameFocusRequest > 0 && !profile.name.trim() ? t("nameRequired") : undefined}
      profile={profile.agentConfig === undefined ? { ...profile, agentConfig: bot.agentConfig } : profile}
      onChange={(fields) => setProfile((current) => ({ ...current, ...fields }))} />
    <Status {...{ theme }} text={error} />
    <ActionBar>
      <Button {...{ theme }} outline label={t("cancel")} onPress={onClose} disabled={pending} />
      <Button {...{ theme }} primary label={t(pending ? "savingBot" : "save")} onPress={() => void save()}
        busy={pending} />
    </ActionBar>
  </View>;
}
