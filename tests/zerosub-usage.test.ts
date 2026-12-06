import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { zeroSubUsageSource } from "../server/zerosub-usage";

it("publishes enabled local accounts with private identifiers and the provider's reset times", async () => {
  const dir = await mkdtemp(join(tmpdir(), "tools-quotas-"));
  const source = zeroSubUsageSource(dir);
  expect(await source.discover({ kind: "global" })).toEqual([]);
  const save = (file: string, value: unknown) => writeFile(join(dir, file), JSON.stringify(value));
  await save("state.json", { accounts: [{ id: "active", family: "codex", signedIn: true, disabled: false, email: "me@example.invalid" },
    { id: "inactive", family: "claude", signedIn: false, disabled: false }] });
  expect(await source.discover({ kind: "session" })).toEqual([]);
  const rows = await source.discover({ kind: "global" });
  expect(rows).toHaveLength(1);
  expect(JSON.stringify(rows)).not.toMatch(/active|example/);
  const input = rows[0]!.input;
  expect((await source.fetch(input)).status).toBe("unavailable");
  const timestamp = new Date().toISOString();
  const future = new Date(Date.now() + 3600000).toISOString();
  await save("usage.json", { active: { fetchedAt: timestamp, windows: [
    { id: "current", label: "Five hours", usedPercent: 34, minutes: 300, resetsAt: future },
    { id: "old", label: "Old week", usedPercent: 99, resetsAt: "2000-01-01T00:00:00Z" },
  ] } });
  expect(await source.fetch(input)).toEqual({ status: "available", observedAt: timestamp, windows: [
    { id: "current", label: "Five hours", usedPct: 34, remainingPct: 66, resetsAt: future, durationSeconds: 18000 },
  ] });
  await save("usage.json", { active: { fetchedAt: timestamp, windows: [], error: "vendor-specific private reason" } });
  const failed = await source.fetch(input);
  expect(failed.status).toBe("error");
  expect(JSON.stringify(failed)).not.toContain("vendor-specific");
});
