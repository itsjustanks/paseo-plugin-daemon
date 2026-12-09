import { useRef } from "react";
import { VaultTransfer } from "./vault-transfer";
import { SecretAccess } from "./secret-access";
import { ScrollView, Text } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import type { VaultRequest } from "../shared/vault-access";
import { EnvCatalogue } from "./connectors/env-catalog";
import { TokensProvider, useUi } from "./connectors/ui";
import { PageLayout } from "./page-layout";
import { PageHeading } from "./page-heading";
import { SPACE } from "./design";

export function CataloguePage({ theme, compact, hostId, hostLabel, request, destination = "inline" }: {
  theme: PluginTheme; compact: boolean; hostId: string; hostLabel?: string; request?: VaultRequest;
  destination?: "inline" | "credentials" | "agent-access" | "import-export";
}) {
  const palette = useUi(theme, compact);
  const host = { hostId, hostLabel };
  const scroll = useRef<ScrollView>(null);
  return <TokensProvider value={palette}>
    <PageLayout compact={compact}>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" style={{ minWidth: 0 }}
        contentContainerStyle={{ gap: SPACE.row, paddingBottom: SPACE.md }}>
        {request && <Text style={palette.text.caption}>Request purpose: {request.purpose}</Text>}
        {destination === "agent-access" || destination === "import-export" ? <>
          <PageHeading title={destination === "agent-access" ? "Agent access" : "Import & export"}
            compact={compact} caption={hostLabel}
            colors={{ fg: palette.color.fg, muted: palette.color.muted, border: palette.color.border }} />
          {destination === "agent-access" ? <SecretAccess {...host} standalone />
            : <VaultTransfer {...host} theme={theme} compact={compact} />}
        </> : <EnvCatalogue {...host} showHeading request={request}
          title={destination === "credentials" ? "Credentials" : "Secrets"}
          onPageTurn={() => scroll.current?.scrollTo?.({ y: 0, animated: false })}
          agentAccess={destination === "inline" ? <SecretAccess key={hostId} {...host} /> : undefined} />}
      </ScrollView>
    </PageLayout>
  </TokensProvider>;
}
