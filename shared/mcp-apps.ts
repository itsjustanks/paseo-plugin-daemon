import { z } from "zod";
import { defineRpc } from "@getpaseo/plugin";

export const APP_MIME = "text/html;profile=mcp-app";
export const APP_CAPABILITIES = {
  extensions: { "io.modelcontextprotocol/ui": { mimeTypes: [APP_MIME] } },
};
export const APP_VERSION = "2026-01-26";
export const appUri = z
  .string()
  .max(512)
  .regex(/^ui:\/\/[^\s?#]+$/);
const html = z
  .string()
  .min(1)
  .max(1024 * 1024);
export function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
export function toolAppUri(tool: unknown): string | undefined {
  const meta = object(object(tool)._meta);
  const ui = object(meta.ui);
  const parsed = appUri.safeParse(ui.resourceUri ?? meta["ui/resourceUri"]);
  return parsed.success ? parsed.data : undefined;
}
export function appHtml(resource: unknown, uri: string): string | undefined {
  const r = object(resource);
  if (r.uri !== uri || r.mimeType !== APP_MIME) return undefined;
  const parsed = html.safeParse(r.text);
  return parsed.success ? parsed.data : undefined;
}
export const appSource = z.object({
  listingKey: z.string().regex(/^[0-9a-f]{64}$/),
  tool: z.string().min(1).max(128),
  uri: appUri,
});
export type AppSource = z.infer<typeof appSource>;
const token = z.string().uuid();
export const openMcpApp = defineRpc({
  name: "daemon-link.mcp-app.open",
  input: appSource,
  output: z.object({
    session: token,
    html,
    callable: z.array(z.string()).max(256),
  }),
});
export const callMcpApp = defineRpc({
  name: "daemon-link.mcp-app.call",
  input: z.object({
    session: token,
    operation: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    name: z.string().min(1).max(128),
    args: z
      .record(z.string(), z.json())
      .refine((v) => JSON.stringify(v).length <= 8192),
  }),
  output: z.object({ result: z.record(z.string(), z.json()) }),
});
export const closeMcpApp = defineRpc({
  name: "daemon-link.mcp-app.close",
  input: z.object({ session: token }),
  output: z.object({ ok: z.boolean() }),
});
