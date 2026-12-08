import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmod, mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createBotImports } from "../server/bot-import.ts";
import { createReviews } from "../server/reviews.ts";
import { createSkills } from "../server/skills.ts";
import { createStore } from "../server/store.ts";
import { assistantRpc, reviewRpc } from "../shared/bots.ts";

const link = "https://download.octop.cloud/octop/market/experts/demo/1.0.0/demo-1.0.0.zip";

const scope = { botId: "source", agentId: "source-chat" };

async function importBot(store, url, request) {
  const imports = createBotImports({ request });
  const { importRef, untrustedTemplate: { name, role, skills } } = await imports.stage(scope, url);
  try {
    const reviews = createReviews(store, "", imports);
    const draft = await reviews.propose(scope.botId, scope.agentId, {
      kind: "bot.create", importRef, profile: { name, role }, skills: skills.map(({ id, body }) => ({ id, body })),
    });
    await reviews.resolve(scope.botId, scope.agentId, draft.id, "confirm");
    return (await store.list()).at(-1);
  } finally {
    await imports.release(importRef);
  }
}


async function setup(t, extra = {}, folder = "") {
  const root = await realpath(await mkdtemp(join(tmpdir(), "paseo-bot-import-test-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const data = join(root, "data");
  const store = createStore(data, false);
  const source = join(root, "source");
  const files = {
    "manifest.json": JSON.stringify({ id: "demo", label: { zh: "示例助手", en: "Demo Bot" }, color: "#000000", prompt_files: ["USER.md"] }),
    "SOUL.md": "Role principles\n",
    "IDENTITY.md": "Role identity\n",
    "USER.md": "Private user profile",
    "skills/folder/SKILL.md": "---\nname: demo-skill\ndescription: Demo Skill\n---\nSkill body\n",
    "skills/folder/resources/file.txt": "Skill resource",
    "skills/folder/scripts/entry.sh": "#!/bin/sh\n# Fixture only\n",
    ...extra,
  };
  for (const [name, content] of Object.entries(files)) {
    if (content === null) continue;
    const path = join(source, folder, name);
    await mkdir(join(path, ".."), { recursive: true });
    await writeFile(path, content);
    if (name.endsWith(".sh")) await chmod(path, 0o755);
  }
  const archive = join(root, "sample.zip");
  execFileSync("zip", ["-qr", archive, "."], { cwd: source });
  return { data, store, archive: await readFile(archive) };
}

test("rejects unsupported or invalid links before fetching or saving", async (t) => {
  const { store } = await setup(t);
  for (const [url, code] of [
    [link.replace(".cloud", ".cloud.example"), "BOT_IMPORT_UNSUPPORTED_SOURCE"],
    [link.replace("download.octop.cloud", "download.octop.cloud@example.org"), "BOT_IMPORT_UNSUPPORTED_SOURCE"],
    [link.replace("https:", "http:"), "BOT_IMPORT_INVALID_OCTOP_LINK"],
    [link.replace(".cloud", ".cloud:8080"), "BOT_IMPORT_INVALID_OCTOP_LINK"],
    [link.replace("https://", "https://user@"), "BOT_IMPORT_INVALID_OCTOP_LINK"],
    [link.replace("/experts/", "/files/"), "BOT_IMPORT_INVALID_OCTOP_LINK"],
    ["not a URL", "BOT_IMPORT_INVALID_LINK"],
  ]) {
    await assert.rejects(importBot(store, url, () => assert.fail("Unexpected download")), { message: code });
  }
  assert.deepEqual(await store.list(), []);
});

for (const folder of ["", "demo"]) {
  test(`imports the profile and private Skill tree from ${folder ? "a wrapped" : "a root"} package`, async (t) => {
    const { data, store, archive } = await setup(t, {}, folder);
    const bot = await importBot(store, link, (url, options) => {
      assert.equal(url.href, link);
      assert.equal(options.redirect, "error");
      return Promise.resolve(new Response(archive));
    });
    const expected = await store.create({ name: "Manual", role: "Manual role" });
    assert.deepEqual(bot, {
      ...expected, id: bot.id, name: "示例助手", role: "Role principles\n\n\nRole identity\n",
    });
    const workspace = store.workspace(bot.id);
    assert.deepEqual((await createSkills(workspace).list()).map(({ id, source, enabled }) => [id, source, enabled]),
      [["demo-skill", "local", true]]);
    assert.equal(await readFile(join(workspace, ".agents/skills/demo-skill/resources/file.txt"), "utf8"), "Skill resource");
    assert.equal((await stat(join(workspace, ".agents/skills/demo-skill/scripts/entry.sh"))).mode & 0o777, 0o700);
    for (const name of ["USER.md", "SOUL.md", "IDENTITY.md"]) {
      await assert.rejects(readFile(join(workspace, name)), { code: "ENOENT" });
    }
    assert.deepEqual(await store.get(bot.id), bot);
  });
}

test("download failures, oversized responses and invalid ZIPs leave no new Bot or Skill files", async (t) => {
  const { data, store, archive } = await setup(t, { "abcde.txt": "invalid path when renamed" });
  const existing = await store.create({ name: "Existing" });
  const oldFiles = await readdir(join(data, "bots")).catch(() => []);
  const traversal = Buffer.from(archive);
  for (let offset = traversal.indexOf("abcde.txt"); offset !== -1; offset = traversal.indexOf("abcde.txt", offset + 9)) {
    traversal.write("../ab.txt", offset);
  }
  for (const [response, error] of [
    [new Response(null, { status: 302, headers: { location: "https://example.org" } }), "BOT_IMPORT_DOWNLOAD_FAILED"],
    [new Response(archive, { headers: { "content-length": String(33 * 1024 * 1024) } }), "BOT_IMPORT_DOWNLOAD_FAILED"],
    [new Response("corrupt ZIP"), "BOT_IMPORT_INVALID_PACKAGE"],
    [new Response(traversal), "BOT_IMPORT_INVALID_PACKAGE"],
  ]) {
    await assert.rejects(importBot(store, link, async () => response), { message: error });
    assert.deepEqual(await store.list(), [existing]);
    assert.deepEqual(await readdir(join(data, "bots")).catch(() => []), oldFiles);
  }
});

test("rejects invalid and duplicate private skill IDs before creating a Bot", async (t) => {
  for (const name of ["Bad_ID", "demo-skill"]) {
    const { store, archive } = await setup(t, { "skills/other/SKILL.md": `---\nname: ${name}\n---\nBody` });
    await assert.rejects(importBot(store, link, async () => new Response(archive)), { message: "BOT_IMPORT_INVALID_PACKAGE" });
    assert.deepEqual(await store.list(), []);
  }
});

test("removes copied files when saving the Bot record fails", async (t) => {
  const { data, store, archive } = await setup(t);
  const existing = await store.create({ name: "Existing" });
  const oldDirectories = await readdir(join(data, "bots")).catch(() => []);
  await mkdir(join(data, "assistants.json.tmp"));
  await assert.rejects(importBot(store, link, async () => new Response(archive)), { message: "BOT_IMPORT_SAVE_FAILED" });
  assert.deepEqual(await store.list(), [existing]);
  assert.deepEqual(await readdir(join(data, "bots")).catch(() => []), oldDirectories);
});

test("rejects excessive implicit directory depth in an expert ZIP", async (t) => {
  const { store, archive } = await setup(t, { ["nested/".repeat(40) + "file.txt"]: "Nested resource" });
  await assert.rejects(importBot(store, link, async () => new Response(archive)), { message: "BOT_IMPORT_INVALID_PACKAGE" });
  assert.deepEqual(await store.list(), []);
});

test("an expired import cannot commit an already prepared workspace", async (t) => {
  const { data, store } = await setup(t);
  const existing = await store.create({ name: "Existing" });
  const before = await readdir(join(data, "bots")).catch(() => []);
  const deadline = new AbortController();
  await assert.rejects(store.create({ name: "Expired" }, {
    signal: deadline.signal,
    async prepare(workspace) {
      await mkdir(workspace, { recursive: true });
      await writeFile(join(workspace, "resource.txt"), "Staged resource");
      deadline.abort();
    },
  }), { name: "AbortError" });
  assert.deepEqual(await store.list(), [existing]);
  assert.deepEqual(await readdir(join(data, "bots")).catch(() => []), before);
});

const openBotLink = "https://openbot.run/marketplace/agents/research";
const listingPath = "/v1/marketplace/agents/research/listing";
const skillPath = (id, version) => `/v1/skills/${id}/versions/${version}/content`;
const brief = { skillId: "skill-brief", versionId: "brief-v7", slug: "evidence-brief" };
const comparison = { skillId: "skill-comparison", versionId: "comparison-v7", slug: "competitor-comparison" };
const listing = { name: " Research Desk ", description: "Research role\n\n", skills: [brief, comparison] };

async function skillZip(t, files, zipMode = "-qr") {
  const root = await mkdtemp(join(tmpdir(), "paseo-openbot-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = join(root, "source");
  for (const [path, content] of Object.entries(files)) {
    const target = join(source, path);
    await mkdir(join(target, ".."), { recursive: true });
    await writeFile(target, content);
  }
  const archive = join(root, "sample.zip");
  execFileSync("zip", [zipMode, archive, "."], { cwd: source });
  return readFile(archive);
}

function openBotRequest(responses) {
  const calls = [];
  const request = async (url, options) => {
    calls.push(url.pathname);
    assert.equal(url.origin, "https://openbot.run");
    assert.equal(url.search, "");
    assert.equal(options.method ?? "GET", "GET");
    assert.equal(options.redirect, "error");
    const response = responses[url.pathname];
    assert.ok(response, `Unexpected request: ${url.href}`);
    return response;
  };
  return { calls, request };
}

test("imports an OpenBot listing and its pinned skills while preserving their metadata and resource files", async (t) => {
  const { store } = await setup(t);
  const markdown = "---\nname: Evidence Brief\ndescription: Evidence\nlicense: MIT\n---\n\nOriginal body\n";
  const files = { "SKILL.md": markdown, "LICENSE.txt": "License", "nested/NOTICE.txt": "Notice" };
  const { request, calls } = openBotRequest({
    [listingPath]: Response.json({ ...listing, avatarHue: 9, routines: [{ name: "Unrequested" }] }),
    [skillPath("skill-brief", "brief-v7")]: new Response(await skillZip(t, files)),
    [skillPath("skill-comparison", "comparison-v7")]: new Response(await skillZip(t, {
      "wrapper/SKILL.md": "---\nname: Competitor Comparison\n---\nCompare",
    })),
  });
  const bot = await importBot(store, openBotLink, request);
  assert.deepEqual(calls, [listingPath, skillPath("skill-brief", "brief-v7"), skillPath("skill-comparison", "comparison-v7")]);
  const manual = await store.create({ name: "Manual" });
  assert.deepEqual(bot, { ...manual, id: bot.id, name: listing.name, role: listing.description });
  const { bot: rpcBot } = assistantRpc.output.parse({ bot });
  assert.equal(rpcBot.name, listing.name);
  assert.equal(rpcBot.role, listing.description);
  const workspace = store.workspace(bot.id);
  assert.deepEqual((await createSkills(workspace).list()).map(({ id }) => id), ["competitor-comparison", "evidence-brief"]);
  for (const [path, content] of Object.entries(files)) {
    assert.equal(await readFile(join(workspace, ".agents/skills/evidence-brief", path), "utf8"), content);
  }
});

test("rejects OpenBot market home and unsafe detail links before downloading", async (t) => {
  const { store } = await setup(t);
  for (const url of [
    "https://openbot.run/marketplace", openBotLink.replace("https:", "http:"),
    openBotLink.replace("openbot.run", "openbot.run:444"), openBotLink.replace("//", "//user@"),
    openBotLink.replace("//", "//@"), openBotLink.replace("/marketplace/", "/Marketplace/"),
    openBotLink + "?id=other", openBotLink + "#other", openBotLink + "%2fother",
    openBotLink.replace("/agents/", "/other/%2e%2e/agents/"),
  ]) {
    await assert.rejects(importBot(store, url, () => assert.fail("Unexpected download")), { message: "BOT_IMPORT_INVALID_OPENBOT_LINK" });
  }
  await assert.rejects(importBot(store, openBotLink.replace("openbot.run", "openbot.run.example"),
    () => assert.fail("Unexpected download")), { message: "BOT_IMPORT_UNSUPPORTED_SOURCE" });
  assert.deepEqual(await store.list(), []);
});

test("OpenBot rejects unsafe references, redirects, damaged skills, and rolls back a failed save", async (t) => {
  const { store, data } = await setup(t);
  const existing = await store.create({ name: "Existing" });
  const before = await readdir(join(data, "bots")).catch(() => []);
  const archive = await skillZip(t, { "SKILL.md": "---\nname: Evidence Brief\n---\nBody" });
  const first = skillPath("skill-brief", "brief-v7");
  const second = skillPath("skill-comparison", "comparison-v7");
  for (const [meta, last, error] of [
    [Response.json({ ...listing, skills: [brief, { ...comparison, versionId: "../unsafe" }] }), undefined, "BOT_IMPORT_INVALID_PACKAGE"],
    [Response.redirect("https://example.org/"), undefined, "BOT_IMPORT_DOWNLOAD_FAILED"],
    [Response.json(listing), Response.redirect("https://openbot.run/redirect"), "BOT_IMPORT_DOWNLOAD_FAILED"],
    [Response.json(listing), new Response("damaged zip"), "BOT_IMPORT_INVALID_PACKAGE"],
    [Response.json(listing), new Response(await skillZip(t, { "LICENSE.txt": "Missing SKILL.md" })), "BOT_IMPORT_INVALID_PACKAGE"],
  ]) {
    const { request, calls } = openBotRequest({
      [listingPath]: meta, ...(last && { [first]: new Response(archive), [second]: last }),
    });
    await assert.rejects(importBot(store, openBotLink, request), { message: error });
    assert.deepEqual(calls, last ? [listingPath, first, second] : [listingPath]);
    assert.deepEqual(await store.list(), [existing]);
    assert.deepEqual(await readdir(join(data, "bots")).catch(() => []), before);
  }
  await mkdir(join(data, "assistants.json.tmp"));
  const { request } = openBotRequest({
    [listingPath]: Response.json({ ...listing, skills: [brief] }), [first]: new Response(archive),
  });
  await assert.rejects(importBot(store, openBotLink, request), { message: "BOT_IMPORT_SAVE_FAILED" });
  assert.deepEqual(await store.list(), [existing]);
  assert.deepEqual(await readdir(join(data, "bots")).catch(() => []), before);
});

test("OpenBot applies the compressed byte budget across listing and all skills", async (t) => {
  const { store } = await setup(t);
  const archive = await skillZip(t, {
    "SKILL.md": "---\nname: Example\n---\n",
    "resource.bin": Buffer.alloc(17 * 1024 * 1024),
  }, "-qr0");
  const { request, calls } = openBotRequest({
    [listingPath]: Response.json(listing),
    [skillPath("skill-brief", "brief-v7")]: new Response(archive),
    [skillPath("skill-comparison", "comparison-v7")]: new Response(archive),
  });
  await assert.rejects(importBot(store, openBotLink, request), { message: "BOT_IMPORT_DOWNLOAD_FAILED" });
  assert.equal(calls.length, 3);
  assert.deepEqual(await store.list(), []);
});

test("OpenBot shares expanded byte and entry budgets across skill ZIPs", async (t) => {
  const { store } = await setup(t);
  const markdown = "---\nname: Example\n---\n";
  const entries = Object.fromEntries(Array.from({ length: 1000 }, (_, index) => [`files/${index}.txt`, ""]));
  const resource = Buffer.alloc(33 * 1024 * 1024);
  const blockSize = 8192;
  for (let offset = 0; offset < resource.length; offset += blockSize * 16) {
    resource.fill(randomBytes(blockSize), offset, offset + blockSize * 16);
  }
  for (const files of [entries, { "resource.bin": resource }]) {
    const archive = await skillZip(t, { "SKILL.md": markdown, ...files });
    const { request, calls } = openBotRequest({
      [listingPath]: Response.json(listing),
      [skillPath("skill-brief", "brief-v7")]: new Response(archive),
      [skillPath("skill-comparison", "comparison-v7")]: new Response(archive),
    });
    await assert.rejects(importBot(store, openBotLink, request), { message: "BOT_IMPORT_INVALID_PACKAGE" });
    assert.equal(calls.length, 3);
    assert.deepEqual(await store.list(), []);
  }
});

test("OpenBot staging exposes real Routines and restricts replacement, cancellation and copy to the originating chat", async (t) => {
  const { store, data } = await setup(t);
  const source = await store.create({ name: "Origin", role: "Original profile." });
  const scope = { botId: source.id, agentId: "origin" };
  const routine = { name: "Daily check", instruction: "Use the source service.", active: false,
    schedule: { kind: "weekdays", time: "09:00" } };
  const incomplete = { name: "Daily check with missing cadence", instruction: "Read notes.", active: true };
  const { request } = openBotRequest({
    [listingPath]: Response.json({ ...listing, skills: [brief], routines: [routine, incomplete, { name: "Example only" }] }),
    [skillPath("skill-brief", "brief-v7")]: new Response(await skillZip(t, {
      "SKILL.md": "---\nname: Evidence Brief\ndescription: Research\nlicense: MIT\n---\nOriginal instructions",
      "LICENSE.txt": "Copyright holder", "references/notes.md": "Background",
    })),
  });
  const imports = createBotImports({ request });
  const { importRef, untrustedTemplate } = await imports.stage(scope, openBotLink);
  t.after(() => imports.release(importRef));
  assert.deepEqual(untrustedTemplate.routines, [{ ...routine, sourceIndex: 0 }, { ...incomplete, sourceIndex: 1 }]);
  assert.deepEqual(untrustedTemplate.skills, [{ id: "evidence-brief", description: "Research", body: "Original instructions" }]);
  const reviews = createReviews(store, data, imports);
  const input = {
    kind: "bot.create", importRef, profile: { name: "New Research Desk", role: "Use Paseo tools." },
    skills: [{ id: "evidence-brief", body: "Read references/notes.md and cite evidence." }],
  };
  await assert.rejects(reviews.propose(source.id, "other", input), /BOT_IMPORT_EXPIRED/);
  const draft = await reviews.propose(source.id, scope.agentId, input);
  await assert.rejects(reviews.propose(source.id, scope.agentId, input), /REVIEW_NOT_FOUND/);
  assert.deepEqual(await store.list(), [source]);
  assert.equal(draft.tasks[0].sourceActive, false);
  assert.equal(draft.tasks[0].cron, "0 9 * * 1-5");
  assert.equal(draft.tasks[1].name, incomplete.name);
  assert.equal(draft.tasks[1].error, "TASK_CADENCE_UNSUPPORTED");
  await assert.rejects(reviews.resolve(source.id, scope.agentId, draft.id, "confirm", [0]), /TASK_CADENCE_UNSUPPORTED/);
  assert.deepEqual(await store.list(), [source]);

  const taskCalls = [];
  const replacement = await reviews.propose(source.id, scope.agentId, {
    ...input, replace: draft.id, tasks: [{ sourceIndex: 0, prompt: "Read your evidence Skill.", timezone: "Asia/Shanghai",
      agent: { provider: "codex", modeId: "default" } }],
    async createTask(bot, change) { taskCalls.push([bot.id, change]); },
  });
  const edited = {
    name: "Evidence Desk", role: "Summarize the supplied sources.", portrait: "bun", color: "#80B9E8",
    delegationNote: "Send source links for a cited brief.", agentConfig: { provider: "codex", model: "fixture-model" },
  };
  const confirmation = { ...scope, botId: source.id, op: "confirm", id: replacement.id, selectedTasks: [0], profile: edited };
  assert.deepEqual(reviewRpc.input.parse(confirmation).profile, edited);
  assert.equal(reviewRpc.input.safeParse({ ...confirmation, profile: { ...edited, name: " " } }).success, false);
  await assert.rejects(reviews.resolve(source.id, scope.agentId, draft.id, "confirm", [0], edited), /REVIEW_NOT_FOUND/);
  const { draft: saved } = await reviews.resolve(source.id, scope.agentId, replacement.id, "confirm", [0], edited);
  assert.deepEqual(saved.after, edited);
  const [, target] = await store.list();
  for (const key of Object.keys(edited)) assert.deepEqual(target[key], edited[key]);
  assert.deepEqual(taskCalls.map(([id, change]) => [id, change.prompt]), [[target.id, "Read your evidence Skill."]]);
  const dir = join(store.workspace(target.id), ".agents", "skills", "evidence-brief");
  assert.equal(await readFile(join(dir, "SKILL.md"), "utf8"),
    "---\nname: Evidence Brief\ndescription: Research\nlicense: MIT\n---\n\nRead references/notes.md and cite evidence.\n");
  assert.equal(await readFile(join(dir, "LICENSE.txt"), "utf8"), "Copyright holder");
  assert.equal(await readFile(join(dir, "references/notes.md"), "utf8"), "Background");
  assert.deepEqual(await store.get(source.id), source);
  assert.throws(() => imports.get(scope, importRef), /BOT_IMPORT_EXPIRED/);
});

test("cancelling an Octop import deletes staging and treats task examples as examples", async (t) => {
  const { store, data, archive } = await setup(t, {
    "manifest.json": JSON.stringify({ id: "demo", task_examples: { zh: ["每周发布内容"] } }),
    "skills/folder/SKILL.md": "---\nname: demo-skill\n---\nSkill body",
  });
  const imports = createBotImports({ request: async () => new Response(archive) });
  const { importRef, untrustedTemplate } = await imports.stage(scope, link);
  t.after(() => imports.release(importRef));
  const [{ path }] = imports.get(scope, importRef).skills;
  assert.deepEqual(untrustedTemplate.routines, []);
  assert.equal((await stat(path)).isDirectory(), true);
  const reviews = createReviews(store, data, imports);
  const draft = await reviews.propose(scope.botId, scope.agentId, {
    kind: "bot.create", importRef, profile: { name: "发文助手", role: "准备草稿。" },
    skills: [{ id: "demo-skill", body: "使用 Paseo 提供的编辑工具。" }],
  });
  assert.equal(reviewRpc.output.parse({ drafts: [draft] }).drafts[0].skills[0].description, "");
  await reviews.resolve(scope.botId, scope.agentId, draft.id, "discard");
  await assert.rejects(stat(path), { code: "ENOENT" });
  assert.deepEqual(await store.list(), []);
});

test("an expired reference removes its files and cannot be approved from an existing card", async (t) => {
  const { store, data, archive } = await setup(t);
  const imports = createBotImports({ request: async () => new Response(archive), ttl: 50 });
  const { importRef } = await imports.stage(scope, link);
  const pkg = imports.get(scope, importRef);
  const stageDir = pkg.skills[0].path;
  const reviews = createReviews(store, data, imports);
  const draft = await reviews.propose(scope.botId, scope.agentId, {
    kind: "bot.create", importRef, profile: { name: "Expired", role: "Role" },
  });
  await new Promise((resolve) => setTimeout(resolve, 70));
  assert.equal(pkg.signal.aborted, true);
  await assert.rejects(reviews.resolve(scope.botId, scope.agentId, draft.id, "confirm"), /BOT_IMPORT_EXPIRED/);
  for (let attempt = 0; attempt < 20; attempt++) {
    if (!await stat(stageDir).catch(() => null)) break;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  await assert.rejects(stat(stageDir), { code: "ENOENT" });
  assert.deepEqual(await store.list(), []);
});

test("archiving a chat aborts its in-flight download while another chat can stage a template", async (t) => {
  const { archive } = await setup(t);
  let started;
  const downloading = new Promise((resolve) => { started = resolve; });
  const imports = createBotImports({ request: async (url, { signal }) => {
    if (url.search) {
      started();
      await new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      });
    }
    return new Response(archive);
  } });
  const waiting = assert.rejects(imports.stage(scope, link + "?download=1"), /BOT_IMPORT_DOWNLOAD_FAILED/);
  await downloading;
  await assert.rejects(imports.stage(scope, link), /BOT_IMPORT_LIMIT/);
  const other = { ...scope, agentId: "another-chat" };
  const { importRef } = await imports.stage(other, link);
  t.after(() => imports.release(importRef));
  await imports.clearAgent(scope.agentId);
  await waiting;
  assert.equal(imports.get(other, importRef).name, "示例助手");
});
