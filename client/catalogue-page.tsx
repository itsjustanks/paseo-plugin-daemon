import { SecretAccess } from "./secret-access";
import { ScrollView, Text } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import type { VaultRequest } from "../shared/vault-access";
import { EnvCatalogue } from "./connectors/env-catalog";
import { TokensProvider, useUi } from "./connectors/ui";
import { PageLayout } from "./page-layout";
import { SPACE } from "./design";

export function CataloguePage({ theme, compact, hostId, hostLabel, request }: {
  theme: PluginTheme; compact: boolean; hostId: string; hostLabel?: string; request?: VaultRequest;
}) {
  const palette = useUi(theme, compact);
  return <TokensProvider value={palette}>
    <PageLayout compact={compact}>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ minWidth: 0 }}
        contentContainerStyle={{ gap: SPACE.row, paddingBottom: SPACE.md }}>
        {request && <Text style={palette.text.caption}>Request purpose: {request.purpose}</Text>}
        <EnvCatalogue hostId={hostId} hostLabel={hostLabel} showHeading request={request}
          agentAccess={<SecretAccess key={hostId} hostId={hostId} hostLabel={hostLabel} />} />
      </ScrollView>
    </PageLayout>
  </TokensProvider>;
}
