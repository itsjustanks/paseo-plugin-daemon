import { constants } from "node:fs";
import fs from "node:fs/promises";
import { join } from "node:path";
import { ADD_LIMITS, fileKind, safeRelativePath, type PlannedFile } from "../../shared/memories/skill-files";
import { skillNameOk } from "../../shared/memories/skill-md";
import { toolsSkillsDir, userHome } from "./env";
import { sha256 } from "./files";
import { baseCli } from "../../shared/memories/agents";
import { readDaemon, type Paseo } from "./daemon";

/** A host-local export also works on a paired computer with a hub-only BB library. */
const libraries = (home: string) => [join(home, ".bb", "skills"), join(home, ".local", "share", "paseo-tools", "bb-library")];

export async function bbSkillNames() {
  const result = new Set<string>();
  for (const root of libraries(userHome())) {
    const folders = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
    const names = folders.filter(f => f.isDirectory() && skillNameOk(f.name)).map(f => f.name);
    const files = await Promise.all(names.map(async name => (await fs.lstat(join(root, name, "SKILL.md")).catch(() => null))?.isFile() ? name : null));
    for (const name of files) if (name) result.add(name);
  }
  return [...result].sort();
}

/** Only the selected user skill. Project folders and symlinks never enter the import. */
export async function readBbSkill(name: string) {
  if (!skillNameOk(name)) throw Error("Invalid BB skill name.");
  let base = "";
  for (const root of libraries(await fs.realpath(userHome()))) {
    const path = join(root, name);
    if (await fs.lstat(path).catch(() => null)) { base = path; break; }
  }
  if (!base) throw Error("This skill is no longer in the host library.");
  const files: Array<PlannedFile & { sha256: string; data: Buffer }> = [];
  let total = 0;
  let visited = 0;
  async function visit(relative: string): Promise<void> {
    const dir = join(base, relative);
    if (await fs.realpath(dir) !== dir) throw Error("BB skill folders must be local directories without links.");
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const path = relative ? relative + "/" + entry.name : entry.name;
      if (++visited > ADD_LIMITS.files * 2 || path.split("/").length > 20) throw Error("This skill has too many entries.");
      if (entry.name.startsWith(".") || entry.name === "skills-lock.json" || !safeRelativePath(path)) throw Error("This skill contains a hidden or reserved path.");
      if (entry.isDirectory()) { await visit(path); continue; }
      if (!entry.isFile() || files.length >= ADD_LIMITS.files) throw Error("This skill contains unsupported files or exceeds the file limit.");
      const full = join(base, path);
      const handle = await fs.open(full, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const stat = await handle.stat();
        const current = await fs.lstat(full);
        if (!stat.isFile() || stat.dev !== current.dev || stat.ino !== current.ino || await fs.realpath(full) !== full) throw Error("A skill file changed while opening it.");
        if (stat.size > ADD_LIMITS.fileBytes || total + stat.size > ADD_LIMITS.totalBytes) throw Error("This skill exceeds the import size limit.");
        const data = Buffer.alloc(stat.size);
        let read = 0;
        while (read < data.length) {
          const chunk = await handle.read(data, read, data.length - read, read);
          if (!chunk.bytesRead) throw Error("A skill file changed while reading it.");
          read += chunk.bytesRead;
        }
        if ((await handle.stat()).size !== data.length) throw Error("A skill file changed while reading it.");
        total += data.length;
        const executable = Boolean(stat.mode & 0o111);
        files.push({ path, data, bytes: data.length, kind: fileKind(path, executable, data), executable, sha256: sha256(data) });
      } finally { await handle.close(); }
    }
  }
  await visit("");
  return files;
}

type LaunchRequest = { provider: string; purpose?: string; appendSystemPrompt?: string[] };
type HookHost = { addHook?(name: "agent.open.before", callback: (event: { request: LaunchRequest }, context?: { paseo: Paseo }) => Promise<LaunchRequest | void>): () => void };

/** Optional on older daemons. A copied skill prompt also works in an already-open agent. */
export function registerBbSkillHints(server: object) {
  return (server as HookHost).addHook?.("agent.open.before", async ({ request }, context) => {
    if (request.purpose === "history") return;
    const supported = ["claude", "codex", "opencode", "pi"];
    if (!supported.includes(request.provider)) {
      if (!context?.paseo) return;
      const config = await readDaemon(context.paseo).catch(() => null);
      if (!config || !supported.includes(baseCli(request.provider, config.launch))) return;
    }
    const root = toolsSkillsDir();
    if (root.length > 2048 || !(await fs.stat(root).catch(() => null))?.isDirectory()) return;
    const hint = `Private Tools skills: ${JSON.stringify(root)}. When explicitly asked, read <name>/SKILL.md there and follow its invocation rules.`;
    const prior = request.appendSystemPrompt ?? [];
    if (!prior.includes(hint)) return { ...request, appendSystemPrompt: [...prior, hint] };
  });
}
