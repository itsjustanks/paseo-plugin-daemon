import { randomUUID, createHash } from "node:crypto";
import { constants } from "node:fs";
import { lstat, mkdir, open, opendir, readdir, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { swapFile } from "./memories/write";
import { parse as toml } from "smol-toml";
import { stripJsonComments, stripTrailingCommas } from "./connectors/mcpjson";
import type { PaseoApi } from "@getpaseo/client";
import {
  projectIndex,
  projectDirectory,
  projectMeasure,
  projectCreateFolder,
  projectCreateFile,
  projectFile,
  projectMcp,
  projectSearch,
  projectChange,
} from "../shared/project-browser";

import { sortDirectory, type DirectoryEntry, type DirectorySort } from "../shared/project-directory";
import { createDiskBrowser } from "./disk-browser";
const PAGE = 100;
const snapshots = new Map<string, { key: string; at: number; entries: DirectoryEntry[]; partial: boolean }>();
const latestMeasurements = new Map<string, Awaited<ReturnType<ReturnType<typeof createDiskBrowser>["measure"]>>>();
const measurements = new Map<string, ReturnType<typeof createDiskBrowser>>();
const measurementKey = (root: string, path: string) => JSON.stringify([root, path]);
export async function measureProjectDirectory(root: string, path: string, action: "start" | "status" | "cancel", id?: string) {
  const directory = await resolveTarget(root, path), key = measurementKey(root, path);
  let browser = measurements.get(key);
  if (!browser && action === "start") {
    for (const [oldKey, old] of measurements) {
      const prior = latestMeasurements.get(oldKey);
      if (prior && old.status(prior.id).phase !== "running") { old.close(); measurements.delete(oldKey); latestMeasurements.delete(oldKey); }
    }
    if (measurements.size >= 4) throw Error("Measurement slots are full. Refresh the plugin session before measuring another directory.");
    browser = createDiskBrowser(); measurements.set(key, browser);
  }
  if (!browser) throw Error("No measurement for this project directory.");
  if (action === "start") { const job = await browser.measure(directory); latestMeasurements.set(key,job); return job; }
  if (!id) throw Error("Choose this directory’s measurement.");
  const job = action === "cancel" ? browser.cancel(id) : browser.status(id); latestMeasurements.set(key,job); return job;
}
const PREVIEW = 64 * 1024;
const IMAGE_LIMIT = 512 * 1024;
function rasterType(bytes: Buffer) {
  if (bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")))
    return "image/png";
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    return "image/jpeg";
  if (["GIF87a", "GIF89a"].includes(bytes.toString("ascii", 0, 6)))
    return "image/gif";
  if (
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  )
    return "image/webp";
  return null;
}
async function projects(api: PaseoApi) {
  const { projects } = await api.projects.list();
  return projects.map((p) => ({
    id: p.projectId,
    name: p.projectDisplayName,
    root: p.projectRootPath,
  }));
}
async function resolveTarget(root: string, path: string) {
  if (
    isAbsolute(path) ||
    path.includes("\0") ||
    path.split(/[/\\]/).some((part) => part === "..")
  )
    throw Error("Invalid project path.");
  const base = await realpath(root);
  const requested = join(base, path);
  const actual = await realpath(requested);
  const rel = relative(base, actual);
  if (
    isAbsolute(rel) ||
    rel === ".." ||
    rel.startsWith(".." + sep) ||
    actual !== requested
  )
    throw Error("This path is outside the project or is a link.");
  return actual;
}
async function creationTarget(root: string, parent: string, name: string, kind: "file" | "folder") {
  const leaf = name.trim();
  if (!leaf || leaf === "." || leaf === ".." || /[/\\\x00-\x1f]/u.test(leaf) || Buffer.byteLength(leaf) > 255)
    throw Error(`Enter one ${kind} name without path separators.`);
  // Creation, like edits, must never modify Git internals or recovery copies.
  if ([...parent.split(/[/\\]/), leaf].some(part => [".git", ".memories-backup"].includes(part.toLowerCase())))
    throw Error("Choose a project path outside Git metadata and backups.");
  const directory = await resolveTarget(root, parent);
  if (!(await lstat(directory)).isDirectory()) throw Error("Choose a project folder.");
  return { filename: join(directory, leaf), path: parent ? parent + "/" + leaf : leaf };
}
function creationError(error: unknown): never {
  if ((error as NodeJS.ErrnoException).code === "EEXIST") throw Error("A file or folder already uses this name.");
  throw error;
}
export async function createProjectFolder(root: string, parent: string, name: string) {
  const target = await creationTarget(root, parent, name, "folder");
  try { await mkdir(target.filename); } catch (error) { creationError(error); }
  return {path: target.path};
}
export async function createProjectFile(root: string, parent: string, name: string) {
  const target = await creationTarget(root, parent, name, "file");
  try {
    // O_EXCL makes competing requests and existing (even dangling) symlinks fail.
    const handle = await open(target.filename, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o666);
    await handle.close();
  } catch (error) { creationError(error); }
  return {path: target.path};
}
async function readDirectoryMetadata(directory:string,row:DirectoryEntry) {
  try {
    const info=await lstat(join(directory,row.name));
    row.kind=info.isSymbolicLink()?"link":info.isDirectory()?"folder":info.isFile()?"file":"other";
    row.modified=info.mtimeMs;
    if(info.isFile())row.bytes=info.size;
    return true;
  } catch { return false; }
}
export async function listDirectory(root: string, path: string, offset: number,
  options: { sort?: DirectorySort; descending?: boolean; snapshot?: string } = {}) {
  const directory = await resolveTarget(root, path);
  const key = JSON.stringify([directory, options.sort ?? "name", !!options.descending]);
  const now = Date.now();
  for (const [id, item] of snapshots) if (now - item.at > 60000) snapshots.delete(id);
  let id = options.snapshot, data = id ? snapshots.get(id) : undefined;
  if (id && (!data || data.key !== key)) throw Error("Listing expired or sorting changed. Refresh this directory.");
  if (!data) {
    // Index every native dirent once. Metadata bounds must never truncate names.
    const names = await readdir(directory, {withFileTypes:true});
    const entries: DirectoryEntry[] = names.map(child=>({name:child.name,kind:child.isDirectory()?"folder":child.isFile()?"file":child.isSymbolicLink()?"link":"other"}));
    let partial = false;
    if (options.sort && options.sort !== "name") {
      const deadline = now+2000;
      const metadataOrder = sortDirectory(entries,"name",false);
      let inspected = 0;
      for (const row of metadataOrder) {
        if (inspected >= 1000 || Date.now() >= deadline) { partial = true; break; }
        inspected++;
        if (!await readDirectoryMetadata(directory,row)) partial=true;
      }
    }
    await resolveTarget(root, path);
    const browser = measurements.get(measurementKey(root,path));
    // A completed/partial measurement is applied only when explicitly refreshing.
    const job = latestMeasurements.get(measurementKey(root,path));
    if (browser && job) for (const row of entries) {
      const measured = job.entries.find(item => item.name === row.name && item.kind === "directory");
      if (row.kind === "folder" && measured) { row.allocated = measured.allocated; row.measuredAt = job.startedAt; row.sizePartial = measured.partial || !measured.measured || job.phase !== "complete"; }
    }
    data = {key,at:now,entries:sortDirectory(entries,options.sort??"name",!!options.descending),partial};
    // Evict whole expired snapshots, never tails of a directory/page sequence.
    while (snapshots.size && (snapshots.size >= 20 || entries.length + [...snapshots.values()].reduce((sum,item)=>sum+item.entries.length,0)>200000))
      snapshots.delete(snapshots.keys().next().value!);
    id = randomUUID(); snapshots.set(id,data);
  }
  const page = data.entries.slice(offset,offset+PAGE);
  if (!options.sort || options.sort === "name") {
    const results=await Promise.all(page.map(row=>readDirectoryMetadata(directory,row)));
    if(results.some(ok=>!ok))data.partial=true;
    await resolveTarget(root,path);
  }
  return {entries:page,total:data.entries.length,next:offset+PAGE<data.entries.length?offset+PAGE:null,snapshot:id,partial:data.partial};
}
export async function previewFile(root: string, path: string) {
  const resolved = await resolveTarget(root, path);
  if (!(await lstat(resolved)).isFile()) throw Error("Choose a regular file.");
  const handle = await open(
    resolved,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
  );
  try {
    const stat = await handle.stat();
    const current = await lstat(await resolveTarget(root, path));
    if (!stat.isFile() || stat.dev !== current.dev || stat.ino !== current.ino)
      throw Error("The file changed. Open it again.");
    const buffer = Buffer.alloc(PREVIEW + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    const revision =
      bytesRead === stat.size && stat.size <= PREVIEW && stat.nlink === 1
        ? createHash("sha256")
            .update(buffer.subarray(0, bytesRead))
            .digest("hex")
        : undefined;
    const mime = rasterType(buffer.subarray(0, bytesRead));
    if (mime) {
      if (stat.size > IMAGE_LIMIT)
        return {
          text: null,
          bytes: stat.size,
          truncated: false,
          message: "This image exceeds the 512 KiB preview limit.",
        };
      let image = buffer.subarray(0, bytesRead);
      if (stat.size > bytesRead) {
        const full = Buffer.alloc(stat.size);
        image.copy(full);
        const rest = await handle.read(
          full,
          bytesRead,
          full.length - bytesRead,
          bytesRead
        );
        image = full.subarray(0, bytesRead + rest.bytesRead);
      }
      return {
        text: null,
        revision,
        image: "data:" + mime + ";base64," + image.toString("base64"),
        bytes: stat.size,
        truncated: false,
      };
    }
    const truncated = bytesRead > PREVIEW;
    const sample = buffer.subarray(0, Math.min(bytesRead, PREVIEW));
    try {
      if (sample.includes(0)) throw Error();
      const text = new TextDecoder("utf-8", {
        fatal: true,
        ignoreBOM: true,
      }).decode(sample, { stream: truncated });
      return {
        text,
        bytes: stat.size,
        truncated,
        ...(revision ? { revision } : {}),
      };
    } catch {
      return {
        text: null,
        bytes: stat.size,
        truncated: false,
        revision,
        message: "No preview for this file type.",
      };
    }
  } finally {
    await handle.close();
  }
}
const excluded = new Set([".git", "node_modules", ".memories-backup"]);
export async function searchFiles(root: string, query: string) {
  const terms = query.trim().toLowerCase().split(/\s+/);
  const folders = [""],
    paths: string[] = [];
  let visits = 0,
    partial = false;
  const deadline = Date.now() + 2500;
  while (folders.length) {
    const folder = folders.shift()!;
    try {
      const entries = await opendir(await resolveTarget(root, folder));
      for await (const entry of entries) {
        if (++visits > 20000 || Date.now() > deadline)
          return { paths, partial: true };
        if (excluded.has(entry.name)) continue;
        const path = folder ? folder + "/" + entry.name : entry.name;
        if (entry.isDirectory()) folders.push(path);
        else if (
          entry.isFile() &&
          terms.every((term) => path.toLowerCase().includes(term))
        ) {
          paths.push(path);
          if (paths.length === 100) return { paths, partial: true };
        }
      }
    } catch (error) {
      if (!folder) throw error;
      partial = true;
    }
  }
  return { paths: paths.sort(), partial };
}
export async function changeFile(
  root: string,
  path: string,
  expected: string,
  change:
    | { kind: "save"; text: string }
    | { kind: "remove"; confirmedPath: string }
) {
  if (
    path
      .split(/[/\\]/)
      .some(
        (segment) =>
          segment.toLowerCase() === ".git" ||
          segment.toLowerCase() === ".memories-backup"
      )
  )
    throw Error("Choose a project file outside Git metadata and backups.");
  if (change.kind === "remove" && change.confirmedPath !== path)
    throw Error("Confirm the selected file.");
  const resolved = await resolveTarget(root, path);
  const current = await previewFile(root, path);
  if (!current.revision || current.revision !== expected)
    throw Error(
      "File changed or exceeds the inline limit. Reopen it before changing it."
    );
  if (
    change.kind === "save" &&
    (current.text === null || Buffer.byteLength(change.text) > PREVIEW)
  )
    throw Error("Open this file in its native editor.");
  const stat = await lstat(await resolveTarget(root, path));
  if (!stat.isFile() || stat.nlink !== 1)
    throw Error("Choose a regular, unlinked file.");
  const result = await swapFile(
    resolved,
    { hash: expected },
    change.kind === "save" ? change.text : null,
    stat.mode & 0o777,
    change.kind === "save" ? "saved" : "removed"
  );
  if (!result.ok) throw Error(result.error);
  return {
    backup:
      result.backupPath && relative(await realpath(root), result.backupPath),
  };
}
const projectConfigs = [
  [".mcp.json", "mcpServers"],
  [".cursor/mcp.json", "mcpServers"],
  [".vscode/mcp.json", "servers"],
  [".codex/config.toml", "mcp_servers"],
  ["opencode.json", "mcp"],
  ["opencode.jsonc", "mcp"],
] as const;

export async function projectServers(root: string) {
  const servers: { name: string; source: string }[] = [],
    unavailable: string[] = [];
  for (const [source, field] of projectConfigs) {
    try {
      const file = await previewFile(root, source);
      if (file.text === null || file.truncated) {
        unavailable.push(source);
        continue;
      }
      const config = source.endsWith(".toml")
        ? toml(file.text)
        : JSON.parse(
            stripTrailingCommas(stripJsonComments(file.text).text).text
          );
      const entries = config?.[field];
      if (!entries) continue;
      if (typeof entries !== "object" || Array.isArray(entries)) {
        unavailable.push(source);
        continue;
      }
      for (const name of Object.keys(entries)) servers.push({ name, source });
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT")
        unavailable.push(source);
    }
  }
  return { servers, unavailable };
}
export function registerProjects(server: PluginServerContext) {
  async function root(api: PaseoApi, id: string) {
    const p = (await projects(api)).find((row) => row.id === id);
    if (!p || !isAbsolute(p.root))
      throw Error("This project is unavailable on this host.");
    return p.root;
  }
  server.handle(projectMeasure, async ({projectId,path,action,id},{paseo}) => measureProjectDirectory(await root(paseo,projectId),path,action,id));
  server.handle(projectCreateFolder, async ({projectId, path, name}, {paseo}) =>
    createProjectFolder(await root(paseo, projectId), path, name)
  );
  server.handle(projectCreateFile, async ({projectId, path, name}, {paseo}) =>
    createProjectFile(await root(paseo, projectId), path, name)
  );
  server.handle(projectSearch, async ({ projectId, query }, { paseo }) =>
    searchFiles(await root(paseo, projectId), query)
  );
  server.handle(
    projectChange,
    async ({ projectId, path, expected, change }, { paseo }) =>
      changeFile(await root(paseo, projectId), path, expected, change)
  );
  server.handle(projectIndex, async (_, { paseo }) => ({
    projects: await projects(paseo),
  }));
  server.handle(projectDirectory, async (input, { paseo }) =>
    listDirectory(await root(paseo, input.projectId), input.path, input.offset, input)
  );
  server.handle(projectMcp, async ({ projectId }, { paseo }) =>
    projectServers(await root(paseo, projectId))
  );
  server.handle(projectFile, async (input, { paseo }) =>
    previewFile(await root(paseo, input.projectId), input.path)
  );
}
