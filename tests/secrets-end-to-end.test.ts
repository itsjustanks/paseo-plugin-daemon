import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { expect, it } from "vitest";
import { registerSecretConsent } from "../server/secret-consent";
import { Vault, vaultPaths } from "../server/vault";
import { secretRequests, decideSecretRequest } from "../shared/secret-requests";

it("delivers a single owner-approved field through the packaged stdio server and audits only its issuance", async () => {
  const root = await mkdtemp(join(tmpdir(), "superpowers-mcp-test-"));
  const paths = vaultPaths(root, join(root, "keys"));
  const name = "SYNTHETIC_ACCOUNT";
  const syntheticPassword = "fixture-password";
  const vault = Vault.open(paths);
  const handlers = new Map<
    string,
    (input: Record<string, string>) => Promise<any>
  >();
  const host = {
    handle: (
      contract: { name: string },
      handler: (input: Record<string, string>) => Promise<any>
    ) => handlers.set(contract.name, handler),
  };
  const broker = registerSecretConsent(host as unknown as PluginServerContext, {
    enabled: async () => true,
    home: root,
    openVault: () => Vault.open(paths),
  });
  const client = new Client({ name: "synthetic-agent", version: "1" });
  try {
    vault.save(
      {
        name,
        kind: "login",
        value: null,
        access: {
          url: "https://fixture.invalid",
          username: "fixture-owner",
          password: syntheticPassword,
        },
        createdAt: "",
        updatedAt: "",
      },
      null
    );
    const entry = join(root, "secrets-mcp.cjs");
    execFileSync(process.execPath, [
      "scripts/build-secrets-mcp.mjs",
      "--output",
      entry,
    ]);
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [entry],
        env: { SUPERPOWERS_SECRETS_SOCKET: await broker.socketPath() },
      })
    );
    async function call(tool: string, args: Record<string, string>) {
      const result = await client.callTool({ name: tool, arguments: args });
      const first = Array.isArray(result.content) && result.content[0];
      expect(first?.type).toBe("text");
      return JSON.parse(first.text);
    }
    expect(
      (await client.listTools()).tools.map((tool) => tool.name).sort()
    ).toEqual(["secrets_collect", "secrets_request", "secrets_search"]);
    expect((await call("secrets_search", { query: name })).entries).toEqual([
      { name, kind: "login" },
    ]);
    const ask = () =>
      call("secrets_request", {
        name,
        field: "password",
        purpose: "Verify the synthetic account",
      });
    const collect = (requestId: string) =>
      call("secrets_collect", { requestId });
    const rejected = await ask();
    expect(await collect(rejected.requestId)).toEqual({
      ok: true,
      status: "pending",
    });
    const list = await handlers.get(secretRequests.name)!({});
    expect(list.requests[0]).toMatchObject({
      name,
      kind: "login",
      field: "password",
      id: rejected.requestId,
    });
    expect(JSON.stringify(list)).not.toContain(syntheticPassword);
    const decide = handlers.get(decideSecretRequest.name)!;
    await decide({ id: rejected.requestId, decision: "deny" });
    expect(await collect(rejected.requestId)).toEqual({
      ok: true,
      status: "denied",
    });
    expect(vault.history(name).some((row) => row.action === "issue")).toBe(
      false
    );
    const approved = await ask();
    await decide({ id: approved.requestId, decision: "approve" });
    expect(await collect(approved.requestId)).toEqual({
      ok: true,
      status: "delivered",
      value: syntheticPassword,
    });
    expect(await collect(approved.requestId)).toEqual({
      ok: true,
      status: "unavailable",
    });
    const issued = vault.history(name).filter((row) => row.action === "issue");
    expect(issued).toHaveLength(1);
    expect(JSON.stringify(issued)).not.toContain(syntheticPassword);
  } finally {
    await client.close();
    await broker.dispose();
    vault.close();
    await rm(root, { recursive: true, force: true });
  }
});
