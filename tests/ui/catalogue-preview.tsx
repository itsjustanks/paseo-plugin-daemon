import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { PluginClientContext, PluginClientSlashCommandContribution, PluginTheme } from "@getpaseo/plugin/client";
import { EnvCatalogueScreen } from "../../client/vault-screen";
import { CataloguePage } from "../../client/catalogue-page";
import { registerVaultAccessCommands } from "../../client/vault-commands";
import { FixtureHost } from "./catalogue-plugin";

const theme: PluginTheme = { colors: {
  surface0: "#fafafa", surface1: "#ffffff", surface2: "#f4f4f5", border: "#e4e4e7",
  foreground: "#18181b", foregroundMuted: "#71717a", accent: "#27272a", accentForeground: "#ffffff",
  statusDanger: "#b91c1c", statusWarning: "#a16207", statusSuccess: "#15803d",
} };
const queryClient = new QueryClient();
const hosts = [
  { id: "fixture-owner", label: "Development host" },
  { id: "fixture-secondary", label: "Secondary host" },
];
const commands = new Map<string, PluginClientSlashCommandContribution>();
registerVaultAccessCommands({
  addSlashCommand(command: PluginClientSlashCommandContribution) { commands.set(command.name, command); },
} as PluginClientContext);

function App() {
  const [compact, setCompact] = useState(innerWidth < 640);
  const [hostId, setHostId] = useState(hosts[0].id);
  const [params, setParams] = useState<Record<string, string>>({});
  useEffect(() => {
    const resize = () => setCompact(innerWidth < 640);
    addEventListener("resize", resize);
    return () => removeEventListener("resize", resize);
  }, []);
  const host = hosts.find(item => item.id === hostId)!;
  function requestCredential() {
    const command = commands.get("vault-request");
    if (command?.context !== "agent") return;
    const input = { name: "SYNTHETIC_NEW", kind: "secret", purpose: "Verify the masked request form" };
    command.onSubmit({
      args: JSON.stringify(input),
      openScreen: ({ params: next }) => setParams(next ?? {}),
    } as Parameters<typeof command.onSubmit>[0]);
  }
  return <QueryClientProvider client={queryClient}>
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, padding: "8px 16px", borderBottom: "1px solid #e4e4e7" }}>
      <label>Host <select value={hostId} onChange={event => setHostId(event.target.value)}>
        {hosts.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select></label>
      <button onClick={requestCredential}>Run /vault-request</button>
    </div>
    <FixtureHost.Provider value={host.id}>
      {new URLSearchParams(location.search).has("inline")
        ? <CataloguePage theme={theme} compact={compact} hostId={host.id} hostLabel={host.label} />
        : <EnvCatalogueScreen theme={theme} host={host} layout={{ compact, platform: "web" }} params={params} />}
    </FixtureHost.Provider>
  </QueryClientProvider>;
}

createRoot(document.getElementById("root")!).render(<App />);
