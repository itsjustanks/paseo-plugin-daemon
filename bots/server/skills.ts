import { cp, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import { execCommand } from "@getpaseo/plugin/server";
import { parseDocument } from "yaml";
import type { Skill, SkillManagementChange, SkillManagementReview } from "../shared/bots";
import { skillFrontMatter } from "../shared/skill-markdown.ts";
import { isWindowsDeviceName } from "./windows-filenames.ts";

const validName = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const linkPart = /^[\w.-]+$/;
type SkillLink = { repo: string; name?: string; ref?: string; path?: string };

export function parseSkillLink(source: string): SkillLink {
  const url = new URL(source);
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const [owner, repository, action, ref, ...path] = parts;
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      !owner || !repository || parts.some((part) => !linkPart.test(part) || part === "." || part === "..")) {
    throw new Error("INVALID_SKILL_SOURCE");
  }
  const repo = "https://github.com/" + owner + "/" + repository.replace(/\.git$/, "") + ".git";
  if ((url.hostname === "skills.sh" || url.hostname === "www.skills.sh") && parts.length === 3 && validName.test(action)) {
    return { repo, name: action };
  }
  if (url.hostname !== "github.com") throw new Error("INVALID_SKILL_SOURCE");
  if (parts.length === 2) return { repo };
  if ((action === "tree" || action === "blob") && ref && path.length) {
    if (path.at(-1) === "SKILL.md") path.pop();
    return { repo, ref, path: path.join("/") };
  }
  throw new Error("INVALID_SKILL_SOURCE");
}

