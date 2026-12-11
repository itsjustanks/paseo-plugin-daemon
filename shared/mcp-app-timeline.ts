import { byteLength } from "./request-matching";
import { z } from "zod";
import { appHtml, appUri, object, toolAppUri } from "./mcp-apps";

export const appRowSchema = z.object({
  name: z.string(),
  callId: z.string(),
  uri: appUri,
  input: z.record(z.string(), z.json()),
  result: z.record(z.string(), z.json()),
});
export type AppRow = z.infer<typeof appRowSchema>;

export function inlineApp(result: unknown, uri: string) {
  const blocks = object(result).content;
  if (!Array.isArray(blocks)) return undefined;
  const matches = blocks.filter(
    (b) => object(b).type === "resource" && appHtml(object(b).resource, uri),
  );
  return matches.length === 1 ? appHtml(matches[0].resource, uri) : undefined;
}
/** A provider-returned embedded resource has its own provenance. Never promote chat text,
 * a URL in arguments, or an unqualified tool into executable HTML. */
export function transformMcpApp({
  phase,
  item: raw,
}: {
  phase: string;
  item: unknown;
}) {
  const item = object(raw);
  if (
    phase !== "complete" ||
    item.type !== "tool_call" ||
    item.status !== "completed" ||
    item.error ||
    typeof item.name !== "string" ||
    !/^(?:mcp__[\w-]+__[\w-]+|[\w-]+\.[\w-]+)$/.test(item.name)
  )
    return;
  const detail = object(item.detail),
    result = object(detail.output);
  if (
    detail.type !== "unknown" ||
    result.isError ||
    !Array.isArray(result.content)
  )
    return;
  const resources = result.content
    .map((b) =>
      object(b).type === "resource" ? object(object(b).resource) : null,
    )
    .filter(
      (r) =>
        r && appUri.safeParse(r.uri).success && appHtml(r, r.uri as string),
    );
  if (resources.length !== 1) return;
  const uri = resources[0]!.uri;
  if (toolAppUri(result) && toolAppUri(result) !== uri) return;
  // The public plugin timeline has a bounded payload. Keep the stock tool row when it won't fit.
  const data = {
    name: item.name,
    callId: item.callId,
    uri,
    input: detail.input ?? {},
    result,
  };
  const serialized = JSON.stringify(data);
  if (serialized.length > 64000 || byteLength(serialized) > 64000) return;
  const parsed = appRowSchema.safeParse(data);
  if (parsed.success)
    return {
      items: [
        {
          type: "plugin" as const,
          kind: "mcp-app-result",
          version: 1,
          data: parsed.data,
        },
      ],
    };
}
