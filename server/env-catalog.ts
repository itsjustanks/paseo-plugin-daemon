import type { PluginServerContext } from "@getpaseo/plugin/server";
import { envCatalogue, issueCredential, saveCredential, removeCredential, credentialHistory } from "../shared/env-catalog";
import { existsSync } from "node:fs";
import { Vault, vaultPaths } from "./vault";

function withVault<T>(run: (vault: Vault) => T) {
  const vault = Vault.open();
  try { return run(vault); } finally { vault.close(); }
}

export function registerEnvCatalogue(server: PluginServerContext) {
  server.handle(envCatalogue, ({ query, kind }) => {
    try {
      if (!existsSync(vaultPaths().database)) return { available: Boolean(process.getBuiltinModule?.("node:sqlite")), entries: [] };
      return { available: true, entries: withVault(vault => vault.labels().filter(row => (!kind || row.kind === kind) && (!query || row.name.toLowerCase().includes(query.toLowerCase())))) };
    }
    catch { return { available: false, entries: [] }; }
  });
  server.handle(issueCredential, (input) => {
    const parsed = issueCredential.input.safeParse(input);
    if (!parsed.success) throw Error("Provide one credential name and an explicit purpose.");
    const { name, purpose } = parsed.data;
    try { return withVault(vault => vault.issue(name, purpose)); } catch { throw Error("Unable to open this credential."); }
  });
  server.handle(credentialHistory, ({ name }) => withVault(vault => vault.history(name)));
  server.handle(removeCredential, ({ name, expectedRevision }) => {
    try { withVault(vault => vault.remove(name, expectedRevision)); }
    catch { throw Error("Removal failed. Reopen the credential and check its revision."); }
    return { ok: true as const };
  });
  server.handle(saveCredential, ({ record, expectedRevision }) => {
    try { withVault(vault => vault.save(record, expectedRevision)); } catch { throw Error("Save failed. Refresh and check the account fields."); }
    return { ok: true as const };
  });
}
