import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  applyVaultImport, issueVaultExport, MAX_TRANSFER_RECORDS, previewVaultExport, previewVaultImport,
} from "../shared/vault-transfer";
import { Vault, vaultPaths } from "./vault";
import { parseVaultTransfer, serializeVaultTransfer, TransferInputError } from "./vault-transfer-format";

const REVIEW_TTL = 10 * 60_000;

function withVault<T>(paths: ReturnType<typeof vaultPaths>, fallback: string, run: (vault: Vault) => T) {
  try {
    const vault = Vault.open(paths);
    try { return run(vault); } finally { vault.close(); }
  } catch (error) {
    // Parsing, crypto and SQLite errors can contain private inputs or paths.
    throw Error(error instanceof TransferInputError ? error.message : fallback);
  }
}

export function registerVaultTransfers(server: PluginServerContext) {
  // The RPC transport selects the daemon. A review is valid only in this
  // registration, for the selected host, vault, content/format and revisions.
  const secret = randomBytes(32);
  function sign(expiresAt: number, scope: unknown[]) {
    return createHmac("sha256", secret).update(JSON.stringify([expiresAt, ...scope])).digest();
  }
  function plan(scope: unknown[]) {
    const expiresAt = Date.now() + REVIEW_TTL;
    return `${expiresAt}.${sign(expiresAt, scope).toString("hex")}`;
  }
  function verify(revision: string, scope: unknown[]) {
    const [expiry, signature] = revision.split(".");
    const expiresAt = Number(expiry);
    if (expiresAt <= Date.now() || !timingSafeEqual(Buffer.from(signature!, "hex"), sign(expiresAt, scope)))
      throw new TransferInputError("The review expired or changed. Review the transfer again.");
  }

  server.handle(previewVaultImport, input => {
    const parsed = previewVaultImport.input.safeParse(input);
    if (!parsed.success) throw Error("Paste a .env file or a JSON array up to 2 MiB.");
    const { hostId, content } = parsed.data;
    const records = parseVaultTransfer(content);
    const paths = vaultPaths();
    return withVault(paths, "Could not review the import.", vault => {
      const revisions = vault.previewTransferImport(records.map(record => record.name));
      return {
        revision: plan(["import", hostId, paths.database, content, revisions]),
        entries: records.map(({ name, kind }, index) => ({ name, kind, existing: revisions[index] !== null })),
      };
    });
  });
  server.handle(applyVaultImport, input => {
    const parsed = applyVaultImport.input.safeParse(input);
    if (!parsed.success) throw Error("Review the import and confirm it first.");
    const { hostId, content, revision, overwrite } = parsed.data;
    const records = parseVaultTransfer(content);
    const paths = vaultPaths();
    return withVault(paths, "Could not import the credentials. No changes were saved.", vault =>
      vault.applyTransferImport(records, overwrite, revisions =>
        verify(revision, ["import", hostId, paths.database, content, revisions])));
  });
  server.handle(previewVaultExport, input => {
    const parsed = previewVaultExport.input.safeParse(input);
    if (!parsed.success) throw Error("Select an export format.");
    const { hostId, format } = parsed.data;
    const paths = vaultPaths();
    if (!existsSync(paths.database)) return { revision: null, count: 0 };
    return withVault(paths, "Could not review the export.", vault => {
      const { revision, count } = vault.previewTransferExport();
      if (count > MAX_TRANSFER_RECORDS) throw new TransferInputError("This vault exceeds the 1,000-credential transfer limit.");
      return { revision: count ? plan(["export", hostId, paths.database, format, revision]) : null, count };
    });
  });
  server.handle(issueVaultExport, input => {
    const parsed = issueVaultExport.input.safeParse(input);
    if (!parsed.success) throw Error("Review the export and confirm it with a purpose.");
    const { hostId, format, revision, purpose } = parsed.data;
    const paths = vaultPaths();
    if (!existsSync(paths.database)) throw Error("This host has no credentials to export.");
    return withVault(paths, "Could not export the credentials.", vault => ({
      content: vault.issueTransferExport(purpose,
        current => verify(revision, ["export", hostId, paths.database, format, current]),
        records => serializeVaultTransfer(records, format)),
    }));
  });
}
