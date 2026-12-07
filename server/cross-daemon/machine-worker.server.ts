import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import type { PaseoApi } from "@getpaseo/client";
import { workerKey } from "../../shared/thread-machine";

export type WorkerRequest = { workspaceId: string; workerId: string; origin: string; provider: string; task: string };
type Connection = { connect(): Promise<void>; close(): Promise<void> };

// Use the running daemon's public Node SDK. Earlier Paseo releases can still load the plugin.
export async function startMachineWorker(link: string, job: WorkerRequest, signal: AbortSignal, beforeCreate: () => Promise<void>) {
  const sdk = createRequire(process.argv[1]);
  const load = (name: string) => import(pathToFileURL(sdk.resolve(name)).href);
  const [{ createHostClient }, { createPaseoApi }] = await Promise.all([load("@getpaseo/client/node"), load("@getpaseo/client")]);
  const connection: Connection = createHostClient(link, { clientId: randomUUID(), clientType: "cli", connectTimeoutMs: 15_000,
    reconnect: { enabled: false }, suppressSendErrors: true });
  const api: PaseoApi = createPaseoApi(connection, { signal });
  const close = () => { void connection.close().catch(() => {}); };
  signal.addEventListener("abort", close, { once: true });
  try {
    signal.throwIfAborted();
    await connection.connect();
    const workspace = api.workspaces.ref(job.workspaceId);
    const row = await workspace.refresh();
    if (!row?.workspaceDirectory || row.archivingAt || ("background" in row && row.background))
      throw Error("Remote workspace unavailable");
    await beforeCreate();
    signal.throwIfAborted();
    // Supplying both IDs lets Paseo reconcile a lost create acknowledgement on this same turn.
    const agent = await workspace.agents.create({
      agentId: job.workerId, idempotencyKey: job.workerId, clientMessageId: job.workerId,
      metadata: { [workerKey]: job.origin }, config: { provider: job.provider },
      title: "Machine task", prompt: job.task,
    } as Parameters<typeof workspace.agents.create>[0]);
    if (agent.id !== job.workerId) throw Error("Unexpected machine worker identity");
  } finally {
    signal.removeEventListener("abort", close);
    try { await api.dispose(); } finally { await connection.close(); }
  }
}
