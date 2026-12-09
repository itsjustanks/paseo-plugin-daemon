import { AssistantSidebar } from "../../bots/client/sidebar";
import { UiMetrics } from "../../bots/client/ui";
import type { PluginSidebarItemProps } from "@getpaseo/plugin/client";

export default function FixtureBotHeader({theme, layout}: Pick<PluginSidebarItemProps, "theme" | "layout">) {
  return <UiMetrics compact={layout.compact}><AssistantSidebar nativeHeader theme={theme} layout={layout}
    host={{id:"Studio",label:"Studio"}} openScreen={input=>{
      document.documentElement.dataset.botsScreen=input.screenId;
      document.documentElement.dataset.openedAgent=input.params?.agentId;
    }} /></UiMetrics>;
}
