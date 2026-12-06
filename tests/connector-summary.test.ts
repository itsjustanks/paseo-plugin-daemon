import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { readConnectorSummary } from "../server/connector-summary";

it("exposes only dated counts from a supported cached health check", async () => {
  const home = await mkdtemp(join(tmpdir(), "connector-summary-"));
  try {
    const dir = join(home, "plugin-data", "daemon-link");
    await mkdir(dir, { recursive: true });
    const file = join(dir, "cache.json");
    const checkedAt = "2026-01-01T00:00:00Z";
    const health = { checkedAt, results: ["ok", "auth-required", "down"].map(status => ({ name: "private", note: "private", status })) };
    for (const body of ["", "{}", JSON.stringify({ version: 2, health })]) {
      await writeFile(file, body);
      expect(await readConnectorSummary(home)).toEqual({ report: null });
    }
    await writeFile(file, JSON.stringify({ version: 1, health }));
    expect(await readConnectorSummary(home)).toEqual({ report: { checkedAt, total: 3, healthy: 1, signIn: 1 } });
  } finally {
    await rm(home, { recursive: true, force: true });
  }
});
