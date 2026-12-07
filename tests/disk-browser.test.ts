import { describe, it, expect } from "vitest";
import { mkdtemp, mkdir, writeFile, open, lstat, symlink, link, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDiskBrowser } from "../server/disk-browser";
import { DiskBrowserJob, DiskBrowserListing } from "../shared/disk-browser";
async function finish(browser: ReturnType<typeof createDiskBrowser>, id: string) {
  for (let i = 0; i < 300; i++) { const job = browser.status(id); if (job.phase !== "running") return job; await new Promise(resolve => setTimeout(resolve, 5)); }
  throw new Error("Fixture measurement did not settle");
}
describe("read-only metadata disk browser", () => {
  it("lists allocated bytes without recursive traversal, distinguishes symlinks, rejects link traversal", async () => {
    const root = await mkdtemp(join(tmpdir(), "tools-disk-"));
    try {
      await mkdir(join(root, "folder")); await writeFile(join(root, "folder", "hidden"), "x".repeat(8192));
      const sparse = await open(join(root, "large-sparse"), "w"); await sparse.truncate(10 * 1024 * 1024); await sparse.close();
      await writeFile(join(root, "file"), "x".repeat(16384)); await symlink(join(root, "folder"), join(root, "link"));
      const browser = createDiskBrowser();
      const listing = DiskBrowserListing.parse(await browser.list(root));
      expect(listing.entries[0]?.name).toBe("file");
      expect(listing.entries.find(row => row.name === "file")?.allocated).toBe((await lstat(join(root, "file"))).blocks * 512);
      expect(listing.entries.find(row => row.name === "folder")?.measured).toBe(false);
      expect(listing.entries.find(row => row.name === "link")?.kind).toBe("symlink");
      expect(listing.entries.some(row => row.name === "hidden")).toBe(false);
      await expect(browser.list(join(root, "link"))).rejects.toThrow("Symlink");
      expect(listing.entries.find(row => row.name === "large-sparse")?.allocated).toBe((await lstat(join(root, "large-sparse"))).blocks * 512);
      await expect(browser.list(join(root, "missing"))).rejects.toMatchObject({ code: "ENOENT" });
      await expect(browser.list("relative")).rejects.toThrow("absolute");
    } finally { await rm(root, { recursive: true, force: true }); }
  });
  it("measures fairly under a global visit cap and marks lower bounds", async () => {
    const root = await mkdtemp(join(tmpdir(), "tools-disk-"));
    try {
      for (const name of ["a", "b", "c"]) { await mkdir(join(root, name)); for (let i = 0; i < 8; i++) await writeFile(join(root, name, String(i)), "data"); }
      const browser = createDiskBrowser({ entries: 10 });
      const result = DiskBrowserJob.parse(await finish(browser, (await browser.measure(root)).id));
      expect(result.phase).toBe("partial"); expect(result.visited).toBeLessThanOrEqual(10);
      expect(result.entries).toHaveLength(3);
      const directoryBytes = (await lstat(join(root, "a"))).blocks * 512;
      expect(result.entries.every(row => row.allocated > directoryBytes)).toBe(true);
      expect(result.entries.every(row => row.partial)).toBe(true);
    } finally { await rm(root, { recursive: true, force: true }); }
  });
  it("deduplicates hard links, caps listings/depth and supports cancellation/stale job refusal", async () => {
    const root = await mkdtemp(join(tmpdir(), "tools-disk-"));
    try {
      await writeFile(join(root, "one"), "x".repeat(8192)); await link(join(root, "one"), join(root, "two"));
      const browser = createDiskBrowser();
      const full = await finish(browser, (await browser.measure(root)).id);
      expect(full.phase).toBe("complete");
      expect(full.entries.reduce((total, row) => total + row.allocated, 0)).toBe((await lstat(join(root, "one"))).blocks * 512);
      const limited = createDiskBrowser({ rows: 1 });
      expect((await limited.list(root)).partial).toBe(true);
      expect((await finish(limited, (await limited.measure(root)).id)).phase).toBe("partial");
      await mkdir(join(root, "deep")); await mkdir(join(root, "deep", "nested"));
      const depth = createDiskBrowser({ depth: 0 });
      expect((await finish(depth, (await depth.measure(root)).id)).phase).toBe("partial");
      const cancelled = await browser.measure(root);
      browser.cancel(cancelled.id);
      expect(browser.status(cancelled.id).phase).toBe("cancelled");
      expect(() => browser.status("missing")).toThrow("no longer");
      browser.close();
      await new Promise(resolve => setTimeout(resolve, 20));
    } finally { await rm(root, { recursive: true, force: true }); }
  });
  it("labels time-bound measurements partial", async () => {
    const root = await mkdtemp(join(tmpdir(), "tools-disk-"));
    try {
      const browser = createDiskBrowser({ milliseconds: 0 });
      expect((await finish(browser, (await browser.measure(root)).id)).phase).toBe("partial");
    } finally { await rm(root, { recursive: true, force: true }); }
  });
});

it("pages beyond 100 children and drills into entries from later pages", async () => {
  const root = await mkdtemp(join(tmpdir(), "tools-disk-pages-"));
  try {
    for (let i = 0; i < 205; i++) await mkdir(join(root, `folder-${i}`));
    const browser = createDiskBrowser();
    const first = await browser.list(root), second = await browser.list(root, first.nextOffset!);
    const third = await browser.list(root, second.nextOffset!);
    expect([first.entries.length, second.entries.length, third.entries.length]).toEqual([100, 100, 5]);
    expect(new Set([...first.entries, ...second.entries, ...third.entries].map(row => row.name)).size).toBe(205);
    expect(third.nextOffset).toBeNull();
    expect((await browser.list(third.entries[0]!.path)).entries).toEqual([]);
  } finally { await rm(root, { recursive: true, force: true }); }
});

it("uses the active PASEO_HOME for histories and worktrees", async () => {
  const root = await mkdtemp(join(tmpdir(), "tools-paseo-home-"));
  const previous = process.env.PASEO_HOME;
  try {
    await mkdir(join(root, "agents")); await mkdir(join(root, "worktrees"));
    process.env.PASEO_HOME = root;
    const roots = await createDiskBrowser().roots();
    expect(roots.find(row => row.label === "Paseo histories")?.path).toBe(join(root, "agents"));
    expect(roots.find(row => row.label === "Paseo worktrees")?.path).toBe(join(root, "worktrees"));
  } finally { if (previous === undefined) delete process.env.PASEO_HOME; else process.env.PASEO_HOME = previous; await rm(root, { recursive: true, force: true }); }
});
