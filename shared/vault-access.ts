import { z } from "zod";
import { kinds } from "./vault-record";

/** Only non-secret intent belongs in a URL or agent-generated request. */
export const vaultRequest = z.object({
  name: z.string().trim().min(1).max(256),
  purpose: z.string().trim().min(1).max(240),
  kind: z.enum(kinds).default("secret"),
});
export type VaultRequest = z.infer<typeof vaultRequest>;
