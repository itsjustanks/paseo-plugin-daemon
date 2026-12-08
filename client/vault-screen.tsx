import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { vaultRequest } from "../shared/vault-access";
import { CataloguePage } from "./catalogue-page";

export function EnvCatalogueScreen({ host, theme, layout, params }: PluginSurfaceProps & { params?: Record<string,string> }) {
  const parsed = vaultRequest.strict().safeParse(params);
  return <CataloguePage key={host.id} hostId={host.id} hostLabel={host.label} theme={theme}
    compact={layout.compact} request={parsed.success ? parsed.data : undefined} />;
}
