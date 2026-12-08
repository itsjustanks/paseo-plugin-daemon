import { mkdir, realpath, stat } from "node:fs/promises";
import { isAbsolute, join, resolve, relative, sep } from "node:path";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { attachManagedFolder, createManagedFolder, folderName, managedFolderSettings, managedFolderStatus } from "../shared/managed-folders";

/** Only this explicit new-content flow is governed here; native attachment is unaffected. */
export function managedRoot(defaultRoot: string, configuredRoot: string) {
  const root = configuredRoot || defaultRoot;
  if (!isAbsolute(root)) throw Error("Projects root must be an absolute path on this host.");
  return resolve(root);
}

export async function makeManagedFolder(root: string, name: string, initializeRoot: boolean) {
  name = folderName.parse(name);
  if (!isAbsolute(root)) throw Error("Projects root must be absolute.");
  // Only the supplied Paseo-managed default is initialized automatically. A custom root
  // must exist, so a typo cannot create a new tree in home or temporary storage.
  if (initializeRoot) await mkdir(root, { recursive: true, mode: 0o700 });
  if (!(await stat(root)).isDirectory()) throw Error("Projects root must be a directory.");
  const canonicalRoot = await realpath(root);
  const directory = join(canonicalRoot, name);
  // Exclusive leaf creation: never reuse an existing checkout or symlink.
  await mkdir(directory, { mode: 0o700 });
  return directory;
}

/** Parent passes a durable directory inside Paseo-managed storage, never OS temp. */
export function registerManagedFolders(server: PluginServerContext, defaultRoot: string) {
  const settings = server.registerSettings(managedFolderSettings);
  const read = async () => {
    const state = await settings.read();
    if (state.status !== "ready") throw Error("Folder settings unavailable. Review settings before creating content.");
    return { root: managedRoot(defaultRoot, state.values.projectsRoot), configured: !!state.values.projectsRoot };
  };
  server.handle(managedFolderStatus, read);
  server.handle(attachManagedFolder, async ({ name, expectedRoot }, { paseo }) => {
    const current = await read();
    if (current.root !== expectedRoot) throw Error("Projects root changed. Review the destination and retry.");
    const root = await realpath(current.root);
    const directory = await realpath(join(root, folderName.parse(name)));
    const child = relative(root, directory);
    if (!child || child === ".." || child.startsWith(".." + sep) || isAbsolute(child) || !(await stat(directory)).isDirectory())
      throw Error("Choose an existing folder inside the configured projects root.");
    const workspace = await paseo.workspaces.open({ cwd: directory });
    return { directory, workspaceId: workspace.id };
  });
  server.handle(createManagedFolder, async ({ name, expectedRoot }, { paseo }) => {
    const current = await read();
    if (current.root !== expectedRoot) throw Error("Projects root changed. Review the destination and retry.");
    const directory = await makeManagedFolder(current.root, name, !current.configured);
    // No agent is created and no existing project is changed. Preserve the folder if
    // registration fails: acknowledgement uncertainty is not permission to delete it.
    try {
      const workspace = await paseo.workspaces.create({ source: { kind: "directory", path: directory }, title: name });
      return { directory, workspaceId: workspace.id };
    } catch { return { directory, workspaceId: null }; }
  });
}
