import assert from "node:assert/strict";
import fs, { link, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { createStore } from "../server/store.ts";

test("Bot profile changes leave workspaces free of generated references", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "bot-mentions-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = createStore(root);
  const cwd = store.workspace("primary");
  await mkdir(cwd, { recursive: true });
  const bot = await store.create({ name: "研究助手" }, { prepare: (workspace) => mkdir(workspace, { recursive: true }) });
  assert.deepEqual(await readdir(cwd), []);
  assert.deepEqual(await readdir(store.workspace(bot.id)), []);
  await store.update(bot.id, { name: "审阅助手" });
  await store.remove(bot.id);
  assert.deepEqual(await readdir(dirname(cwd)), ["workspace"]);
});

test("legacy cleanup removes indexed unmodified files and preserves user files and links", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "bot-mentions-upgrade-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const { cleanLegacyBotMentions } = await import("../server/legacy-bot-mentions.ts");
  const ownerId = "4941ea32-cc0d-4d10-b90a-a6c416a663c2";
  const cwd = join(root, "bots", ownerId, "workspace");
  const outside = join(root, "project");
  const manifest = join(dirname(cwd), "bot-mentions.json");
  await mkdir(cwd, { recursive: true });
  await mkdir(outside);
  await writeFile(join(cwd, "Ally.bot"), "primary\n");
  await writeFile(join(cwd, "Ally.md"), "primary\n");
  await writeFile(join(cwd, "edited.bot"), "edited by user");
  await writeFile(join(cwd, "unindexed.bot"), "primary\n");
  await writeFile(join(outside, "outside.bot"), "primary\n");
  await link(join(outside, "outside.bot"), join(cwd, "hardlinked.bot"));
  await symlink(join(outside, "outside.bot"), join(cwd, "linked.bot"));
  await writeFile(manifest, JSON.stringify(["Ally.bot", "Ally.md", "edited.bot", "linked.bot", "hardlinked.bot", "missing.bot"]
    .map((file) => ({ file, botId: "primary" }))));
  const malformed = join(root, "bots", "primary", "bot-mentions.json");
  await mkdir(join(dirname(malformed), "workspace"), { recursive: true });
  await writeFile(malformed, JSON.stringify([{ file: "../outside.bot", botId: "primary" }]));
  await symlink(dirname(cwd), join(root, "bots", "76523779-60d8-402f-bdd2-37a338094c49"));

  await cleanLegacyBotMentions(root);
  await cleanLegacyBotMentions(root);
  assert.deepEqual((await readdir(cwd)).sort(), ["edited.bot", "hardlinked.bot", "linked.bot", "unindexed.bot"]);
  assert.equal(await readFile(join(cwd, "edited.bot"), "utf8"), "edited by user");
  assert.equal(await readFile(join(cwd, "linked.bot"), "utf8"), "primary\n");
  assert.equal(await readFile(join(outside, "outside.bot"), "utf8"), "primary\n");
  assert.equal(await readFile(malformed, "utf8"), '[{"file":"../outside.bot","botId":"primary"}]');
  await assert.rejects(readFile(manifest), { code: "ENOENT" });
});

test("legacy cleanup preserves a file replaced by an editor during deletion", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "bot-mentions-save-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const { cleanLegacyBotMentions } = await import("../server/legacy-bot-mentions.ts");
  const workspace = join(root, "bots", "primary", "workspace");
  const original = join(workspace, "Ally.bot");
  const draft = join(workspace, "editor-draft");
  await mkdir(workspace, { recursive: true });
  await writeFile(original, "primary\n");
  await writeFile(draft, "edited by user");
  await writeFile(join(dirname(workspace), "bot-mentions.json"), '[{"file":"Ally.bot","botId":"primary"}]');

  const realRename = rename;
  const realUnlink = unlink;
  const beforeDelete = async (path) => {
    if (path === original) await realRename(draft, original);
  };
  const move = t.mock.method(fs, "rename", async (path, target) => {
    await beforeDelete(path);
    return realRename(path, target);
  });
  const remove = t.mock.method(fs, "unlink", async (path) => {
    await beforeDelete(path);
    return realUnlink(path);
  });
  syncBuiltinESMExports();
  try {
    await cleanLegacyBotMentions(root);
  } finally {
    move.mock.restore();
    remove.mock.restore();
    syncBuiltinESMExports();
  }
  assert.equal(await readFile(original, "utf8"), "edited by user");
});
