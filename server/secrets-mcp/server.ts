import { randomBytes } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { brokerCall } from "./client";

const name = z.string().min(1).max(256);
const kind = z.enum(["secret", "ssh", "ftp", "login"]);
const field = z.enum([
  "value",
  "host",
  "port",
  "username",
  "privateKey",
  "passphrase",
  "fingerprint",
  "protocol",
  "password",
  "root",
  "url",
]);
const statuses = z.enum([
  "pending",
  "denied",
  "expired",
  "unavailable",
  "delivered",
]);
const searchResponse = z.object({
  ok: z.literal(true),
  entries: z.array(z.object({ name, kind })).max(50),
  hasMore: z.boolean().optional(),
});
const pendingResponse = z.object({
  ok: z.literal(true),
  requestId: z.string().min(1).max(128),
  status: z.literal("pending"),
  expiresAt: z.number().finite(),
});
const collectResponse = z.object({
  ok: z.literal(true),
  status: statuses,
  value: z.union([z.string().max(65536), z.number().finite()]).optional(),
});
const text = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value) }],
});

/** Capability is closure-private, generated once for this stdio process, never accepted from tools. */
export function createSecretsMcp(socketPath: string) {
  const session = randomBytes(32).toString("hex");
  const server = new McpServer(
    { name: "superpowers-secrets", version: "1.0.0" },
    {
      instructions:
        "Search this host's independent Secrets vault by label/kind. Request one exact named field with a short non-secret purpose; the owner must explicitly approve each request in Secrets. Collect only that request; pending is not approval, delivered values are single-use. Do not print, log or store delivered values in chat, files or telemetry. Missing credential: ask the owner to use /vault-request with name, kind and purpose only; the owner types into the masked form. Never put a value in slash arguments.",
    }
  );
  const safe = (work: () => Promise<unknown>) => async () => {
    try {
      return text(await work());
    } catch {
      return {
        ...text({
          error:
            "Secrets operation unavailable. No automatic retry was made; check the owning host.",
        }),
        isError: true,
      };
    }
  };
  server.registerTool(
    "secrets_search",
    {
      description:
        "Find labels and kinds on this host only; never returns values or private account fields.",
      inputSchema: z
        .object({
          query: z.string().trim().max(120).optional(),
          kind: kind.optional(),
          limit: z.number().int().min(1).max(50).default(20),
        })
        .strict(),
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (input) =>
      safe(async () => {
        const result = searchResponse.parse(
          await brokerCall(socketPath, { op: "search", ...input })
        );
        return { ...result, entries: result.entries.slice(0, input.limit) };
      })()
  );
  server.registerTool(
    "secrets_request",
    {
      description:
        "Ask the owner to approve ONE field from ONE exact credential for this purpose. Never grants approval or returns a value.",
      inputSchema: z
        .object({ name, field, purpose: z.string().trim().min(1).max(240) })
        .strict(),
      annotations: {
        readOnlyHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (input) =>
      safe(async () =>
        pendingResponse.parse(
          await brokerCall(socketPath, { op: "request", session, ...input })
        )
      )()
  );
  server.registerTool(
    "secrets_collect",
    {
      description:
        "Collect one explicitly approved field for a request made by this MCP process. Pending/denied/expired return no value; delivered is consumed once.",
      inputSchema: z.object({ requestId: z.string().min(1).max(128) }).strict(),
      annotations: {
        readOnlyHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (input) =>
      safe(async () => {
        const result = collectResponse.parse(
          await brokerCall(socketPath, { op: "collect", session, ...input })
        );
        if (result.status !== "delivered")
          return { ok: true, status: result.status };
        if (result.value === undefined) throw Error("Missing field");
        return { ok: true, status: "delivered", value: result.value };
      })()
  );
  return server;
}
