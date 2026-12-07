import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { NotFoundError, type ModalClient } from "modal";
import { defaults, dockerLayers, modalPreferences, type ModalTokens } from "../shared/modal-setup";
import { ModalAccount } from "../server/modal-account";
import { Sandboxes } from "../server/sandboxes";

const dirs: string[] = [];
afterEach(async () => { for (const dir of dirs.splice(0)) await rm(dir, { recursive: true, force: true }); });
async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), "modal-settings-")); dirs.push(dir);
  const credentials = new ModalAccount({ database: join(dir, "account.sqlite"), key: join(dir, "key") });
  let tags: Record<string, string> = {};
  const box = { sandboxId: "sb-test", getTags: async () => tags, poll: async () => null,
    snapshotFilesystem: async () => ({ imageId: "im-snapshot" }), terminate: async () => {} };
  const image = { dockerfileCommands: vi.fn(() => ({})) };
  const sdk = { apps: { fromName: vi.fn(async () => ({})) }, images: { fromRegistry: vi.fn(() => image), fromId: vi.fn(), delete: vi.fn() },
    sandboxes: { fromName: vi.fn(async () => { throw new NotFoundError("missing"); }), fromId: vi.fn(async () => box),
      create: vi.fn(async (_app, _image, opts) => { tags = opts.tags; return box; }) },
    close: vi.fn() };
  const revoked = new Set<string>();
  const connect = vi.fn(async (tokens: ModalTokens | null = credentials.tokens()) => ({ ...sdk, environments: { fromContext: async () => {
    if (tokens && (tokens.tokenId === "invalid" || revoked.has(tokens.tokenId))) throw Error(tokens.tokenSecret);
    return { environmentId: tokens?.tokenId === "other" ? "en-other" : "en-owned" };
  } } }) as unknown as ModalClient);
  const service = new Sandboxes(dir, connect, credentials);
  return { dir, credentials, sdk, image, service, connect, revoked };
}

it("verifies and encrypts an account without allocation, handles stale edits and preserves the working token after failure", async () => {
  const { service, credentials, sdk, dir, revoked } = await fixture();
  const tokens = { tokenId: "mine", tokenSecret: "fixture-secret-for-this-test" };
  expect(await service.setup()).toEqual({ revision: null, prefs: defaults, tokenRevision: null });
  const { tokenRevision } = await service.setAccount(tokens, null);
  expect(credentials.tokens()).toEqual(tokens);
  expect(JSON.stringify(await service.setup())).not.toContain(tokens.tokenSecret);
  expect((await readFile(join(dir, "account.sqlite"))).includes(Buffer.from(tokens.tokenSecret))).toBe(false);
  await expect(service.setAccount(null, null)).rejects.toThrow("changed");
  await expect(service.setAccount({ ...tokens, tokenId: "invalid" }, tokenRevision)).rejects.toThrow("could not verify");
  expect(credentials.tokens()).toEqual(tokens);
  expect(sdk.apps.fromName).not.toHaveBeenCalled();
  expect(sdk.sandboxes.create).not.toHaveBeenCalled();
  revoked.add(tokens.tokenId);
  await expect(service.change("failed-auth", "create")).rejects.toThrow();
  expect(await service.list()).toEqual([]);
  revoked.delete(tokens.tokenId);
  await service.change("a", "create");
  await expect(service.setAccount({ ...tokens, tokenId: "other" }, tokenRevision)).rejects.toThrow("environment");
  revoked.add(tokens.tokenId);
  const rotated = await service.setAccount({ ...tokens, tokenId: "replacement" }, tokenRevision);
  expect(rotated.tokenRevision).not.toBe(tokenRevision);
  expect(await service.setAccount(null, rotated.tokenRevision)).toEqual({ tokenRevision: null });
  expect(credentials.tokens()).toBeNull();
});

it("pins app, resources and image at creation, including retries after an edit, and uses snapshots on resume", async () => {
  const { service, sdk, image } = await fixture();
  const prefs = { app: "custom-app", defaultSize: "Small", defaultImage: "Custom",
    sizes: [{ name: "Small", cpu: 0.5, memoryMiB: 512 }], images: [{ name: "Custom", source: "FROM alpine:3\nRUN echo hello" }] };
  const saved = await service.savePreferences(prefs, null);
  await expect(service.savePreferences(defaults, null)).rejects.toThrow("changed");
  await expect(service.startChatWorker("invalid", "Missing")).rejects.toThrow("configured");
  expect(await service.list()).toHaveLength(0);
  sdk.sandboxes.create.mockRejectedValueOnce(Error("network interrupted"));
  await expect(service.startChatWorker("one")).rejects.toThrow("interrupted");
  await service.savePreferences(defaults, saved.revision);
  const worker = await service.startChatWorker("one");
  expect(worker?.size).toBe("Small");
  expect(sdk.apps.fromName).toHaveBeenLastCalledWith("custom-app", { createIfMissing: true });
  expect(sdk.sandboxes.create.mock.lastCall?.[2]).toMatchObject({ cpu: 0.5, memoryMiB: 512 });
  expect(sdk.images.fromRegistry).toHaveBeenCalledWith("alpine:3");
  expect(image.dockerfileCommands).toHaveBeenCalledWith(["RUN echo hello"]);
  await expect(service.startChatWorker("one", undefined, "Node 22")).rejects.toThrow("different image");
  await service.change(worker!.name, "pause");
  await service.change(worker!.name, "resume");
  expect(sdk.images.fromId).toHaveBeenLastCalledWith("im-snapshot");
});

it("accepts an existing image ID, preserves old workers and rejects unsupported Dockerfiles and ambiguous defaults", async () => {
  const { service, sdk, dir } = await fixture();
  expect(dockerLayers("FROM base\nRUN echo one \\\n && echo two")).toEqual({ base: "base", commands: ["RUN echo one   && echo two"] });
  for (const source of ["FROM a\nFROM b", "FROM base\nCOPY . .", "im-", ""]) {
    expect(modalPreferences.safeParse({ ...defaults, images: [{ name: defaults.defaultImage, source }] }).success).toBe(false);
  }
  expect(modalPreferences.safeParse({ ...defaults, sizes: [...defaults.sizes, defaults.sizes[0]] }).success).toBe(false);
  await service.savePreferences({ ...defaults, app: "new-app", images: [{ name: defaults.defaultImage, source: "im-1234" }] }, null);
  await service.change("new", "create");
  expect(sdk.images.fromId).toHaveBeenCalledWith("im-1234");
  await service.change("new", "remove");
  expect(sdk.images.delete).not.toHaveBeenCalled();
  await writeFile(join(dir, "machines.json"), JSON.stringify([{ name: "legacy", generation: 0, size: "Build", phase: "creating", id: null, image: null }]));
  await service.change("legacy", "create");
  expect(sdk.apps.fromName).toHaveBeenLastCalledWith(defaults.app, { createIfMissing: true });
  expect(sdk.sandboxes.create.mock.lastCall?.[2]).toMatchObject({ memoryMiB: 32768 });
});
