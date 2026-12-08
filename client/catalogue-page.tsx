import { ScrollView } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { EnvCatalogue } from "./connectors/env-catalog";
import { TokensProvider, useUi } from "./connectors/ui";
import { SPACE } from "./kit";
import { PageHeading } from "./page-heading";

export function CataloguePage({ theme, compact, hostId, hostLabel }: {
  theme: PluginTheme; compact: boolean; hostId: string; hostLabel?: string;
}) {
  const palette = useUi(theme, compact);
  return <TokensProvider value={palette}>
    <ScrollView contentContainerStyle={{ padding: compact ? SPACE.md : SPACE.section, gap: SPACE.md }}>
      <PageHeading title="Env Catalog" caption={hostLabel} compact={compact}
        colors={{ fg: theme.colors.foreground, muted: theme.colors.foregroundMuted, border: theme.colors.border }} />
      <EnvCatalogue hostId={hostId} />
    </ScrollView>
  </TokensProvider>;
}
