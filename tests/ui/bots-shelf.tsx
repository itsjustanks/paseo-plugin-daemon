import { AssistantSidebar } from "../../bots/client/sidebar";
import { UiMetrics } from "../../bots/client/ui";
import type { BotsShelf } from "../../client/bot-ownership";

export const FixtureBots: BotsShelf = ({theme, layout, openAgent}) =>
  <UiMetrics compact={layout.compact}><AssistantSidebar nativeHeader theme={theme} layout={layout}
    host={{id:"preview",label:"Preview"}} navigateAgent={ref=>{document.documentElement.dataset.openedAgent=ref.key; openAgent(ref);}}
    openScreen={input=>{document.documentElement.dataset.botsScreen=input.screenId;}} /></UiMetrics>;
