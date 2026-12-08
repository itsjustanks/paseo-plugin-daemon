// Read-only native proof. Never creates an agent or echoes prompts/config/secrets.
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const [sdkRoot, serverRoot, endpoint] = process.argv.slice(2);
if (!sdkRoot || !serverRoot || !endpoint) throw Error("Usage: node instruction-readback.mjs <installed-client-dist> <installed-server-agent-dir> <ws-endpoint>");
const {createPaseoClient} = await import(pathToFileURL(resolve(sdkRoot, "index.js")).href);
const {composeAgentSystemPrompt} = await import(pathToFileURL(resolve(serverRoot, "system-prompt.js")).href);
const client = createPaseoClient({url: endpoint, clientId: "superpowers-instruction-readback", connectTimeoutMs: 5000, reconnect: {enabled: false},
  logger: {debug(){},info(){},warn(){},error(){}}});
try {
  await client.connect();
  const {config} = await client.config.get();
  const appended = config.appendSystemPrompt ?? "";
  const native = composeAgentSystemPrompt({systemPrompt: "", daemonAppendSystemPrompt: appended});
  const report = {readViaPublicSdk: true, appendedChars: appended.length, profileCount: config.agentProfiles?.length ?? 0,
    appendedReachesNativeComposition: !!appended.trim() && native === appended.trim(), agentStarted: false, preferencesWritten: false};
  console.log(JSON.stringify(report));
} finally { await client.close(); }
