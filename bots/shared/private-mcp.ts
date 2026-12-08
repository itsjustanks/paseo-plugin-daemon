import { z } from "zod";

const text = z.string().trim().min(1).max(2048);
const connection = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("http"), url: text }),
  z.strictObject({ type: z.literal("stdio"), command: text, args: z.array(z.string().max(2048)).max(64) }),
]);
export const mcpServer = z.strictObject({
  name: z.string().trim().min(1).max(80), enabled: z.boolean(), connection,
});
export const mcpEntry = mcpServer.extend({ id: z.string(), version: z.number().int().positive() });
const entryRevision = { id: z.uuid(), version: z.number().int().positive() };
export const mcpChange = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("create"), server: mcpServer }),
  z.strictObject({ action: z.literal("edit"), ...entryRevision, patch: mcpServer.partial() }),
  z.strictObject({ action: z.literal("delete"), ...entryRevision }),
]);
export const mcpToolInput = z.strictObject({
  change: z.union([z.strictObject({ action: z.literal("list") }), mcpChange]),
  replace: z.uuid().optional(),
});
export const mcpReview = z.object({
  kind: z.literal("mcp.change"), action: z.enum(["create", "edit", "delete"]), botName: z.string(),
  before: mcpEntry.optional(), after: mcpEntry.optional(),
});
export const mcpStatus = z.enum(["pending", "applied", "unsupported", "failed"]);

export type McpServer = z.infer<typeof mcpServer>;
export type McpEntry = z.infer<typeof mcpEntry>;
export type McpChange = z.infer<typeof mcpChange>;
export type McpReview = z.infer<typeof mcpReview>;
export type McpStatus = z.infer<typeof mcpStatus>;
export type McpConfig = { revision: number; servers: McpEntry[] };
