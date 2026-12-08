import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { credentialLabel, recordSchema, kinds } from "./vault-record";

export const envCatalogue = defineRpc({ name: "daemon-link.credentials.list", input: z.object({ query: z.string().max(256).optional(), kind: z.enum(kinds).optional() }), output: z.object({ available: z.boolean(), entries: z.array(credentialLabel) }) });
export const issueCredential = defineRpc({ name: "daemon-link.credentials.issue", input: z.object({ name: credentialLabel.shape.name, purpose: z.string().trim().min(1).max(240) }), output: recordSchema });
export const saveCredential = defineRpc({ name: "daemon-link.credentials.save", input: z.object({
  record: recordSchema, expectedRevision: z.string().nullable(),
}), output: z.object({ ok: z.literal(true) }) });

export const removeCredential = defineRpc({ name: "daemon-link.credentials.remove",
  input: z.object({ name: credentialLabel.shape.name, expectedRevision: z.string().min(1) }),
  output: z.object({ ok: z.literal(true) }) });
export const credentialHistory = defineRpc({ name: "daemon-link.credentials.history",
  input: z.object({ name: credentialLabel.shape.name }),
  output: z.array(z.object({ at: z.string(), action: z.string(), purpose: z.string().nullish() })) });
