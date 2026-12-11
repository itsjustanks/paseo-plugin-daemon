import { describe, expect, it, vi } from "vitest";
import { projectQuotas, readSubscriptionQuotas } from "../server/subscription-quotas";
import { PaseoCli } from "../server/paseo-cli";

describe("native capacity reports", () => {
  it("projects window/reset data and preserves unknown readings without forwarding raw details", () => {
    const input = [{ id: "a", account: { label: "Test" }, sourceLabel: "Codex", report: {
      status: "available", observedAt: "2026-12-01T11:00:00Z", details: [{ value: "private field" }], windows: [
        { label: "Week", usedPct: 0, resetsAt: "2030-01-01T00:00:00Z" },
        { label: "Session", remainingPct: 0 }, { label: "Other", resetsAt: "invalid" },
      ],
    } }];
    const output = projectQuotas(input);
    expect(output.accounts[0].windows.map(w => w.remainingPct)).toEqual([100, 0, null]);
    expect(output.accounts[0].windows[2].resetsAt).toBeNull();
    expect(output.accounts[0].observedAt).toBe("2026-12-01T11:00:00Z");
    expect(JSON.stringify(output)).not.toContain("private field");
  });
  it("reads from this host's stock CLI and handles unsupported hosts", async () => {
    const run = vi.fn(async () => ({ stdout: "[]", stderr: "", code: 0, timedOut: false }));
    const cli = new PaseoCli(run, ["paseo"]);
    expect(await readSubscriptionQuotas(cli, run)()).toEqual({ accounts: [] });
    expect(run.mock.calls.at(-1)).toEqual(["paseo", ["--home", expect.any(String), "usage", "ls", "--json"], 15_000]);
    await readSubscriptionQuotas(cli, run)({ refresh: true });
    expect(run.mock.calls.at(-1)).toEqual(["paseo", ["--home", expect.any(String), "usage", "ls", "--json", "--refresh"], 45_000]);
  });
});
