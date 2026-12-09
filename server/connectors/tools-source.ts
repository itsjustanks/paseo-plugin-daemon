import { createHash, createHmac, randomBytes } from "node:crypto";
import type { ConnectorScope } from "../../shared/connectors/scope";
import { definitionKey } from "./report-cache";
import type { McpDef } from "./handlers";

// This key never leaves the subprocess. The public join key doesn't expose a
// reusable digest of configured credentials. Scoped lists are session-local.
const matchSecret = randomBytes(32);

export function toolSourceId(scope: ConnectorScope, origin: string, name: string): string {
  return createHash("sha256").update(JSON.stringify([scope, origin, name])).digest("hex").slice(0, 24);
}

export function toolListingKey(scope: ConnectorScope, origin: string, name: string, definition: McpDef): string {
  return createHmac("sha256", matchSecret)
    .update(JSON.stringify([toolSourceId(scope, origin, name), definitionKey(definition)]))
    .digest("hex");
}
