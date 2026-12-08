import { createHostClient, createHostChannelTransport } from "@getpaseo/client/node";
import { randomUUID } from "node:crypto";

export const PLUGIN_ID = "daemon-link";

/**
 * Invoke a plugin RPC on a remote host through the local daemon's host relay.
 * `origin` is a connected DaemonClient to the local daemon.
 */
export async function invokeRemotePluginRpc(
  origin: ReturnType<typeof createHostClient>,
  serverId: string,
  method: string,
  input: unknown,
): Promise<unknown> {
  const scopeId = randomUUID();
  const routeId = await origin.openHostRoute(serverId, scopeId);
  const remote = createHostClient("127.0.0.1:6767", {
    clientId: scopeId,
    transportFactory: createHostChannelTransport(origin, serverId, scopeId, routeId),
    reconnect: { enabled: false },
  });
  try {
    await remote.connect();
    return await remote.invokePluginRpc(PLUGIN_ID, method, input);
  } finally {
    await remote.close();
  }
}
