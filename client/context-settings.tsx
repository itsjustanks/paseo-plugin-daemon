import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import type { Fold, TabId } from "../shared/tabs";
import { Accordion, AccordionItem, Button, Meta } from "./kit";
import { HostsSettings } from "./settings";
import { ComposerPredictionsSettings } from "./composer-predictions-settings";

type Props = PluginSurfaceProps & {
  surface: "host" | "processes" | "usage";
  go(tab: TabId, fold?: Fold): void;
};

/** Contextual entry points share the native/Tools editors and their revision-checked saves.
 * AccordionItem mounts its children only on expansion; opening a page reads no extra settings.
 * The host key also discards open state and editor drafts when switching computers.
 */
export function ContextSettings(props: Props) {
  return <ContextSettingsBody key={`${props.host.id}:${props.surface}`} {...props} />;
}

function ContextSettingsBody({ surface, go, ...props }: Props) {
  const { theme, host, layout } = props;
  return <Accordion theme={theme}>
    {surface !== "usage" ? <AccordionItem theme={theme} compact={layout.compact} icon="Settings"
      title="Monitoring settings" summary="Health checks, heavy-job warnings and watched services">
      <Meta theme={theme}>Saved on {host.label}. Changes apply to this host.</Meta>
      <HostsSettings {...props} category="monitor" />
      <Button theme={theme} label="Open monitoring settings" onPress={() => go("settings", "host-processes")} />
    </AccordionItem> : null}
    {surface === "usage" ? <AccordionItem theme={theme} compact={layout.compact} icon="Sparkles"
      title="Reply draft settings" summary="Automatic, manual or off; check prediction setup">
      <Meta theme={theme}>Saved on {host.label}. Changes apply to this host.</Meta>
      <ComposerPredictionsSettings theme={theme} />
      <Button theme={theme} label="Open prediction settings" onPress={() => go("settings", "composer-predictions")} />
    </AccordionItem> : null}
    {surface === "usage" ? <AccordionItem theme={theme} compact={layout.compact} icon="PanelLeft"
      title="Chat list settings" summary="Grouping, folders and visible chat details">
      <Meta theme={theme}>Saved on {host.label}. Changes apply to this host.</Meta>
      <HostsSettings {...props} category="sidebar" />
      <Button theme={theme} label="Open chat list settings" onPress={() => go("settings", "chat-sidebar")} />
    </AccordionItem> : null}
  </Accordion>;
}
