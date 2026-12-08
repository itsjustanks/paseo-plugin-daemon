import { ScrollView } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { EnvCatalogue } from "./connectors/env-catalog";
import { TokensProvider, useUi } from "./connectors/ui";
import { SPACE } from "./kit";


export function CataloguePage({ theme, compact, hostId, hostLabel }: {
  theme: PluginTheme; compact: boolean; hostId: string; hostLabel?: string;
}) {
  const palette = useUi(theme, compact);
  return <TokensProvider value={palette}>
    <ScrollView contentContainerStyle={{ padding: compact ? SPACE.md : SPACE.section, gap: SPACE.md, width: "100%", maxWidth: 1080, alignSelf: "center" }}>
      <EnvCatalogue hostId={hostId} hostLabel={hostLabel} showHeading />
    </ScrollView>
  </TokensProvider>;
}
