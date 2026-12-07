import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { hostname } from "node:os";
import { createHash, randomUUID } from "node:crypto";
import type { ModalClient } from "modal";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { paseoHome } from "./memories/env";
import { sandboxAccount, sandboxChange, sandboxList, sandboxRecord, sizes, type SandboxRecord } from "../shared/sandboxes";

const APP = "paseo-tools-sandboxes";
async function forgetMissing(operation: () => Promise<unknown>) {
  try { await operation(); }
  catch (err) { if (!(err instanceof (await import("modal")).NotFoundError)) throw err; }
}

const defaultClient = async () => new (await import("modal")).ModalClient();
type Action = "create" | "pause" | "resume" | "remove";

/** The durable intent is written before contacting Modal. Retries use the same cloud name. */
export class Sandboxes {
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private readonly folder = join(paseoHome(), "plugin-data", "daemon-link", "sandboxes"), private readonly connect = defaultClient) {}

  async list() {
    try { return sandboxRecord.array().parse(JSON.parse(await readFile(join(this.folder, "machines.json"), "utf8"))); }
    catch (err) { if ((err as NodeJS.ErrnoException).code === "ENOENT") return []; throw Error("The saved sandbox inventory could not be read."); }
  }

  private async save(rows: SandboxRecord[]) {
    await mkdir(this.folder, { recursive: true, mode: 0o700 });
    const temp = join(this.folder, randomUUID() + ".tmp");
    await writeFile(temp, JSON.stringify(rows), { flag: "wx", mode: 0o600 });
    await rename(temp, join(this.folder, "machines.json"));
  }

  async account() {
    let client: ModalClient | undefined;
    try {
      client = await this.connect();
      await client.getImageBuilderVersion();
      return { connected: true };
    } catch { return { connected: false }; }
    finally { client?.close(); }
  }

  private serialize<T>(operation: () => Promise<T>) {
    const next = this.queue.then(operation);
    this.queue = next.catch(() => {});
    return next;
  }

  change(name: string, action: Action, size: SandboxRecord["size"] = "Light") {
    return this.serialize(() => this.apply(name, action, size));
  }

  async chatWorker(chatId: string) {
    const row = (await this.list()).find(item => item.chatId === chatId);
    return row ? { name: row.name, id: row.id, size: row.size, phase: row.phase } : null;
  }

  startChatWorker(chatId: string, size: SandboxRecord["size"]) {
    return this.serialize(async () => {
      const name = "chat-" + createHash("sha256").update(chatId).digest("hex").slice(0, 24);
      const row = (await this.list()).find(item => item.name === name);
      if (row && row.chatId !== chatId) throw Error("That worker name is already in use.");
      if (row && row.size !== size) throw Error("This chat already has a " + row.size + " worker. Export its results before changing size.");
      await this.apply(name, row?.phase === "paused" ? "resume" : "create", size, chatId);
      return this.chatWorker(chatId);
    });
  }

  removeChatWorker(chatId: string, sandboxId: string) {
    return this.serialize(async () => {
      const worker = await this.chatWorker(chatId);
      if (!worker) return { removed: true };
      if (!worker.id || worker.id !== sandboxId) throw Error("Worker identity changed. Check this chat’s worker status.");
      await this.apply(worker.name, "remove", worker.size);
      return { removed: true };
    });
  }

  private async apply(name: string, action: Action, size: SandboxRecord["size"], chatId?: string) {
    const rows = await this.list();
    let row = rows.find(s => s.name === name);
    if (!row && action === "remove") return { ok: true as const };
    if (!row && action !== "create") throw Error("Choose a saved sandbox on this host.");
    if (!row) {
      row = { name, size, ...(chatId ? { chatId } : {}), previousImages: [], generation: 0, phase: "creating", id: null, image: null };
      rows.push(row);
      await this.save(rows);
    }
    const client = await this.connect();
    try {
      if ((action === "create" || action === "resume") && row.phase === "running") {
        if (chatId) {
          if (!row.id) throw Error("No sandbox ID was recorded for this worker.");
          const box = await client.sandboxes.fromId(row.id);
          if ((await box.getTags()).paseoWorker !== row.name || await box.poll() !== null)
            throw Error("The saved worker is no longer running or its identity changed. Review it in Machines.");
        }
        return { ok: true as const };
      }
      if (action === "pause" && row.phase === "paused") return { ok: true as const };
      if (action === "resume" && row.phase === "paused") {
        row.generation++;
        row.phase = "creating";
        await this.save(rows);
      }
      if ((action === "create" || action === "resume") && row.phase === "creating") {
        await this.launch(client, row);
        row.phase = "running";
        await this.save(rows);
      } else if (action === "pause" && row.id && (row.phase === "running" || row.phase === "pausing")) {
        const box = await client.sandboxes.fromId(row.id);
        if (row.phase === "running") {
          const snapshot = await box.snapshotFilesystem({ ttlMs: null });
          if (row.image) row.previousImages.push(row.image);
          row.image = snapshot.imageId;
          row.phase = "pausing";
          await this.save(rows);

        }
        await forgetMissing(() => box.terminate({ wait: true }));
        row.id = null;
        row.phase = "paused";
        await this.save(rows);
      } else if (action === "remove") {
        if (row.phase === "creating" && !row.id) {
          const { NotFoundError } = await import("modal");
          try {
            const named = await client.sandboxes.fromName(APP, this.cloudName(row));
            if ((await named.getTags()).owner !== this.ownerKey()) throw Error("Sandbox owner mismatch.");
            row.id = named.sandboxId;
          } catch (err) { if (!(err instanceof NotFoundError)) throw err; }
        }
        row.phase = "removing";
        await this.save(rows);
        if (row.id) {
          const id = row.id;
          await forgetMissing(async () => (await client.sandboxes.fromId(id)).terminate({ wait: true }));
        }
        for (const imageId of [...row.previousImages, ...(row.image ? [row.image] : [])]) await forgetMissing(() => client.images.delete(imageId));
        await this.save(rows.filter(s => s !== row));
      } else throw Error("Finish the current sandbox operation before continuing.");
      return { ok: true as const };
    } finally { client.close(); }
  }

  private ownerKey() {
    return createHash("sha256").update(this.folder + "/" + hostname()).digest("hex").slice(0, 16);
  }

  private cloudName(row: SandboxRecord) {
    return this.ownerKey() + "-" + row.name + "-" + row.generation;
  }

  private async launch(client: ModalClient, row: SandboxRecord) {
    const { NotFoundError } = await import("modal");
    // A separate install must never adopt or terminate another machine with the same display name.
    const key = this.ownerKey();
    const name = this.cloudName(row);
    let box;
    try { box = await client.sandboxes.fromName(APP, name); }
    catch (error) {
      if (!(error instanceof NotFoundError)) throw error;
      const app = await client.apps.fromName(APP, { createIfMissing: true });
      const image = row.image ? await client.images.fromId(row.image) : client.images.fromRegistry("node:22-bookworm");
      box = await client.sandboxes.create(app, image, { name, ...sizes[row.size], timeoutMs: 24 * 60 * 60_000, tags: { owner: key, ...(row.chatId ? { paseoWorker: row.name } : {}) } });
    }
    const tags = await box.getTags();
    if (tags.owner !== key) throw Error("The cloud sandbox belongs to a different host.");
    row.id = box.sandboxId;
  }
}

export function registerSandboxes(server: PluginServerContext) {
  const service = new Sandboxes();
  server.handle(sandboxList, () => service.list());
  server.handle(sandboxAccount, () => service.account());
  server.handle(sandboxChange, ({ name, action, size }) => service.change(name, action, size).catch(() => { throw Error("Modal could not finish. Refresh the sandbox inventory and retry the same action."); }));
  return service;
}
