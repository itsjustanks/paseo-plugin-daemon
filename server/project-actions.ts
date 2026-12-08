import type { PluginServerContext } from "@getpaseo/plugin/server";
import { renameProject } from "../shared/project-actions";
/** Adapter uses the official host-scoped CLI project rename, never filesystem rename. */
export function registerProjectActions(
  server: PluginServerContext,
  cli: { runLocal(args: readonly string[]): Promise<string> }
) {
  server.handle(renameProject, async ({ projectId, expectedRoot, name }, { paseo }) => {
    const current = (await paseo.projects.list()).projects.find((p) => p.projectId === projectId);
    if (!current || current.projectRootPath !== expectedRoot)
      throw Error("Project changed. Refresh before renaming.");
    await cli.runLocal(["project", "rename", "--json", "--", projectId, name]);
    const updated = (await paseo.projects.list()).projects.find((p) => p.projectId === projectId);
    if (!updated || updated.projectRootPath !== expectedRoot || updated.projectDisplayName !== name)
      throw Error("Rename was not confirmed. Refresh the project list.");
    return { name: updated.projectDisplayName };
  });
}
