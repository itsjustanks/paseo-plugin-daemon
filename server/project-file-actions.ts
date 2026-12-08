import { createHash } from "node:crypto";
import { lstat, realpath } from "node:fs/promises";
import { relative, isAbsolute, join, sep } from "node:path";
import { execFile } from "node:child_process";
import type { PaseoApi } from "@getpaseo/client";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  actionPath,
  withinPath,
  projectActionInspect,
  projectRelocate,
} from "../shared/project-file-actions";

// Walk with directory FDs and O_NOFOLLOW; renameat2 NOREPLACE is atomic even against external writers.
// No shell, recursive copy/delete, or rename-over-existing fallback is permitted.
const MOVE = String.raw`
import os,sys,ctypes,errno
root,source,destination,device,inode=sys.argv[1:]
fds=[]
def directory(parts):
 fd=os.open(root,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW);fds.append(fd)
 for part in parts:
  fd=os.open(part,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW,dir_fd=fd);fds.append(fd)
 return fd
try:
 s=source.split('/');d=destination.split('/')
 a=directory(s[:-1]);b=directory(d[:-1])
 st=os.stat(s[-1],dir_fd=a,follow_symlinks=False)
 if str(st.st_dev)!=device or str(st.st_ino)!=inode: raise OSError(errno.ESTALE,'changed')
 libc=ctypes.CDLL(None,use_errno=True)
 fn=libc.renameatx_np if sys.platform=='darwin' else libc.renameat2;flag=4 if sys.platform=='darwin' else 1
 fn.argtypes=[ctypes.c_int,ctypes.c_char_p,ctypes.c_int,ctypes.c_char_p,ctypes.c_uint];fn.restype=ctypes.c_int
 if fn(a,os.fsencode(s[-1]),b,os.fsencode(d[-1]),flag): raise OSError(ctypes.get_errno(),'rename refused')
except (OSError,AttributeError) as e:
 print(getattr(e,'errno',errno.ENOSYS));sys.exit(1)
finally:
 for fd in reversed(fds):os.close(fd)
`;
export async function inspectProjectAction(root: string, path: string) {
  if (!actionPath(path))
    throw Error("Choose a path outside project roots, Git metadata and recovery folders.");
  const base = await realpath(root),
    requested = join(base, path),
    actual = await realpath(requested);
  if (
    actual !== requested ||
    !relative(base, actual) ||
    isAbsolute(relative(base, actual)) ||
    relative(base, actual).startsWith(".." + sep)
  )
    throw Error("Links and paths outside this project are unavailable.");
  const stat = await lstat(actual);
  if ((!stat.isFile() && !stat.isDirectory()) || stat.isSymbolicLink())
    throw Error("Choose a regular file or folder.");
  const revision = createHash("sha256")
    .update([stat.dev, stat.ino, stat.mtimeMs, stat.ctimeMs, stat.size].join(":"))
    .digest("hex");
  return { revision, kind: stat.isDirectory() ? ("folder" as const) : ("file" as const), stat, base };
}
const locks = new Set<string>();
export async function relocateProjectPath(root: string, path: string, destination: string, expected: string) {
  if (!["linux", "darwin"].includes(process.platform))
    throw Error("Atomic no-overwrite moves are unavailable on this host. No files were changed.");
  if (!actionPath(destination) || path === destination || withinPath(destination, path))
    throw Error("Choose a different destination outside the source folder and protected paths.");
  const lock = await realpath(root);
  if (locks.has(lock)) throw Error("Another file action is in progress. Try again.");
  locks.add(lock);
  try {
    const source = await inspectProjectAction(root, path);
    if (source.revision !== expected) throw Error("The source changed. Close this action and open it again.");
    // Check parent via established containment policy, then repeat using anchored FDs in the syscall adapter.
    const parent = destination.split("/").slice(0, -1).join("/");
    if (parent) {
      const target = await inspectProjectAction(root, parent);
      if (target.kind !== "folder") throw Error("Choose an existing destination folder.");
    }
    try {
      await lstat(join(source.base, destination));
      throw Error("A file or folder already uses the destination. Nothing was moved.");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
    await new Promise<void>((resolve, reject) =>
      execFile(
        "python3",
        ["-c", MOVE, source.base, path, destination, String(source.stat.dev), String(source.stat.ino)],
        { timeout: 10000, maxBuffer: 4096 },
        (error, stdout) => {
          if (!error) {
            resolve();
            return;
          }
          const code = Number(stdout.trim());
          reject(
            Error(
              code === 17 || code === 39 || code === 66
                ? "A file or folder already uses the destination. Nothing was moved."
                : code === 18
                ? "Moving across filesystems is unavailable. Nothing was moved."
                : "The move was refused. Refresh and check source, destination and host support."
            )
          );
        }
      )
    );
    return { path: destination };
  } finally {
    locks.delete(lock);
  }
}
async function checkWorkspaceDirectories(paseo: PaseoApi, source: string) {
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await paseo.workspaces.list({ page: { limit: 100, cursor } });
    for (const workspace of page.entries) {
      const root = workspace.workspaceDirectory || workspace.projectRootPath;
      if (!root) continue;
      const path = await realpath(root).catch(() => root);
      if (path === source || path.startsWith(source + sep)) {
        throw Error("This folder contains a registered workspace. Move files inside it individually.");
      }
    }
    if (!page.pageInfo.hasMore) return;
    const next = page.pageInfo.nextCursor;
    if (!next || seen.has(next)) throw Error("Couldn’t verify the host’s workspace directories.");
    seen.add(next);
    cursor = next;
  } while (cursor);
}

export function registerProjectFileActions(server: PluginServerContext) {
  const resolve = async (
    input: { projectId: string; root: string; path: string; destination?: string },
    paseo: PaseoApi
  ) => {
    const { projects } = await paseo.projects.list();
    const project = projects.find((p) => p.projectId === input.projectId);
    if (!project || project.projectRootPath !== input.root)
      throw Error("The registered project changed or is unavailable. Reopen Files.");
    const base = await realpath(input.root);
    for (const other of projects) {
      if (other.projectId === input.projectId) continue;
      const rel = relative(base, await realpath(other.projectRootPath).catch(() => other.projectRootPath))
        .split(sep)
        .join("/");
      if (
        rel &&
        actionPath(rel) &&
        (withinPath(rel, input.path) ||
          withinPath(input.path, rel) ||
          (input.destination && withinPath(input.destination, rel)))
      )
        throw Error("Registered project roots cannot be moved here.");
    }
    return base;
  };
  server.handle(projectActionInspect, async (input, { paseo }) => {
    const result = await inspectProjectAction(await resolve(input, paseo), input.path);
    return { revision: result.revision, kind: result.kind };
  });
  server.handle(projectRelocate, async (input, { paseo }) => {
    const base = await resolve(input, paseo);
    const source = await inspectProjectAction(base, input.path);
    if (source.kind === "folder") await checkWorkspaceDirectories(paseo, join(base, input.path));
    return relocateProjectPath(base, input.path, input.destination, input.expected);
  });
}
