import { strict as assert } from "node:assert";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

test("imports resources into one workspace and hides disabled skills from discovery", async (t) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "paseo-bot-skills-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = join(root, "source", "weekly");
  await mkdir(source, { recursive: true });
  await writeFile(join(source, "SKILL.md"), "---\nname: weekly\ndescription: Draft a report\n---\nGroup by project.\n");
  await writeFile(join(source, "template.md"), "# Report");
  await mkdir(join(source, ".git"));
  await writeFile(join(source, ".git", "config"), "Repository metadata");
  await mkdir(join(source, "nested", ".GIT"), { recursive: true });
  await writeFile(join(source, "nested", ".GIT", "config"), "Repository metadata");
  const { createSkills } = await import("../server/skills.ts");
  const first = createSkills(join(root, "first", "workspace"));
  const second = createSkills(join(root, "second", "workspace"));
  assert.equal((await first.import(source))[0].id, "weekly");
  assert.equal(await readFile(join(root, "first/workspace/.agents/skills/weekly/template.md"), "utf8"), "# Report");
  await assert.rejects(readFile(join(root, "first/workspace/.agents/skills/weekly/.git/config")), { code: "ENOENT" });
  await assert.rejects(readFile(join(root, "first/workspace/.agents/skills/weekly/nested/.GIT/config")), { code: "ENOENT" });
  await assert.rejects(first.import(source), /SKILL_EXISTS/);
  await first.toggle("weekly", false);
  assert.equal((await first.list())[0].enabled, false);
  await assert.rejects(readFile(join(root, "first/workspace/.agents/skills/weekly/SKILL.md")), /ENOENT/);
  assert.deepEqual(await second.list(), []);
  await first.toggle("weekly", true);
  assert.equal((await first.list())[0].enabled, true);
});

test("Windows rejects reserved Skill directory names before writing", async (t) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "paseo-bot-skills-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const platform = Object.getOwnPropertyDescriptor(process, "platform");
  t.after(() => Object.defineProperty(process, "platform", platform));
  Object.defineProperty(process, "platform", { value: "win32" });
  const { createSkills } = await import("../server/skills.ts");
  const skills = createSkills(join(root, "workspace"));
  await assert.rejects(skills.previewWrite({ id: "con", description: "Contact", body: "Body" }, true),
    { message: "INVALID_SKILL_NAME" });
});

test("maps only supported public skill links to a GitHub repository", async () => {
  const { parseSkillLink } = await import("../server/skills.ts");
  assert.deepEqual(parseSkillLink("https://skills.sh/vercel-labs/skills/find-skills"), {
    repo: "https://github.com/vercel-labs/skills.git", name: "find-skills",
  });
  assert.deepEqual(parseSkillLink("https://www.skills.sh/theclaymethod/unslop/unslop"), {
    repo: "https://github.com/theclaymethod/unslop.git", name: "unslop",
  });
  assert.deepEqual(parseSkillLink("https://github.com/owner/repo/tree/main/skills/foo"), {
    repo: "https://github.com/owner/repo.git", ref: "main", path: "skills/foo",
  });
  assert.throws(() => parseSkillLink("https://github.com.evil.example/owner/repo"), /INVALID_SKILL_SOURCE/);
  assert.throws(() => parseSkillLink("https://www.skills.sh.evil.example/owner/repo/foo"), /INVALID_SKILL_SOURCE/);
});

test("public Skill imports launch Git with an empty global configuration", async (t) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "paseo-skill-git-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const script = join(root, "git.cjs");
  await writeFile(script, `
    const assert = require("node:assert/strict");
    const fs = require("node:fs");
    assert.equal(fs.statSync(process.env.GIT_CONFIG_GLOBAL).isFile(), true);
    assert.equal(fs.readFileSync(process.env.GIT_CONFIG_GLOBAL, "utf8"), "");
    assert.equal(process.env.GIT_CONFIG_NOSYSTEM, "1");
    assert.equal(process.env.GIT_TERMINAL_PROMPT, "0");
    const args = process.argv.slice(2);
    if (args.includes("init")) fs.mkdirSync(args.at(-1));
    if (args.includes("checkout")) fs.writeFileSync("SKILL.md", "---\\nname: weekly\\n---\\nWeekly report\\n");
    if (args.includes("rev-parse")) console.log("a".repeat(40));
  `);
  if (process.platform === "win32") {
    await writeFile(join(root, "git.cmd"), `@"${process.execPath}" "${script}" %*\r\n`);
  } else {
    await writeFile(join(root, "git"), `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`, { mode: 0o700 });
  }
  const originalPath = process.env.PATH;
  t.after(() => {
    if (originalPath === undefined) delete process.env.PATH;
    else process.env.PATH = originalPath;
  });
  process.env.PATH = root;
  const { createSkills } = await import("../server/skills.ts");
  const skills = createSkills(join(root, "workspace"));
  const [skill] = await skills.previewImport("https://github.com/example/weekly");
  assert.equal(skill.id, "weekly");
  assert.equal(skill.revision, "a".repeat(40));
});

test("Bot edits can be restored and cannot overwrite a user-created Skill", async (t) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "paseo-bot-skills-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const { createSkills } = await import("../server/skills.ts");
  const skills = createSkills(join(root, "workspace"));
  await skills.write({ id: "me", description: "User", body: "Original" }, "user", true);
  await assert.rejects(skills.write({ id: "me", description: "Changed", body: "Agent edit" }, "bot", false), /SKILL_USER_OWNED/);
  await skills.write({ id: "bot", description: "Bot", body: "First" }, "bot", true);
  await skills.write({ id: "bot", description: "Revision", body: "Second" }, "bot", false);
  assert.equal((await skills.list()).find((item) => item.id === "bot").canRestore, true);
  const { preview } = await skills.inspectSkillChange({ action: "restore", id: "bot" }, "Review Bot");
  assert.match(preview.currentContent, /^---\n[^]*description: Revision[^]*\n---\n\nSecond\n$/);
  assert.match(preview.restoredContent, /^---\n[^]*description: Bot[^]*\n---\n\nFirst\n$/);
  await skills.restore("bot", "user");
  assert.equal((await skills.list()).find((item) => item.id === "bot").body, "First");
});

test("one assistant cannot import a private Skill from another assistant's directory", async (t) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "paseo-bot-skills-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const { createSkills } = await import("../server/skills.ts");
  const privateRoot = join(root, "bots");
  const other = join(privateRoot, "other", "workspace");
  await createSkills(other, privateRoot).write({ id: "other", description: "Private", body: "Private" }, "bot", true);
  const skills = createSkills(join(privateRoot, "mine", "workspace"), privateRoot);
  await assert.rejects(skills.preview(join(other, ".agents", "skills", "other")), /INVALID_SKILL_SOURCE/);
  assert.deepEqual(await skills.list(), []);
});
