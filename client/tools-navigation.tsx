import { DestinationNavigation } from "./destination-navigation";
import React from "react";
import type { PluginTheme } from "@getpaseo/plugin";
import { TAB_LABELS, type TabId } from "../shared/tabs";
import { TAB_ICONS, TabBar } from "./navigation";
export const DESTINATION_GROUPS = [
  { title: "Tools", ids: ["host", "processes", "usage", "env-catalog", "recommended", "enhancements", "settings", "help"] },
  { title: "Customizer", ids: ["zerosub", "instructions"] },
  { title: "Workspace", ids: ["overview", "workspaces", "connections", "connectors", "memories"] },
] as const;

/** One destination model, with grouped rows on desktop and a labelled picker on mobile. */
export function ToolsNavigation({theme,rail,active,onSelect}:{theme:PluginTheme;rail:boolean;active:TabId;onSelect(id:TabId):void}) {
 return <DestinationNavigation title="Tools" theme={theme} rail={rail} active={active} onSelect={onSelect}
  groups={DESTINATION_GROUPS.map(group=>({title:group.title,items:group.ids.map(id=>({id,label:TAB_LABELS[id],icon:TAB_ICONS[id]}))}))}
  renderRail={items=><TabBar theme={theme} compact={false} vertical tabs={items.map(item=>item.id)} active={active} onSelect={onSelect} />} />;
}
