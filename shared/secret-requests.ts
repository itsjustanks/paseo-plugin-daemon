import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { kinds } from "./vault-record";
export const secretRequestRow = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(kinds),
  field: z.string(),
  purpose: z.string(),
  expiresAt: z.number(),
  origin: z.string(),
  hostScope: z.string(),
});
/** Metadata only. Only the host's authenticated plugin UI may decide; never expose over MCP. */
export const secretRequests = defineRpc({
  name: "daemon-link.secrets.requests",
  input: z.object({}),
  output: z.object({ requests: z.array(secretRequestRow) }),
});
export const decideSecretRequest = defineRpc({
  name: "daemon-link.secrets.decide",
  input: z
    .object({
      id: z.string().regex(/^[a-f0-9]{64}$/),
      decision: z.enum(["approve", "deny"]),
    })
    .strict(),
  output: z.object({ ok: z.literal(true) }),
});
const session = z.string().regex(/^[a-f0-9]{64}$/);
export const secretWire = z.discriminatedUnion("op", [
  z
    .object({
      op: z.literal("search"),
      query: z.string().max(256).optional(),
      kind: z.enum(kinds).optional(),
      limit: z.number().int().min(1).max(50).default(20),
    })
    .strict(),
  z
    .object({
      op: z.literal("request"),
      session,
      name: z.string().min(1).max(256),
      field: z.string().min(1).max(32),
      purpose: z.string().trim().min(1).max(240),
    })
    .strict(),
  z
    .object({
      op: z.literal("collect"),
      session,
      requestId: z.string().regex(/^[a-f0-9]{64}$/),
    })
    .strict(),
]);
export type SecretWire = z.output<typeof secretWire>;
