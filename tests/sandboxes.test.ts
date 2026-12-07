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
  let tags: Record<string, string> = {};
  const box = { sandboxId: "test-id", getTags: async () => tags, poll: vi.fn(async (): Promise<number | null> => null), snapshotFilesystem: vi.fn(async () => ({ imageId: "test-image" })), terminate: vi.fn(async () => 0) };
  const client = {
    close: vi.fn(), environments: { fromContext: vi.fn(async () => ({ environmentId: "en-test" })) },
    apps: { fromName: vi.fn(async () => ({})) },
    sandboxes: { fromName: vi.fn(async () => { throw new NotFoundError("test"); }), create: vi.fn(async (_app, _image, opts) => { tags = opts.tags; return box; }), fromId: vi.fn(async () => box) },
    images: { fromRegistry: vi.fn(() => ({ dockerfileCommands: vi.fn() })), fromId: vi.fn(), delete: vi.fn() },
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

it("reuses a chat worker on retry and refuses a changed worker identity, size or chat owner", async () => {
  const { service, client, box } = await fixture();
  const [first, second] = await Promise.all([service.startChatWorker("chat-a", "Build"), service.startChatWorker("chat-a", "Build")]);
  expect(first).toEqual(second);
  expect(client.sandboxes.create).toHaveBeenCalledTimes(1);
  expect(await service.chatWorker("chat-b")).toBeNull();
  await expect(service.startChatWorker("chat-a", "Light")).rejects.toThrow("Build");
  await expect(service.removeChatWorker("chat-a", "old-id")).rejects.toThrow("identity");
  await service.removeChatWorker("chat-b", first!.id!);
  expect(box.terminate).not.toHaveBeenCalled();
  box.poll.mockResolvedValue(0);
  await expect(service.startChatWorker("chat-a", "Build")).rejects.toThrow("no longer running");
  await service.removeChatWorker("chat-a", first!.id!);
  expect(box.terminate).toHaveBeenCalledTimes(1);
  expect(await service.chatWorker("chat-a")).toBeNull();
  await service.change(first!.name, "create");
  await expect(service.startChatWorker("chat-a", "Build")).rejects.toThrow("name");
});
