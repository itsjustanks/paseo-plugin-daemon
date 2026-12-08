import { isAbsolute, win32 } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import type { PaseoApi } from "@getpaseo/client";
import { checkoutSchema, workspaceCheckout } from "../../shared/machine-checkout";
import { workerKey } from "../../shared/thread-machine";

export type WorkerRequest = { workspaceId: string; workerId: string; origin: string; provider: string; task: string;
  source?: { commit: string | null; changed: boolean } | null };
type Connection = { connect(): Promise<void>; close(): Promise<void>; invokePluginRpc(id: string, name: string, input: object): Promise<unknown> };

// Use the running daemon's public Node SDK. Earlier Paseo releases can still load the plugin.
async function withMachine<T>(link: string, signal: AbortSignal, perform: (connection: Connection, api: PaseoApi) => Promise<T>) {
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
    signal.throwIfAborted();
    return await perform(connection, api);
  } finally {
    signal.removeEventListener("abort", close);
    try { await api.dispose(); } finally { await connection.close(); }
  }
}

export function inspectPeerCheckout(link: string, workspaceId: string, signal: AbortSignal) {
  return withMachine(link, signal, async connection => checkoutSchema.parse(
    await connection.invokePluginRpc("daemon-link", workspaceCheckout.name, { workspaceId })));
}

export function machineWorkerPrompt(job: WorkerRequest): string {
  const commit = job.source?.commit;
  const evidence = commit ? "The originating chat was at commit " + commit + "." : "The originating revision is unknown.";
  const changes = job.source?.changed ? " It also had working changes that were not transferred." : "";
  return evidence + changes + " Use this selected workspace. For tasks requiring the same files, verify the revision and required inputs first. Report any mismatch that affects the task.\n\n" + job.task;
}

export function startMachineWorker(link: string, job: WorkerRequest, signal: AbortSignal, beforeCreate: () => Promise<void>) {
  return withMachine(link, signal, async (_connection, api) => {
    const workspace = api.workspaces.ref(job.workspaceId);
    const row = await workspace.refresh();
    if (!row?.workspaceDirectory || !(isAbsolute(row.workspaceDirectory) || win32.isAbsolute(row.workspaceDirectory)) || row.archivingAt || ("background" in row && row.background))
      throw Error("Remote workspace unavailable");
    // Validate the native directory on the destination before any agent creation.
    const checkout = checkoutSchema.parse(await _connection.invokePluginRpc("daemon-link", workspaceCheckout.name, { workspaceId: job.workspaceId }));
    if (checkout.state === "unknown" || !(isAbsolute(checkout.directory) || win32.isAbsolute(checkout.directory))) throw Error("Remote checkout unavailable");
    await beforeCreate();
    signal.throwIfAborted();
    // Supplying both IDs lets Paseo reconcile a lost create acknowledgement on this same turn.
    const agent = await workspace.agents.create({
      agentId: job.workerId, idempotencyKey: job.workerId, clientMessageId: job.workerId,
      metadata: { [workerKey]: job.origin }, config: { provider: job.provider },
      title: "Machine task", prompt: machineWorkerPrompt(job),
    } as Parameters<typeof workspace.agents.create>[0]);
    if (agent.id !== job.workerId) throw Error("Unexpected machine worker identity");
  });
}
