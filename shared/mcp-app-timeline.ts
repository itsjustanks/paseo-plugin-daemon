import { byteLength } from "./request-matching";
import { z } from "zod";
import type {
  AgentServer,
  McpToolInventoryEntry,
} from "./connectors/contracts";
import { APP_MIME, appHtml, appUri, object, toolAppUri } from "./mcp-apps";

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
  const linked = result.content.filter(
    (b) =>
      object(b).type === "resource_link" && object(b).mimeType === APP_MIME,
  );
  if (resources.length > 1 || linked.length > 1) return;
  const declared = toolAppUri(result);
  const embeddedUri = resources[0]?.uri;
  const linkedUri = linked.length ? object(linked[0]).uri : undefined;
  const uri = embeddedUri ?? linkedUri ?? declared;
  if (
    !appUri.safeParse(uri).success ||
    (linked.length && linkedUri !== uri) ||
    (declared && declared !== uri)
  )
    return;
  // An invalid or unsupported embedded resource must not become a remote load.
  if (!embeddedUri && result.content.some((b) => object(b).type === "resource"))
    return;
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

/** Bind a link to the current chat configuration only after the reader requests a lookup. */
export function currentAppSource(
  name: string,
  uri: string,
  servers: readonly AgentServer[],
  inventory: readonly McpToolInventoryEntry[],
) {
  const matches = servers.filter(
    (s) => name.startsWith(`mcp__${s.name}__`) || name.startsWith(`${s.name}.`),
  );
  if (matches.length !== 1) return;
  const [server] = matches;
  if (
    server.transport !== "http" ||
    server.enabled.state !== "enabled" ||
    !server.listingKey ||
    server.shadows?.length
  )
    return;
  const prefix = name.startsWith(`mcp__${server.name}__`)
    ? `mcp__${server.name}__`
    : `${server.name}.`;
  const tool = name.slice(prefix.length);
  const rows = inventory.filter(
    (r) =>
      r.listingKey === server.listingKey &&
      r.name === server.name &&
      r.scope === server.scope,
  );
  if (
    rows.length !== 1 ||
    rows[0].kind !== "listed" ||
    rows[0].transport !== "http" ||
    rows[0].stale ||
    !rows[0].tools.some((t) => t.name === tool && t.appUri === uri)
  )
    return;
  return {
    scope: server.scope,
    name: server.name,
    source: { listingKey: server.listingKey, tool, uri },
  };
}
