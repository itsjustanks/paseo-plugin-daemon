import { useState } from "react";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { vaultRequest } from "../shared/vault-access";
import { CataloguePage } from "./catalogue-page";
import { DestinationFrame } from "./destination-frame";
import { DestinationNavigation } from "./destination-navigation";

const destinations = [
  { id: "credentials", label: "Credentials", icon: "KeyRound" },
  { id: "agent-access", label: "Agent access", icon: "ShieldCheck" },
  { id: "import-export", label: "Import & export", icon: "ArrowLeftRight" },
] as const;
type Destination = typeof destinations[number]["id"];

export function EnvCatalogueScreen({ host, theme, layout, params }: PluginSurfaceProps & { params?: Record<string, string> }) {
  const { requestId, ...fields } = params ?? {};
  const parsed = vaultRequest.strict().safeParse(fields);
  const request = parsed.success ? parsed.data : undefined;
  const requestKey = JSON.stringify(request ? [requestId, request] : null);

  // Keep route state across host switches, while keying the frame and forms to the current host.
  const [route, setRoute] = useState(() => ({ requestKey, hostId: host.id, useRequest: Boolean(request), active: "credentials" as Destination }));
  let current = route;
  if (route.requestKey !== requestKey) {
    current = { requestKey, hostId: host.id, useRequest: Boolean(request), active: "credentials" };
  } else if (route.hostId !== host.id) {
    current = { ...route, hostId: host.id, useRequest: false };
  }
  if (current !== route) setRoute(current);

  const activeRequest = current.active === "credentials" && current.useRequest ? request : undefined;
  return <DestinationFrame key={host.id} id="secrets" title="Secrets" theme={theme} compact={layout.compact} hostId={host.id}
    navigation={rail => <DestinationNavigation title="Secrets" theme={theme} rail={rail} active={current.active}
      groups={[{ title: "Secrets", items: destinations }]}
      onSelect={active => {
        if (active !== current.active) setRoute({ ...current, active, useRequest: false });
      }} />}>
    <CataloguePage key={activeRequest ? requestKey : current.active} hostId={host.id} hostLabel={host.label} theme={theme}
      compact={layout.compact} destination={current.active} request={activeRequest} />
  </DestinationFrame>;
}
