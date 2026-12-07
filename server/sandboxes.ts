import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { hostname } from "node:os";
import { createHash, randomUUID } from "node:crypto";
import type { ModalClient } from "modal";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { paseoHome } from "./memories/env";
import { sandboxAccount, sandboxChange, sandboxList, sandboxRecord, type SandboxRecord } from "../shared/sandboxes";

import { defaults, sizes, dockerLayers, modalPreferences, modalChoices, modalSetup, saveModalPreferences, setModalAccount, type ModalPreferences, type ModalTokens } from "../shared/modal-setup";
import { ModalAccount, modalClient } from "./modal-account";
async function forgetMissing(operation: () => Promise<unknown>) {
  try { await operation(); }
  catch (err) { if (!(err instanceof (await import("modal")).NotFoundError)) throw err; }
}

type Action = "create" | "pause" | "resume" | "remove";

/** The durable intent is written before contacting Modal. Retries use the same cloud name. */
export class Sandboxes {
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private readonly folder = join(paseoHome(), "plugin-data", "daemon-link", "sandboxes"), private readonly connect = modalClient, private readonly credentials = new ModalAccount()) {}

  async list() {
    try { return sandboxRecord.array().parse(JSON.parse(await readFile(join(this.folder, "machines.json"), "utf8"))); }
    catch (err) { if ((err as NodeJS.ErrnoException).code === "ENOENT") return []; throw Error("The saved sandbox inventory could not be read."); }
  }

  async preferences() {
    try {
      const raw = await readFile(join(this.folder, "preferences.json"), "utf8");
      return { revision: createHash("sha256").update(raw).digest("hex"), prefs: modalPreferences.parse(JSON.parse(raw)) };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return { revision: null, prefs: defaults };
      throw Error("The saved Modal preferences could not be read.");
    }
  }

  savePreferences(prefs: ModalPreferences, revision: string | null) {
    return this.serialize(async () => {
      if ((await this.preferences()).revision !== revision) throw Error("Preferences changed. Reload before saving.");
      await this.write("preferences.json", modalPreferences.parse(prefs));
      return this.preferences();
    });
  }

  async choices() {
    const { prefs } = await this.preferences();
    return { sizes: prefs.sizes, images: prefs.images.map(i => i.name), defaultSize: prefs.defaultSize, defaultImage: prefs.defaultImage };
  }

  async setup() { return { ...await this.preferences(), tokenRevision: this.credentials.revision() }; }

  setAccount(tokens: ModalTokens | null, revision: string | null) {
    return this.serialize(async () => {
      if (this.credentials.revision() !== revision) throw Error("Account changed. Reload before saving.");
      const workers = await this.list();
      if (tokens || workers.length) {
        const next = await this.connect(tokens);
        try {
          const env = await next.environments.fromContext();
          if (workers.some(worker => worker.environmentId && worker.environmentId !== env.environmentId)) throw Error("different environment");
          if (workers.some(worker => !worker.environmentId)) {
            const current = await this.connect();
            try {
              const old = await current.environments.fromContext();
              if (env.environmentId !== old.environmentId) throw Error("different environment");
            } finally { current.close(); }
          }
        } catch {
          throw Error(workers.length ? "Use a verified token for the environment that owns your saved workers." : "Modal could not verify these credentials.");
        } finally { next.close(); }
      }
      return { tokenRevision: this.credentials.save(tokens, revision) };
    });
  }

  private save(rows: SandboxRecord[]) { return this.write("machines.json", rows); }
  private async write(filename: string, data: unknown) {
    await mkdir(this.folder, { recursive: true, mode: 0o700 });
    const temp = join(this.folder, randomUUID() + ".tmp");
    await writeFile(temp, JSON.stringify(data), { flag: "wx", mode: 0o600 });
    await rename(temp, join(this.folder, filename));
  }

  async account() {
    let client: ModalClient | undefined;
    try {
      client = await this.connect();
      await client.environments.fromContext();
      return { connected: true };
    } catch { return { connected: false }; }
    finally { client?.close(); }
  }

  private serialize<T>(operation: () => Promise<T>) {
    const next = this.queue.then(operation);
    this.queue = next.catch(() => {});
    return next;
  }

  change(name: string, action: Action, size?: string, image?: string) {
    return this.serialize(() => this.apply(name, action, size, undefined, image));
  }

  async chatWorker(chatId: string) {
    const row = (await this.list()).find(item => item.chatId === chatId);
    return row ? { name: row.name, id: row.id, size: row.size, phase: row.phase } : null;
  }

  startChatWorker(chatId: string, size?: string, image?: string) {
    return this.serialize(async () => {
      const name = "chat-" + createHash("sha256").update(chatId).digest("hex").slice(0, 24);
      const row = (await this.list()).find(item => item.name === name);
      if (row && row.chatId !== chatId) throw Error("That worker name is already in use.");
      if (row && image && image !== (row.spec?.imageName ?? defaults.defaultImage)) throw Error("This chat already has a worker with a different image.");
      if (row && size && row.size !== size) throw Error("This chat already has a " + row.size + " worker. Export its results before changing size.");
      await this.apply(name, row?.phase === "paused" ? "resume" : "create", size, chatId, image);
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

  private async apply(name: string, action: Action, size?: string, chatId?: string, image?: string) {
    const rows = await this.list();
    let row = rows.find(s => s.name === name);
    if (!row && action === "remove") return { ok: true as const };
    if (!row && action !== "create") throw Error("Choose a saved sandbox on this host.");
    if (!row) {
      const { prefs } = await this.preferences();
      const preset = prefs.sizes.find(p => p.name === (size ?? prefs.defaultSize));
      const base = prefs.images.find(p => p.name === (image ?? prefs.defaultImage));
      if (!preset || !base) throw Error("Choose a configured worker size and image.");
      row = { name, size: preset.name, spec: { app: prefs.app, cpu: preset.cpu, memoryMiB: preset.memoryMiB, imageName: base.name, source: base.source }, ...(chatId ? { chatId } : {}), previousImages: [], generation: 0, phase: "creating", id: null, image: null };
      rows.push(row);
      await this.save(rows);
    }
    const client = await this.connect();
    try {
      const { environmentId } = await client.environments.fromContext();
      if (row.environmentId && row.environmentId !== environmentId) throw Error("Reconnect the Modal environment that owns this worker.");
      if (!row.environmentId && !row.id && !row.image && row.phase === "creating") {
        // Bind before allocation so an expired token can be replaced using the new token alone.
        row.environmentId = environmentId;
        await this.save(rows);
      }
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
            const named = await client.sandboxes.fromName(row.spec?.app ?? defaults.app, this.cloudName(row));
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
    try { box = await client.sandboxes.fromName(row.spec?.app ?? defaults.app, name); }
    catch (error) {
      if (!(error instanceof NotFoundError)) throw error;
      const app = await client.apps.fromName(row.spec?.app ?? defaults.app, { createIfMissing: true });
      const spec = row.spec ?? sizes[row.size as keyof typeof sizes];
      if (!spec) throw Error("Missing resource settings for this worker.");
      const source = row.spec?.source ?? defaults.images[0].source;
      const layers = dockerLayers(source);
      const base = !row.image && layers ? client.images.fromRegistry(layers.base) : null;
      const image = base && layers ? (layers.commands.length ? base.dockerfileCommands(layers.commands) : base)
        : await client.images.fromId(row.image ?? source);
      box = await client.sandboxes.create(app, image, { name, cpu: spec.cpu, memoryMiB: spec.memoryMiB, timeoutMs: 24 * 60 * 60_000, tags: { owner: key, ...(row.chatId ? { paseoWorker: row.name } : {}) } });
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
  server.handle(modalChoices, () => service.choices());
  server.handle(modalSetup, () => service.setup());
  server.handle(saveModalPreferences, ({ prefs, revision }) => service.savePreferences(prefs, revision));
  server.handle(setModalAccount, ({ tokens, revision }) => service.setAccount(tokens, revision));
  server.handle(sandboxChange, ({ name, action, size, image }) => service.change(name, action, size, image).catch(() => { throw Error("Modal could not finish. Refresh the sandbox inventory and retry the same action."); }));
  return service;
}
