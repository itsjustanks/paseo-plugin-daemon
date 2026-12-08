import { execFile } from "node:child_process";
import { lstat, stat } from "node:fs/promises";
import { join, isAbsolute } from "node:path";
import { promisify } from "node:util";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { safeCrossDaemonText } from "../shared/cross-daemon/privacy";
import { chatCheckout, workspaceCheckout, type Checkout } from "../shared/machine-checkout";

const run = promisify(execFile);

// Inspect only known filenames in the command's starting directory. Never read a setup script.
const setupNames = ["paseo.json", ".bb-env-setup.sh", "pnpm-lock.yaml", "package-lock.json", "yarn.lock",
  "bun.lock", "bun.lockb", "pyproject.toml", "requirements.txt", "Cargo.toml", "go.mod", "Gemfile", "Makefile"];

async function setupFiles(directory: string) {
  try {
    const found = await Promise.all(setupNames.map(async name => {
      try { return (await lstat(join(directory, name))).isFile() ? name : null; }
      catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return null; throw error; }
    }));
    return found.filter((name): name is string => name !== null);
  } catch { return null; }
}

export async function inspectCheckout(directory: string): Promise<Checkout> {
  const result: Checkout = { directory: safeCrossDaemonText(directory), state: "unknown",
    commit: null, branch: null, setupFiles: await setupFiles(directory), tracked: 0, untracked: 0 };
  // Do not inspect an ancestor repository when the requested native directory is missing.
  try { if (!isAbsolute(directory) || !(await stat(directory)).isDirectory()) return result; }
  catch { return result; }
  // One bounded Git read keeps HEAD, branch and working changes in the same snapshot.
  // Disable optional writes, rename detection and external file monitors on a UI read.
  try {
    const { stdout } = await run("git", ["--no-optional-locks", "-c", "core.fsmonitor=false",
      "status", "--porcelain=v2", "--branch", "--no-ahead-behind", "--no-renames", "--ignore-submodules=none", "--untracked-files=normal", "-z"],
      { cwd: directory, timeout: 4000, maxBuffer: 2 * 1024 * 1024, env: { ...process.env, LC_ALL: "C" } });
    result.state = "git";
    for (const row of stdout.split("\0")) {
      if (row.startsWith("# branch.oid ")) {
        const oid = row.slice("# branch.oid ".length);
        if (/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(oid)) result.commit = oid;
      } else if (row.startsWith("# branch.head ")) {
        const name = row.slice("# branch.head ".length);
        if (name !== "(detached)") result.branch = safeCrossDaemonText(name);
      } else if (row.startsWith("? ")) result.untracked++;
      else if (/^[1u] /.test(row)) result.tracked++;
    }
  } catch (error) {
    if (error instanceof Error && "stderr" in error && /^fatal: not a git repository\b/.test(String(error.stderr)))
      result.state = "folder";
  }
  return result;
}

export function registerWorkspaceCheckout(server: PluginServerContext) {
  server.handle(chatCheckout, async ({ agentId }, { paseo }) => {
    const agent = (await paseo.agents.ref(agentId).refresh())?.agent;
    if (!agent?.cwd || !isAbsolute(agent.cwd)) throw Error("Chat folder unavailable.");
    return inspectCheckout(agent.cwd);
  });
  server.handle(workspaceCheckout, async ({ workspaceId }, { paseo }) => {
    const workspace = await paseo.workspaces.ref(workspaceId).refresh();
    if (!workspace || workspace.archivingAt || ("background" in workspace && workspace.background)
        || !workspace.workspaceDirectory || !isAbsolute(workspace.workspaceDirectory)) throw Error("Workspace unavailable.");
    return inspectCheckout(workspace.workspaceDirectory);
  });
}
