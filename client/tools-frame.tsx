import { DestinationFrame } from "./destination-frame";
export { navigationMode } from "./destination-frame";
import React, { type ReactNode } from "react";
import type { PluginTheme } from "@getpaseo/plugin";
import { type TabId } from "./navigation";
import { ToolsNavigation } from "./tools-navigation";
import { CataloguePage } from "./catalogue-page";
import { ZeroSub } from "./zerosub";
import { PaseoEnhancements, RecommendedPlugins } from "./paseo-enhancements";
import type { SetupDestination } from "../shared/setup-guide";
import { withSetupGuide } from "./setup-guide";

export function ToolsFrame({ theme, compact, hostId = "", hostLabel, workspacePanel = false, tab, go, children }: {
  theme: PluginTheme; compact: boolean; hostId?: string; hostLabel?: string; workspacePanel?: boolean; tab: TabId; go(id: TabId): void; children: ReactNode;
}) {
  const pageProps = { theme, compact, hostId, hostLabel };
  const page = tab === "enhancements" ? <PaseoEnhancements {...pageProps} browse={() => go("recommended")} />
    : tab === "env-catalog" ? <CataloguePage {...pageProps} />
    : tab === "recommended" ? <RecommendedPlugins key={hostId} {...pageProps} />
    : tab === "zerosub" ? <ZeroSub key={hostId} {...pageProps} browse={() => go("recommended")} />
    : children;
  return <DestinationFrame id="tools" title="Tools" theme={theme} compact={compact} hostId={hostId} workspacePanel={workspacePanel}
    navigation={rail=><ToolsNavigation theme={theme} rail={rail} active={tab} onSelect={go} />}>{page}</DestinationFrame>;
}

type ScreenProps = import("@getpaseo/plugin/client").PluginSurfaceProps & { params?: Record<string, string> };
export type FrameScreen = (tab: TabId, Screen: React.ComponentType<ScreenProps>) => (props: ScreenProps) => React.JSX.Element;

/** Native feature links and commands keep the same navigation as the main Tools screen. */
export function frameScreens(go: (id: TabId) => void, openSetupDestination?: (destination: SetupDestination) => void): FrameScreen {
  return (tab, Screen) => {
    function FeatureScreen(props: ScreenProps) {
      return <ToolsFrame theme={props.theme} compact={props.layout.compact} hostId={props.host.id} hostLabel={props.host.label} tab={tab} go={id => { if (id !== tab) go(id); }}>
        <Screen {...props} />
      </ToolsFrame>;
    }
    return openSetupDestination ? withSetupGuide(FeatureScreen, openSetupDestination) : FeatureScreen;
  };
}
