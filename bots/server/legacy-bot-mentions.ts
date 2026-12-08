import { constants, type Stats } from "node:fs";
import { link, lstat, mkdtemp, open, readdir, rename, rmdir, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import { isWindowsDeviceName } from "./windows-filenames.ts";

const botId = /^(?:primary|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;
type Mention = { file: string; botId: string };

function validMention(value: unknown): value is Mention {
  if (!value || typeof value !== "object" || !("file" in value) || !("botId" in value)) return false;
  const { file, botId: id } = value;
  return typeof file === "string" && !/[\\/:\x00-\x1f]/.test(file) && /\.(?:bot|md)$/.test(file) &&
    !(process.platform === "win32" && isWindowsDeviceName(file)) &&
    typeof id === "string" && botId.test(id);
}

async function existing(path: string) {
  return lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
  });
}

async function openFile(path: string) {
  const stat = await existing(path);
  if (!stat?.isFile() || stat.nlink !== 1) return;
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    .catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT" && error.code !== "ELOOP") throw error;
    });
  if (!handle) return;
  try {
    const current = await handle.stat();
    if (current.isFile() && current.nlink === 1 && current.ino === stat.ino && current.dev === stat.dev) {
      return { handle, stat: current };
    }
  } catch (error) {
    await handle.close();
    throw error;
  }
  await handle.close();
}

async function removeUnchanged(path: string, stat: Stats, content: string) {
  const staging = await mkdtemp(join(dirname(path), ".paseo-legacy-"));
  const staged = join(staging, "reference");
  try {
    try {
      await rename(path, staged);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return true;
      throw error;
    }
    const candidate = await openFile(staged);
    if (candidate) {
      try {
        const current = candidate.stat;
        if (current.dev === stat.dev && current.ino === stat.ino && current.size === stat.size &&
            current.mtimeMs === stat.mtimeMs && await candidate.handle.readFile("utf8") === content) {
          await unlink(staged);
          return true;
        }
      } finally {
        await candidate.handle.close();
      }
    }
    // An editor may have replaced the path. Restore without overwriting a newer file.
    await link(staged, path).catch((cause) => {
      throw new Error("Preserved a changed legacy reference at " + staged, { cause });
    });
    await unlink(staged);
    return false;
  } finally {
    if (!(await existing(staged))) await rmdir(staging);
  }
}

async function cleanOwner(owner: string) {
  const cwd = join(owner, "workspace");
  if (!(await existing(cwd))?.isDirectory()) return;
  const path = join(owner, "bot-mentions.json");
  const manifest = await openFile(path);
  if (!manifest) return;
  try {
    const manifestContent = await manifest.handle.readFile("utf8");
    const entries: unknown = JSON.parse(manifestContent);
    if (!Array.isArray(entries) || !entries.every(validMention)) return;
    for (const { file, botId } of entries) {
      const filename = join(cwd, file);
      const candidate = await openFile(filename);
      if (!candidate) continue;
      try {
        const content = botId + "\n";
        if (candidate.stat.size === Buffer.byteLength(content) && await candidate.handle.readFile("utf8") === content &&
            !await removeUnchanged(filename, candidate.stat, content)) return;
      } finally {
        await candidate.handle.close();
      }
    }
    await removeUnchanged(path, manifest.stat, manifestContent);
  } finally {
    await manifest.handle.close();
  }
}

export async function cleanLegacyBotMentions(root: string) {
  const bots = join(root, "bots");
  if (!(await existing(bots))?.isDirectory()) return;
  for (const owner of await readdir(bots, { withFileTypes: true })) {
    if (!owner.isDirectory() || !botId.test(owner.name)) continue;
    await cleanOwner(join(bots, owner.name)).catch((error) => console.warn("Could not clean legacy Bot references:", error));
  }
}
