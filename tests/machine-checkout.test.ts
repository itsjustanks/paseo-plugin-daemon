import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { inspectCheckout } from "../server/machine-checkout";
import { compareCheckouts } from "../shared/machine-checkout";
import { machineWorkerPrompt } from "../server/cross-daemon/machine-worker.server";

const fixtures: string[] = [];
function fixture() {
  const root = mkdtempSync(join(tmpdir(), "tools-checkout-"));
  fixtures.push(root);
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  git("init", "-q", "-b", "main");
  return { root, git };
}
afterEach(() => { for (const dir of fixtures.splice(0)) rmSync(dir, { recursive: true, force: true }); });

it("reads an unborn repo, nested folder and detached worktree without exposing filenames", async () => {
  const { root, git } = fixture();
  expect(await inspectCheckout(root)).toMatchObject({ branch: "main", commit: null, state: "git" });
  writeFileSync(join(root, "tracked"), "base");
  writeFileSync(join(root, "paseo.json"), "{}");
  git("add", "tracked", "paseo.json");
  git("-c", "user.email=test@example.org", "-c", "user.name=Test", "commit", "-qm", "base");
  const head = git("rev-parse", "HEAD");
  const second = join(root, "sibling");
  git("worktree", "add", "--quiet", "--detach", second, head);
  const clean = await inspectCheckout(second);
  expect(clean).toMatchObject({ branch: null, commit: head, setupFiles: ["paseo.json"], tracked: 0, untracked: 0 });
  writeFileSync(join(root, "tracked"), "changed");
  mkdirSync(join(root, "nested"));
  writeFileSync(join(root, "nested", "customer email.txt"), "private");
  const dirty = await inspectCheckout(join(root, "nested"));
  expect(dirty).toMatchObject({ tracked: 1, branch: "main", commit: head });
  expect(dirty.untracked).toBeGreaterThan(0);
  expect(JSON.stringify(dirty)).not.toContain("customer email");
  expect(compareCheckouts(clean, dirty)).toMatch(/Working changes/);
  expect(compareCheckouts(clean, clean)).toMatch(/both working trees clean/);
  expect(compareCheckouts(clean, { ...clean, commit: "a".repeat(40) })).toMatch(/Different commits/);
  expect(compareCheckouts(clean, { ...clean, commit: null })).toMatch(/unavailable/);
});

it("distinguishes inaccessible folders from non-Git folders", async () => {
  const { root } = fixture();
  rmSync(join(root, ".git"), { recursive: true });
  expect((await inspectCheckout(root)).state).toBe("folder");
  expect((await inspectCheckout(join(root, "gone"))).state).toBe("unknown");
  writeFileSync(join(root, "file"), "not a directory");
  expect((await inspectCheckout(join(root, "file"))).state).toBe("unknown");
  expect((await inspectCheckout(".")).state).toBe("unknown");
});

it("passes the source revision and pending changes to the worker along with the original task", () => {
  const job = { task: "Run tests", workspaceId: "w", workerId: "r", origin: "o", provider: "test",
    source: { commit: "a".repeat(40), changed: true } };
  expect(machineWorkerPrompt(job)).toContain(job.source.commit);
  expect(machineWorkerPrompt(job)).toMatch(/not transferred[\s\S]*Run tests$/);
  expect(machineWorkerPrompt({ ...job, source: null })).toContain("revision is unknown");
});
