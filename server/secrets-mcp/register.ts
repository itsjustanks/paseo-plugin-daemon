import type { PluginServerContext } from "@getpaseo/plugin/server";
import { isAbsolute } from "node:path";
import { stat } from "node:fs/promises";
import { resolveToolProvider } from "../cross-daemon/agent-injection.server";
export const SECRETS_MCP_ID = "superpowers-secrets";
export type SecretsMcpOptions = {
  enabled(): Promise<boolean>;
  socketPath(): Promise<string>;
  /** Trusted parent-installed artifact; never taken from agent/tool arguments. */
  entryPath: string | (() => Promise<string>);
};
async function bounded<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error("Not ready")), 2000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
/** Public per-new-chat hook. Off/error/internal/unsupported/collision paths preserve the request. */
export function registerSecretsMcp(
  server: PluginServerContext,
  options: SecretsMcpOptions
): () => void {
  let closed = false;
  const remove = server.before("agent.create", async ({ request }, context) => {
    if (
      closed ||
      request.config.internal ||
      request.config.mcpServers?.[SECRETS_MCP_ID]
    )
      return request;
    try {
      return await bounded(
        (async () => {
          if (!(await options.enabled())) return request;
          let provider = resolveToolProvider(request.config.provider);
          if (!provider) {
            const { config } = await context.paseo.config.get();
            provider = resolveToolProvider(
              request.config.provider,
              config.providers
            );
          }
          if (!provider || context.signal.aborted) return request;
          const entry =
            typeof options.entryPath === "string"
              ? options.entryPath
              : await options.entryPath();
          if (
            !isAbsolute(entry) ||
            !entry.endsWith(".cjs") ||
            !(await stat(entry)).isFile()
          )
            return request;
          const socket = await options.socketPath();
          if (
            !isAbsolute(socket) ||
            socket.includes("\0") ||
            Buffer.byteLength(socket) > 1024 ||
            closed ||
            context.signal.aborted
          )
            return request;
          return {
            ...request,
            config: {
              ...request.config,
              mcpServers: {
                ...request.config.mcpServers,
                [SECRETS_MCP_ID]: {
                  type: "stdio" as const,
                  command: process.execPath,
                  args: [entry],
                  env: {
                    SUPERPOWERS_SECRETS_SOCKET: socket,
                    ELECTRON_RUN_AS_NODE: "1",
                    NODE_OPTIONS: "",
                    NODE_PATH: "",
                  },
                },
              },
            },
          };
        })()
      );
    } catch {
      return request;
    }
  });
  return () => {
    closed = true;
    remove();
  };
}
