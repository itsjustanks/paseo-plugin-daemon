import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { expect, it, vi } from "vitest";

it("transfers explicit files, refuses a mismatched worker or overwrite, and returns the remote exit", async () => {
  const modulePath = "../scripts/modal-worker.mjs";
  const { transferOrRun } = await import(modulePath);
  const name = "chat-" + "a".repeat(24);
  const directory = await mkdtemp(join(tmpdir(), "modal-transport-"));
  const artifact = join(directory, "result");
  const box = { getTags: vi.fn(async () => ({ paseoWorker: name })),
    filesystem: { copyFromLocal: vi.fn(), copyToLocal: vi.fn((_r, dest) => writeFile(dest, "ok")) },
    exec: vi.fn(async () => ({ stdout: Readable.toWeb(Readable.from([])), stderr: Readable.toWeb(Readable.from([])), wait: async () => 13 })) };
  const client = { sandboxes: { fromId: async () => box }, close: vi.fn() };
  const run = (...args: string[]) => transferOrRun([name, "sb-example", ...args], () => client);
  try {
    await run("put", artifact, "/scratch/input");
    expect(box.filesystem.copyFromLocal).toHaveBeenCalledWith(artifact, "/scratch/input");
    await run("get", "/scratch/output", artifact);
    await expect(run("get", "/different/file", artifact)).rejects.toThrow();
    expect(await readFile(artifact, "utf8")).toBe("ok");
    expect(await run("exec", "/scratch", "--", "node", "--version")).toBe(13);
    expect(box.exec.mock.calls[0]).toEqual([["node", "--version"], { mode: "binary", workdir: "/scratch", timeoutMs: 3600000 }]);
    box.getTags.mockResolvedValue({ paseoWorker: "another" });
    await expect(run("exec", "/", "--", "node")).rejects.toThrow("do not match");
    expect(box.exec).toHaveBeenCalledTimes(1);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
