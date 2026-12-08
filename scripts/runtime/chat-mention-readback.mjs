// Public metadata-only proof. Never fetch timelines or print IDs/titles/config/chat bodies.
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const [clientDist, endpoint] = process.argv.slice(2);
if (!clientDist || !endpoint)
  throw Error("Provide installed public client dist and endpoint");
const { createPaseoClient } = await import(
  pathToFileURL(resolve(clientDist, "index.js")).href
);
const client = createPaseoClient({
  url: endpoint,
  clientId: "superpowers-mention-metadata-proof",
  connectTimeoutMs: 5000,
  reconnect: { enabled: false },
  logger: { debug() {}, info() {}, warn() {}, error() {} },
});
try {
  await client.connect();
  const page = await client.agents.list({
    includeBackground: false,
    filter: {
      includeArchived: false,
      includeInternal: false,
      includeBackground: false,
    },
    sort: [{ key: "updated_at", direction: "desc" }],
    page: { limit: 200 },
  });
  const local = page.entries.find(
    (entry) =>
      entry.agent &&
      !entry.agent.archivedAt &&
      !entry.agent.internal &&
      !entry.agent.background
  );
  const exact = local
    ? await client.agents.ref(local.agent.id).refresh()
    : null;
  console.log(
    JSON.stringify({
      publicSdk: true,
      metadataRows: page.entries.length,
      hasMore: page.pageInfo?.hasMore ?? null,
      ordinaryRowObserved: !!local,
      exactMetadataRead: !!exact?.agent,
      exactIdMatches: !!local && exact?.agent?.id === local.agent.id,
      fields: local ? ["id", "title", "workspaceId"] : [],
      timelineFetches: 0,
      agentStarts: 0,
      writes: 0,
    })
  );
} finally {
  await client.close();
}
