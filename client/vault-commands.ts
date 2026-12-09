import type { PluginClientContext } from "@getpaseo/plugin/client";
import { vaultRequest } from "../shared/vault-access";

let requestSequence = 0;

/** Parent calls once after registering the env-catalog screen. No secret enters a command. */
export function registerVaultAccessCommands(client: PluginClientContext) {
  client.addSlashCommand({ name: "vault", description: "Open this host’s Secrets (names only until explicit issuance)",
    argumentHint: "", context: "agent", onSubmit({ openScreen }) { openScreen({ screenId: "env-catalog" }); } });
  client.addSlashCommand({ name: "vault-request", description: "Open a masked credential-entry form; pass only name, kind and purpose",
    argumentHint: '{"name":"EXAMPLE_KEY","kind":"secret","purpose":"Connect the example service"}', context: "agent",
    onSubmit({ args, openScreen }) {
      let request;
      try { request = vaultRequest.strict().parse(JSON.parse(args)); }
      catch { throw Error("Pass JSON containing one name, kind and purpose. Never put credential values in this command."); }
      openScreen({ screenId: "env-catalog", params: { ...request, requestId: `${Date.now()}-${++requestSequence}` } });
    } });
}
