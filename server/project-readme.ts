import { lstat, readdir, realpath } from "node:fs/promises";
import { join } from "node:path";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { projectReadme, rootReadme } from "../shared/project-readme";
/** Root metadata only. Never reads a file, recurses, or stats unrelated root entries. */
export async function findProjectReadme(root: string): Promise<string | null> {
  const base = await realpath(root);
  async function regular(name: string) {
    const path = join(base, name);
    try {
      if (!(await lstat(path)).isFile()) return false;
      return (await realpath(path)) === path && (await realpath(root)) === base;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return false;
      throw e;
    }
  }
  if (await regular("README.md")) return "README.md";
  const rows = await readdir(base, { withFileTypes: true });
  if ((await realpath(root)) !== base) throw Error("Project root changed.");
  const name = rootReadme(rows.map((row) => ({ name: row.name, kind: row.isFile() ? "file" : "other" })));
  return name && (await regular(name)) ? name : null;
}
export function registerProjectReadme(server: PluginServerContext) {
  server.handle(projectReadme, async ({ projectId }, { paseo }) => {
    const { projects } = await paseo.projects.list();
    const project = projects.find((p) => p.projectId === projectId);
    if (!project) throw Error("Project is not registered on this host.");
    return { path: await findProjectReadme(project.projectRootPath) };
  });
}
