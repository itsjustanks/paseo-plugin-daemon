import { useComposer, useComposers, useTranslation, type PluginComposer, type PluginComposerItemProps, type PluginTimelineItemProps } from "@getpaseo/plugin/client";
import { Icon, useToast } from "@getpaseo/plugin/client/ui";
import { useEffect, useRef } from "react";
import type { z } from "zod";
import { View } from "react-native";
import { BOT_METADATA_KEY } from "../shared/bots";
import { BOT_DELEGATION_ATTACHMENT, DELEGATION_BOT_KEY, DELEGATION_SELECTION_KEY, delegationSelection,
  delegationStarted } from "../shared/delegation";
import { messages } from "./strings";
import { Button, ModalText, UiMetrics, row, wrapRow } from "./ui";

export function DelegationComposerItem({ layout }: PluginComposerItemProps) {
  const composer = useComposer();
  return !layout.compact && layout.platform === "web" ? <SyncDelegationAttachment composer={composer} /> : null;
}

export function CompactDelegationComposer() {
  const [composer] = useComposers({ focused: true });
  return composer ? <SyncDelegationAttachment composer={composer} /> : null;
}

function SyncDelegationAttachment({ composer }: { composer: PluginComposer }) {
  const { t } = useTranslation(messages);
  const toast = useToast();
  const previous = useRef<string | undefined>(undefined);

  useEffect(() => {
    const ownerId = composer.agent.metadata[DELEGATION_BOT_KEY] ?? composer.agent.metadata[BOT_METADATA_KEY];
    const recorded = delegationSelection.safeParse(composer.agent.metadata[DELEGATION_SELECTION_KEY]).data;
    const selections = composer.attachments.flatMap(({ sourceId, item }) => {
      if (sourceId !== BOT_DELEGATION_ATTACHMENT) return [];
      if (composer.context !== "agent" || ownerId === item.id) {
        composer.removeAttachment({ sourceId, itemId: item.id });
        toast.error(t(composer.context !== "agent" ? "delegationExistingChat" : "delegationSelf"));
        return [];
      }
      return [{ id: item.id, name: item.title.slice(1) }];
    });
    const selected = selections.at(-1);
    for (const { id } of selections.slice(0, -1)) {
      composer.removeAttachment({ sourceId: BOT_DELEGATION_ATTACHMENT, itemId: id });
    }
    if (selected?.id === previous.current) return;
    previous.current = selected?.id;
    if (selected && (selected.id !== recorded?.id || selected.name !== recorded.name)) {
      void composer.setMetadata({ [DELEGATION_SELECTION_KEY]: selected }).catch(() => toast.error(t("delegationUnavailable")));
    }
    requestAnimationFrame(() => void composer.focus().catch(() => undefined));
  }, [composer, t, toast]);
  return null;
}

export function DelegationStarted({ item, theme, layout, openRun }: PluginTimelineItemProps<z.infer<typeof delegationStarted>> & {
  openRun(agentId: string): void;
}) {
  const { t } = useTranslation(messages);
  return <UiMetrics compact={layout.compact || layout.platform !== "web"}>
    <View style={{ ...wrapRow, gap: 8, borderRadius: 12, borderWidth: 1, borderColor: theme.colors.border,
      backgroundColor: theme.colors.surface0, padding: 12 }}>
      <View style={{ ...row, flexShrink: 1, minWidth: 0 }}>
        <Icon name="Bot" size={16} color={theme.colors.foregroundMuted} />
        <ModalText theme={theme} strong>{t("delegationStarted", { name: item.data.name })}</ModalText>
      </View>
      <View style={{ marginStart: "auto" }}>
        <Button theme={theme} label={t("delegationViewRun")} icon="ArrowUpRight" onPress={() => openRun(item.data.agentId)} />
      </View>
    </View>
  </UiMetrics>;
}
