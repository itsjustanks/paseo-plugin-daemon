import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { credentialLabel, recordSchema } from "./vault-record";

export const envCatalogue = defineRpc({ name: "daemon-link.credentials.list", input: z.object({}), output: z.object({ available: z.boolean(), entries: z.array(credentialLabel) }) });
export const issueCredential = defineRpc({ name: "daemon-link.credentials.issue", input: z.object({ name: credentialLabel.shape.name }), output: recordSchema });
export const saveCredential = defineRpc({ name: "daemon-link.credentials.save", input: z.object({
  record: recordSchema, expectedRevision: z.string().nullable(),
}), output: z.object({ ok: z.literal(true) }) });