async function exists(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

function metadata(markdown: string) {
  const header = skillFrontMatter.exec(markdown);
  const document = parseDocument(header?.[1] ?? "{}");
  const field = (key: string) => {
    const value = document.get(key);
    return typeof value === "string" ? value.trim() : "";
  };
  return { id: field("name"), description: field("description"), body: markdown.slice(header?.[0].length ?? 0).trim(), document };
}

export function readLocalSkill(markdown: string, installedId?: string): Skill | null {
  const { id: name, description, body, document } = metadata(markdown);
  const id = installedId ?? name;
  if (document.errors.length || !name || !validName.test(id) || id.length > 64) return null;
  return { id, description, body, enabled: true, source: "local" };
}

async function discover(path: string, depth = 0): Promise<string[]> {
  if (depth > 8) return [];
  if (!(await lstat(path)).isDirectory()) throw new Error("INVALID_SKILL_SOURCE");
  if ((await exists(join(path, "SKILL.md")))?.isFile()) return [path];
  const entries = await readdir(path, { withFileTypes: true });
  const matches: string[] = [];
  for (const entry of entries) {
    if (entry.isDirectory() && entry.name !== "node_modules" && !entry.name.startsWith(".")) {
      matches.push(...await discover(join(path, entry.name), depth + 1));
      if (matches.length > 200) throw new Error("TOO_MANY_SKILLS");
    }
  }
  return matches;
}

async function withSource<T>(source: string, protectedRoot: string | undefined, pinnedRevision: string | undefined, handle: (items: { path: string; skill: Skill }[]) => Promise<T>) {
  const local = isAbsolute(source);
  const root = local ? null : await realpath(await mkdtemp(join(tmpdir(), "paseo-skill-import-")));
  try {
    const link = root ? parseSkillLink(source) : undefined;
    const checkout = root ? join(root, "repo") : undefined;
    let revision: string | undefined;
    if (link && checkout) {
      const globalConfig = join(dirname(checkout), "gitconfig");
      await writeFile(globalConfig, "", { flag: "wx", mode: 0o600 });
      const env: NodeJS.ProcessEnv = { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: globalConfig, GIT_CONFIG_NOSYSTEM: "1",
        GIT_TERMINAL_PROMPT: "0" };
      for (const key of ["SystemRoot", "WINDIR", "ComSpec", "PATHEXT", "TEMP", "TMP",
        "http_proxy", "https_proxy", "all_proxy", "no_proxy", "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY"]) {
        const value = process.env[key];
        if (value !== undefined) env[key] = value;
      }
      await execCommand("git", ["-c", "http.followRedirects=false", "-c", "credential.helper=",
        "init", "--quiet", checkout], { env, timeout: 15_000 });
      await execCommand("git", ["-c", "http.followRedirects=false", "-c", "credential.helper=",
        "fetch", "--quiet", "--depth=1", "--", link.repo, pinnedRevision ?? link.ref ?? "HEAD"], { cwd: checkout, env, timeout: 45_000 });
      await execCommand("git", ["checkout", "--quiet", "--detach", "FETCH_HEAD"], { cwd: checkout, env, timeout: 25_000 });
      revision = (await execCommand("git", ["rev-parse", "HEAD"], { cwd: checkout, env })).stdout.trim();
    }
    const directory = checkout ? join(checkout, link?.path ?? "") : await realpath(source);
    if (local && protectedRoot) {
      const fromRoot = relative(protectedRoot, directory);
      const toRoot = relative(directory, protectedRoot);
      const outside = (path: string) => path === ".." || path.startsWith(".." + sep) || isAbsolute(path);
      if (!outside(fromRoot) || !outside(toRoot)) throw new Error("INVALID_SKILL_SOURCE");
    }
    if (pinnedRevision && revision !== pinnedRevision) throw new Error("INVALID_SKILL_SOURCE");
    if (checkout && relative(checkout, await realpath(directory)).startsWith("..")) throw new Error("INVALID_SKILL_SOURCE");
    const items = [];
    for (const path of await discover(directory)) {
      const { id, description, body } = metadata(await readFile(join(path, "SKILL.md"), "utf8"));
      if (!validName.test(id) || id.length > 64 || (link?.name && id !== link.name)) continue;
      const skill: Skill = { id, description, body, enabled: true, source: local ? "local" : link?.name ? "skills.sh" : "github",
        ...(local ? {} : { url: source, revision }) };
      items.push({ path, skill });
    }
    if (!items.length) throw new Error("NO_SKILLS_FOUND");
    return await handle(items);
  } finally {
    if (root) await rm(root, { recursive: true, force: true });
  }
}

function pickSkills<T extends { skill: Skill }>(items: T[], selected?: string[]) {
  const picked = selected ? items.filter(({ skill }) => selected.includes(skill.id)) : items;
  const ids = new Set(picked.map(({ skill }) => skill.id));
  if (ids.size !== picked.length || (selected && ids.size !== new Set(selected).size)) throw new Error("AMBIGUOUS_SKILL_SOURCE");
  return picked;
}

export function createSkills(workspace: string, protectedRoot?: string) {
  const activePath = join(workspace, ".agents", "skills");
  const inactivePath = join(dirname(workspace), "disabled-skills");
  const provenancePath = join(dirname(workspace), "skill-sources");
  const backupPath = join(dirname(workspace), "skill-versions");
  function check(id: string) {
    if (!validName.test(id) || id.length > 64 || (process.platform === "win32" && isWindowsDeviceName(id))) {
      throw new Error("INVALID_SKILL_NAME");
    }
    return id;
  }
  async function locate(id: string) {
    const active = join(activePath, check(id));
    const inactive = join(inactivePath, id);
    for (const path of [active, inactive]) {
      const info = await exists(path);
      if (info && (!info.isDirectory() || await realpath(path) !== path)) throw new Error("INVALID_SKILL_SOURCE");
      if (info) return path;
    }
    return null;
  }
  async function ensureDestination(path: string) {
    await mkdir(path, { recursive: true, mode: 0o700 });
    if (await realpath(path) !== path) throw new Error("INVALID_SKILL_SOURCE");
  }
  async function saveSource(id: string, info: Pick<Skill, "source" | "url" | "revision">) {
    await ensureDestination(provenancePath);
    await writeFile(join(provenancePath, check(id) + ".json"), JSON.stringify(info), { mode: 0o600 });
  }
  async function readSkill(path: string, id: string, enabled: boolean): Promise<Skill | null> {
    const file = join(path, "SKILL.md");
    if (!(await exists(file))?.isFile()) return null;
    const { description, body } = metadata(await readFile(file, "utf8"));
    const originFile = join(provenancePath, id + ".json");
    const origin = (await exists(originFile))?.isFile() ? JSON.parse(await readFile(originFile, "utf8")) : { source: "bot" };
    const canRestore = Boolean((await exists(join(backupPath, id + ".md")))?.isFile());
    return { ...origin, id, description, body, enabled, canRestore };
  }
  async function list(includeDisabled = true) {
    const skills: Skill[] = [];
    for (const directory of includeDisabled ? [activePath, inactivePath] : [activePath]) {
      if (!(await exists(directory))?.isDirectory()) continue;
      if (await realpath(directory) !== directory) throw new Error("INVALID_SKILL_SOURCE");
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        if (!entry.isDirectory() || !validName.test(entry.name) || entry.name.length > 64) continue;
        const skill = await readSkill(join(directory, entry.name), entry.name, directory === activePath);
        if (skill) skills.push(skill);
      }
    }
    return skills.sort((a, b) => a.id.localeCompare(b.id));
  }
  async function prepareWrite(input: { id: string; description: string; body: string }, source: "bot" | "user", creating: boolean) {
    const existing = await locate(input.id);
    if (creating && existing) throw new Error("SKILL_EXISTS");
    if (!creating && !existing) throw new Error("SKILL_NOT_FOUND");
    const path = existing ?? join(activePath, input.id);
    const before = existing ? await readSkill(path, input.id, dirname(path) === activePath) : null;
    if (before && source === "bot" && before.source !== "bot") throw new Error("SKILL_USER_OWNED");
    const file = join(path, "SKILL.md");
    const original = before ? await readFile(file, "utf8") : "";
    const { document } = metadata(original);
    document.set("name", input.id);
    document.set("description", input.description.replace(/\s+/g, " "));
    return { path, file, before, original, result: `---\n${document.toString()}---\n\n${input.body}\n` };
  }
  async function commitWrite(input: { id: string; description: string; body: string }, source: "bot" | "user", creating: boolean, expected?: string) {
    const { path, file, before, original, result } = await prepareWrite(input, source, creating);
    if (expected !== undefined && original !== expected) throw new Error("REVIEW_CONFLICT");
    if (creating) {
      await ensureDestination(activePath);
      const stage = await mkdtemp(join(activePath, ".skill-"));
      try {
        await writeFile(join(stage, "SKILL.md"), result, { mode: 0o600 });
        await saveSource(input.id, { source });
        await rename(stage, path);
      } finally {
        await rm(stage, { recursive: true, force: true });
      }
      return;
    }
    await ensureDestination(path);
    const temp = join(path, ".SKILL.md.tmp");
    if (before) {
      await ensureDestination(backupPath);
      await writeFile(join(backupPath, input.id + ".md"), original, { mode: 0o600 });
    }
    await rm(temp, { force: true });
    await writeFile(temp, result, { mode: 0o600, flag: "wx" });
    await rename(temp, file);
  }
  async function inspectSkillChange(input: Exclude<SkillManagementChange, { action: "import" }>, owner: string) {
    const path = await locate(input.id);
    const skill = path && await readSkill(path, input.id, dirname(path) === activePath);
    if (!path || !skill) throw new Error("SKILL_NOT_FOUND");
    let restoredContent: string | undefined;
    if (input.action === "restore") {
      if (skill.source !== "bot") throw new Error("SKILL_USER_OWNED");
      if (!skill.canRestore) throw new Error("SKILL_NO_HISTORY");
      restoredContent = await readFile(join(backupPath, input.id + ".md"), "utf8");
    }
    if (input.action === "toggle" && input.enabled === skill.enabled) throw new Error("REVIEW_NO_CHANGES");
    const revision = await readFile(join(path, "SKILL.md"), "utf8");
    const preview: SkillManagementReview = {
      kind: "skill.manage", owner, skills: [skill], restoredContent,
      ...(input.action === "restore" && { currentContent: revision }),
      action: input.action === "toggle" ? input.enabled ? "enable" : "disable" : input.action,
    };
    return { preview, revision };
  }
  async function copyImported(picked: { path: string; skill: Skill; body?: string }[]) {
    for (const { skill } of picked) if (await locate(skill.id)) throw new Error("SKILL_EXISTS");
    await ensureDestination(activePath);
    const stage = await mkdtemp(join(dirname(workspace), "skill-import-"));
    const moved: string[] = [];
    try {
      for (const { path, skill, body } of picked) {
        await cp(path, join(stage, skill.id), { recursive: true, filter: async (entry) => {
          if (basename(entry).toLowerCase() === ".git") return false;
          const stat = await lstat(entry);
          if (!stat.isDirectory() && !stat.isFile()) throw new Error("INVALID_SKILL_RESOURCE");
          return true;
        } });
        if (body !== undefined) {
          const file = join(stage, skill.id, "SKILL.md");
          const original = await readFile(file, "utf8");
          const header = skillFrontMatter.exec(original)?.[0];
          if (!header) throw new Error("INVALID_SKILL_SOURCE");
          await writeFile(file, header + (header.endsWith("\n") ? "\n" : "\n\n") + body + "\n");
        }
      }
      for (const { skill } of picked) {
        const { source: origin, url, revision } = skill;
        await saveSource(skill.id, { source: origin, url, revision });
        await rename(join(stage, skill.id), join(activePath, skill.id));
        moved.push(skill.id);
      }
    } catch (error) {
      await Promise.all(moved.map((id) => rm(join(activePath, id), { recursive: true, force: true })));
      throw error;
    } finally {
      await rm(stage, { recursive: true, force: true });
    }
  }

  function importSkills(source: string, selected?: string[], revision?: string) {
    return withSource(source, protectedRoot, revision, (items) => copyImported(pickSkills(items, selected)));
  }

  async function restore(id: string, source: "bot" | "user") {
    const path = await locate(id);
    if (!path) throw new Error("SKILL_NOT_FOUND");
    await ensureDestination(path);
    const skill = await readSkill(path, id, dirname(path) === activePath);
    if (source === "bot" && skill?.source !== "bot") throw new Error("SKILL_USER_OWNED");
    if (!skill?.canRestore) throw new Error("SKILL_NO_HISTORY");
    await rename(join(backupPath, id + ".md"), join(path, "SKILL.md"));
  }

  async function toggle(id: string, enabled: boolean) {
    const path = await locate(id);
    if (!path) throw new Error("SKILL_NOT_FOUND");
    const directory = enabled ? activePath : inactivePath;
    if (dirname(path) !== directory) {
      await ensureDestination(directory);
      await rename(path, join(directory, id));
    }
  }

  async function remove(id: string) {
    const path = await locate(id);
    if (!path) throw new Error("SKILL_NOT_FOUND");
    if (await realpath(path) !== path) throw new Error("INVALID_SKILL_SOURCE");
    await rm(path, { recursive: true });
    await rm(join(provenancePath, id + ".json"), { force: true });
    await rm(join(backupPath, id + ".md"), { force: true });
  }

  return {
    list,
    available: async () => (await list(false)).map(({ id, description }) => ({ id, description })),
    readEnabled: async (id: string) => {
      const path = await locate(id);
      const skill = path && dirname(path) === activePath ? await readSkill(path, id, true) : null;
      if (!skill || !path) throw new Error("SKILL_NOT_FOUND");
      return { id, description: skill.description, body: skill.body, path: join(path, "SKILL.md") };
    },
    commitWrite,
    copyImported,
    previewWrite: async (input: { id: string; description: string; body: string }, creating: boolean) => {
      const { original, result } = await prepareWrite(input, "bot", creating);
      return { before: original, after: result };
    },
    inspectSkillChange,
    previewImport: (source: string, selected?: string[], revision?: string) =>
      withSource(source, protectedRoot, revision, async (items) => {
        const picked = pickSkills(items, selected);
        for (const { skill } of picked) if (await locate(skill.id)) throw new Error("SKILL_EXISTS");
        return picked.map(({ skill }) => skill);
      }),
    preview: (source: string) => withSource(source, protectedRoot, undefined, async (items) => items.map(({ skill }) => skill)),
    write: async (input: { id: string; description: string; body: string }, source: "bot" | "user", creating: boolean) => {
      await commitWrite(input, source, creating);
      return list();
    },
    import: async (...args: Parameters<typeof importSkills>) => { await importSkills(...args); return list(); },
    toggle: async (...args: Parameters<typeof toggle>) => { await toggle(...args); return list(); },
    restore: async (...args: Parameters<typeof restore>) => { await restore(...args); return list(); },
    remove: async (...args: Parameters<typeof remove>) => { await remove(...args); return list(); },
    commitManagement: async (input: SkillManagementChange) => {
      switch (input.action) {
        case "import": return importSkills(input.source, input.selected, input.revision);
        case "toggle": return toggle(input.id, input.enabled);
        case "restore": return restore(input.id, "bot");
        case "delete": return remove(input.id);
      }
    },
  };
}
