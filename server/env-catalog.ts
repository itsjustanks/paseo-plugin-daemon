import type { PluginServerContext } from "@getpaseo/plugin/server";
import { envCatalogue, issueCredential, saveCredential } from "../shared/env-catalog";
import { existsSync } from "node:fs";
import { Vault, vaultPaths } from "./vault";

function withVault<T>(run: (vault: Vault) => T) {
  const vault = Vault.open();
  try { return run(vault); } finally { vault.close(); }
}

export function registerEnvCatalogue(server: PluginServerContext) {
  server.handle(envCatalogue, () => {
    try {
      if (!existsSync(vaultPaths().database)) return { available: Boolean(process.getBuiltinModule?.("node:sqlite")), entries: [] };
      return { available: true, entries: withVault(vault => vault.labels()) };
    }
    catch { return { available: false, entries: [] }; }
  });
  server.handle(issueCredential, ({ name }) => {
    try { return withVault(vault => vault.issue(name)); } catch { throw Error("Unable to open this credential."); }
  });
  server.handle(saveCredential, ({ record, expectedRevision }) => {
    try { withVault(vault => vault.save(record, expectedRevision)); } catch { throw Error("Save failed. Refresh and check the account fields."); }
    return { ok: true as const };
  });
}
