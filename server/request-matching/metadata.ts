import { constants } from "node:fs";
import { open, opendir, realpath, stat } from "node:fs/promises";
import { join, dirname } from "node:path";
import { parseSkillMd } from "../../shared/memories/skill-md";
import type { SkillMetadata } from "../../shared/request-matching";

export const INDEX_LIMIT = 4000;
const HEADER_BYTES = 8192;
export type SkillRoot = { path: string; scope: "user" | "project"; private?: boolean };
/** Explicit preview/refresh only. No recursive walk and no body parsing. */
export async function readMetadata(roots: SkillRoot[]) {
  const skills: SkillMetadata[] = [];
  let examined = 0, truncated = false;
  for (const root of roots) {
    let dir;
    try { dir = await opendir(root.path); } catch (error) {
      if (["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) continue;
      throw Error("A skill metadata directory could not be read.");
    }
    for await (const entry of dir) {
      if (++examined > INDEX_LIMIT) { truncated = true; break; }
      if (entry.name.startsWith(".") || (root.private && entry.isSymbolicLink()) || (!entry.isDirectory() && !entry.isSymbolicLink())) continue;
      const path = join(root.path, entry.name, "SKILL.md");
      let file;
      try {
        file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
        if (!(await file.stat()).isFile()) continue;
        const buffer = Buffer.alloc(HEADER_BYTES);
        const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
        const text = buffer.subarray(0, bytesRead).toString("utf8");
        const header = /^(?:\uFEFF)?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.exec(text)?.[0];
        if (!header) continue;
        const parsed = parseSkillMd(header);
        if (parsed.headerBroken || !parsed.name || !parsed.description || parsed.disableModelInvocation || parsed.userInvocable === false) continue;
        if (parsed.name.length > 200 || path.length > 2048) continue;
        skills.push({ name: parsed.name, description: parsed.description.slice(0, 1600), path: await realpath(path), scope: root.scope, source: root.private ? "tools" : "provider" });
      } catch (error) {
        if (!["ENOENT", "ENOTDIR", "ELOOP"].includes((error as NodeJS.ErrnoException).code ?? "")) throw Error("Skill metadata could not be read. Refresh after repairing its permissions.");
      } finally { await file?.close(); }
    }
    if (truncated) break;
  }
  // Directory iteration order is immaterial to ranking; cap overflow is reported.
  return { skills, truncated };
}
/** Stop at the nearest checkout boundary; never include a sibling project's skills. */
export async function projectRoots(cwd: string, provider: string): Promise<SkillRoot[]> {
  const roots: SkillRoot[] = [];
  let current = await realpath(cwd);
  for (let depth = 0; depth < 32; depth++) {
    roots.push({ path: join(current, provider === "claude" ? ".claude" : ".agents", "skills"), scope: "project" });
    if (provider === "codex") roots.push({ path: join(current, ".codex", "skills"), scope: "project" });
    // A .git file is a checkout boundary too (linked worktrees).
    try { await stat(join(current, ".git")); break; } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return roots;
}
