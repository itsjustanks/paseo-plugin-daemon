import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { ScrollView, Text } from "react-native";
import { EnvCatalogue } from "./connectors/env-catalog";
import { TokensProvider, useUi } from "./connectors/ui";
import { vaultRequest } from "../shared/vault-access";

/** Register as a dedicated screen: Paseo supplies its authenticated owner-host picker. */
export function EnvCatalogueScreen({ host, theme, layout, params }: PluginScreenProps) {
  const palette = useUi(theme, layout.compact);
  const parsed = vaultRequest.strict().safeParse(params);
  return <TokensProvider value={palette}>
    <ScrollView contentContainerStyle={{ padding: layout.compact ? 16 : 24, gap: 12, width: "100%", maxWidth: 1080, alignSelf: "center" }}>
      {parsed.success && <Text style={palette.text.caption}>Request purpose: {parsed.data.purpose}</Text>}
      <EnvCatalogue key={host.id} hostId={host.id} hostLabel={host.label} showHeading request={parsed.success ? parsed.data : undefined} />
    </ScrollView>
  </TokensProvider>;
}
