import { existsSync } from "node:fs";
import { Vault, vaultPaths } from "./vault";
import type { ModalTokens } from "../shared/modal-setup";

const label = "Paseo Tools Modal account";
function modalVaultPaths() {
  const paths = vaultPaths();
  return { database: paths.database + ".modal", key: paths.key + ".modal" };
}
export class ModalAccount {
  // Keep account changes behind Modal verification, including when the general vault is edited.
  constructor(private readonly paths = modalVaultPaths()) {}
  private read<T>(fn: (vault: Vault) => T, fallback: T): T {
    if (!existsSync(this.paths.database)) return fallback;
    const vault = Vault.open(this.paths);
    try { return fn(vault); } finally { vault.close(); }
  }
  revision() { return this.read(vault => vault.revision(label), null); }
  tokens(): ModalTokens | null {
    return this.read(vault => {
      if (!vault.revision(label)) return null;
      const record = vault.issue(label);
      if (record.kind !== "login") throw Error("Review the saved Modal account.");
      return { tokenId: String(record.access!.username), tokenSecret: String(record.access!.password) };
    }, null);
  }
  save(tokens: ModalTokens | null, revision: string | null) {
    const vault = Vault.open(this.paths);
    try {
      if (tokens) vault.save({ name: label, kind: "login", value: null, access: { url: "https://modal.com", username: tokens.tokenId,
        password: tokens.tokenSecret }, createdAt: "", updatedAt: "" }, revision);
      else vault.remove(label, revision);
      return vault.revision(label);
    } finally { vault.close(); }
  }
}

export async function modalClient(tokens: ModalTokens | null = new ModalAccount().tokens()) {
  const { ModalClient } = await import("modal");
  return new ModalClient(tokens ?? {});
}
