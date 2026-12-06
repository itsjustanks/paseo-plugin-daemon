import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { NotFoundError, type ModalClient } from "modal";
import { Sandboxes } from "../server/sandboxes";

const dirs: string[] = [];
afterEach(async () => { for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true }); });

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), "sandbox-list-"));
  dirs.push(dir);
  let owner = "";
  const box = { sandboxId: "test-id", getTags: async () => ({ owner }), snapshotFilesystem: vi.fn(async () => ({ imageId: "test-image" })), terminate: vi.fn(async () => 0) };
  const client = {
    close: vi.fn(), getImageBuilderVersion: vi.fn(async () => "test"),
    apps: { fromName: vi.fn(async () => ({})) },
    sandboxes: { fromName: vi.fn(async () => { throw new NotFoundError("test"); }), create: vi.fn(async (_app, _image, opts) => { owner = opts.tags.owner; return box; }), fromId: vi.fn(async () => box) },
    images: { fromRegistry: vi.fn(), fromId: vi.fn(), delete: vi.fn() },
  };
  const service = new Sandboxes(dir, async () => client as unknown as ModalClient);
  return { service, box, client };
}

it("checks an account without allocating compute, and lists only locally owned records", async () => {
  const { service, client } = await fixture();
  expect(await service.account()).toEqual({ connected: true });
  expect(await service.list()).toEqual([]);
  expect(client.apps.fromName).not.toHaveBeenCalled();
  expect(client.sandboxes.create).not.toHaveBeenCalled();
  await expect(service.change("unknown", "pause")).rejects.toThrow();
  await service.change("unknown", "remove");
  expect(client.sandboxes.fromId).not.toHaveBeenCalled();
});

it("coalesces a repeated create; a failed snapshot keeps compute and resume uses the saved image", async () => {
  const { service, box, client } = await fixture();
  await Promise.all([service.change("demo", "create", "Build"), service.change("demo", "create")]);
  expect(client.sandboxes.create).toHaveBeenCalledTimes(1);
  expect(client.sandboxes.create.mock.calls[0]?.[2].memoryMiB).toBe(32768);
  box.snapshotFilesystem.mockRejectedValueOnce(new Error("temporarily unavailable"));
  await expect(service.change("demo", "pause")).rejects.toThrow();
  expect(box.terminate).not.toHaveBeenCalled();
  await service.change("demo", "pause");
  expect((await service.list())[0]?.phase).toBe("paused");
  await service.change("demo", "resume");
  expect(client.images.fromId).toHaveBeenCalledWith("test-image");
  expect(client.sandboxes.create).toHaveBeenCalledTimes(2);
  await service.change("demo", "remove");
  expect(client.images.delete).toHaveBeenCalledWith("test-image");
  expect(await service.list()).toEqual([]);
});
