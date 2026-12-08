import { stat } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { secretsReadiness, secretsSettings } from "../shared/secrets-settings";
import { paseoHome } from "./connectors/settings";
import { createPaseoCli } from "./cross-daemon/paseo-cli.server";
import { resolvePaseoCli } from "./cross-daemon/paseo-daemon.server";
import { registerSecretConsent } from "./secret-consent";
import { registerSecretsMcp } from "./secrets-mcp/register";

export function registerSecrets(server: PluginServerContext) {
  const settings = server.registerSettings(secretsSettings);
  let lastRevision: string | undefined;
  let closed = false;
  async function enabled(): Promise<boolean> {
    if (closed || !settings?.read) return false;
    try {
      const state = await settings.read();
      if (closed || state.status !== "ready") return false;
      // Even if access was turned off and back on between two tool calls,
      // a claim from the previous settings revision cannot be collected.
      if (lastRevision !== state.revision) consent.revoke();
      lastRevision = state.revision;
      return state.values.enabled === true;
    } catch {
      return false;
    }
  }
  const consent = registerSecretConsent(server, { enabled });
  let entry: Promise<string> | undefined;
  async function locate() {
    const cli = createPaseoCli(resolvePaseoCli(paseoHome()), 4500);
    const list: unknown = JSON.parse(
      await cli.runLocal(["plugin", "ls", "daemon-link", "--json"])
    );
    const row =
      Array.isArray(list) &&
      list.find(
        (item) => item?.id === "daemon-link" && item.status === "running"
      );
    if (typeof row?.path !== "string" || !isAbsolute(row.path))
      throw Error("Secrets MCP installation unavailable.");
    return join(row.path, "dist", "secrets-mcp.cjs");
  }
  function entryPath() {
    entry ??= locate().catch((error) => {
      entry = undefined;
      throw error;
    });
    return entry;
  }
  const removeHook = registerSecretsMcp(server, {
    enabled,
    socketPath: consent.socketPath,
    entryPath,
  });
  async function prepare() {
    if (await enabled())
      await Promise.allSettled([entryPath(), consent.socketPath()]);
  }
  server.handle(secretsReadiness, async () => {
    if (!(await enabled())) return { enabled: false, ready: false };
    try {
      const [path] = await Promise.all([entryPath(), consent.socketPath()]);
      return { enabled: true, ready: (await stat(path)).isFile() };
    } catch {
      return { enabled: true, ready: false };
    }
  });
  const unsubscribe = settings?.subscribe?.((state) => {
    if (state.status !== "ready" || state.values.enabled !== true)
      consent.revoke();
    void prepare();
  });
  void prepare();
  return () => {
    closed = true;
    const cleanup = consent.dispose();
    try {
      unsubscribe?.();
    } finally {
      removeHook();
    }
    return cleanup;
  };
}
