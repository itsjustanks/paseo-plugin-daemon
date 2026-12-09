import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { credentialLabel } from "./vault-record";

export const MAX_TRANSFER_BYTES = 2 * 1024 * 1024;
export const MAX_TRANSFER_RECORDS = 1000;

const host = z.object({ hostId: z.string().min(1).max(256) });
const content = z.string().min(1).max(MAX_TRANSFER_BYTES);
const revision = z.string().regex(/^\d{13}\.[a-f0-9]{64}$/);
const count = z.number().int().nonnegative();
const approval = z.object({ revision, confirmed: z.literal(true) });

export const transferFormat = z.enum(["env", "json"]);
export type TransferFormat = z.infer<typeof transferFormat>;

export const previewVaultImport = defineRpc({
  name: "daemon-link.credentials.transfer.import-preview",
  input: host.extend({ content }),
  output: z.object({
    revision,
    entries: z.array(credentialLabel.extend({ existing: z.boolean() })).max(MAX_TRANSFER_RECORDS),
  }),
});
export const applyVaultImport = defineRpc({
  name: "daemon-link.credentials.transfer.import-apply",
  input: host.extend({ content, overwrite: z.boolean().default(false), ...approval.shape }),
  output: z.object({ added: count, skipped: count, overwritten: count }),
});
export const previewVaultExport = defineRpc({
  name: "daemon-link.credentials.transfer.export-preview",
  input: host.extend({ format: transferFormat }),
  output: z.object({ revision: revision.nullable(), count }),
});
export const issueVaultExport = defineRpc({
  name: "daemon-link.credentials.transfer.export-issue",
  input: host.extend({ format: transferFormat, purpose: z.string().trim().min(1).max(240), ...approval.shape }),
  output: z.object({ content }),
});
