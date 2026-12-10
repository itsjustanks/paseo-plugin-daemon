import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { link, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { compareImageRpc, comparePairSchema, COMPARE_MAX_IMAGE_BYTES } from "../shared/visual-compare";
import { DARWIN_READ_IMAGE, loadComparisonImage, registerVisualCompare } from "../server/visual-compare";

const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=", "base64");
// Synthetic 2x3 red RGB JPEG (ImageMagick), no machine/user image data.
const JPEG = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAADAAIDAREAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAVAQEBAAAAAAAAAAAAAAAAAAAHCf/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/ADoDFU3/2Q==", "base64");
let root: string;
const input = (path = "reviews/a.png", agentId = A) => ({ agentId, path });
const load = (path = "reviews/a.png", agentId = A) => loadComparisonImage(input(path, agentId), root);
beforeEach(async () => {
  // realpath avoids the system /var -> /private/var alias on macOS fixture paths.
  const { realpath } = await import("node:fs/promises");
  root = await realpath(await mkdtemp(join(tmpdir(), "comparison-test-")));
  await Promise.all([A, B].map((id) => mkdir(join(root, id, "reviews"), { recursive: true })));
  await writeFile(join(root, A, "reviews/a.png"), PNG);
  await writeFile(join(root, B, "reviews/a.png"), JPEG);
  await writeFile(join(root, B, "reviews/a.jpg"), JPEG);
});
afterEach(async () => { await rm(root, { recursive: true, force: true }); });

describe("comparison contracts", () => {
  it("defaults the title and requires distinct strict review paths", () => {
    assert.equal(comparePairSchema.parse({ before: "reviews/a.png", after: "reviews/b.JPG" }).title, "Before and after");
    assert.equal(comparePairSchema.safeParse({ before: "reviews/a.png", after: "reviews/a.png" }).success, false);
  });
  for (const path of ["../a.png", "reviews/../a.png", "/reviews/a.png", "reviews//a.png", "reviews/./a.png", "https://site/a.png", "file:///reviews/a.png", "reviews/a.svg", "reviews/a.png?x", "reviews/a.png#x", "reviews/%2e%2e/a.png", "reviews\\a.png", "reviews/\u0000a.png", "reviews/\u0085a.png", "reviews/\u202ea.png"]) it(`rejects ${JSON.stringify(path)}`, () => {
    assert.equal(compareImageRpc.input.safeParse(input(path)).success, false);
    assert.equal(comparePairSchema.safeParse({ before: path, after: "reviews/b.png" }).success, false);
  });
  for (const id of ["..", ".", "a/b", "a_b", "not-a-uuid", "", "../" + A]) it(`rejects chat alias ${JSON.stringify(id)}`, () => {
    assert.equal(compareImageRpc.input.safeParse(input(undefined, id)).success, false);
  });
});

it("loads safe PNG and JPEG, selects the requested chat, and validates the output", async () => {
  assert.deepEqual(await load(), { uri: `data:image/png;base64,${PNG.toString("base64")}` });
  const result = await load("reviews/a.jpg", B);
  assert.equal(result.uri, `data:image/jpeg;base64,${JPEG.toString("base64")}`);
  assert.deepEqual(compareImageRpc.output.parse(result), result);
  await assert.rejects(load("reviews/a.png", B), /Comparison image unavailable or unsupported\./);
});

it("uses generic errors for absent, invalid and oversized files without leaking paths", async () => {
  for (const path of ["reviews/missing.png", "../secret.png"]) await assert.rejects(load(path), { message: "Comparison image unavailable or unsupported." });
  for (const data of [Buffer.from("SECRET credential /home/user"), Buffer.alloc(COMPARE_MAX_IMAGE_BYTES + 1), PNG.subarray(0, 40), JPEG.subarray(0, JPEG.length - 2)]) {
    await writeFile(join(root, A, "reviews/a.png"), data);
    await assert.rejects(load(), { message: "Comparison image unavailable or unsupported." });
  }
});

for (const [width, height] of [[0, 1], [8193, 1], [3000, 3000]]) it(`rejects invalid or excessive dimensions ${width}x${height}`, async () => {
  const png = Buffer.from(PNG); png.writeUInt32BE(width, 16); png.writeUInt32BE(height, 20);
  await writeFile(join(root, A, "reviews/a.png"), png);
  await assert.rejects(load(), /Comparison image unavailable or unsupported\./);
});

it("rejects root, chat, reviews, intermediate and leaf symlinks, plus hardlinks", async () => {
  const alias = root + "-alias";
  await symlink(root, alias);
  try { await assert.rejects(loadComparisonImage(input(), alias), /Comparison image unavailable/); }
  finally { await rm(alias); }
  await symlink(join(root, A), join(root, "33333333-3333-4333-8333-333333333333"));
  await assert.rejects(load(undefined, "33333333-3333-4333-8333-333333333333"), /Comparison image unavailable/);
  await symlink(join(root, B, "reviews"), join(root, A, "reviews/sub"));
  await assert.rejects(load("reviews/sub/a.jpg"), /Comparison image unavailable/);
  await symlink(join(root, B, "reviews/a.jpg"), join(root, A, "reviews/link.jpg"));
  await assert.rejects(load("reviews/link.jpg"), /Comparison image unavailable/);
  await link(join(root, A, "reviews/a.png"), join(root, A, "reviews/hard.png"));
  await assert.rejects(load("reviews/hard.png"), /Comparison image unavailable/);
  await assert.rejects(load("reviews"), /Comparison image unavailable/);
  await rm(join(root, A, "reviews"), { recursive: true });
  await symlink(join(root, B, "reviews"), join(root, A, "reviews"));
  await assert.rejects(load("reviews/a.jpg"), /Comparison image unavailable/);
});

it("reads synthetic data through the openat adapter and rejects its symlink", async () => {
  const run = (path: string) => promisify(execFile)("/usr/bin/python3", ["-c", DARWIN_READ_IMAGE, root, A, path, String(COMPARE_MAX_IMAGE_BYTES)], { encoding: "buffer" });
  assert.deepEqual((await run("reviews/a.png")).stdout, PNG);
  await symlink(join(root, A, "reviews/a.png"), join(root, A, "reviews/link.png"));
  await assert.rejects(run("reviews/link.png"));
});

it("registers only the scoped image RPC", () => {
  const calls: unknown[][] = [];
  const handle = (...args: unknown[]) => { calls.push(args); };
  registerVisualCompare({ handle } as unknown as Parameters<typeof registerVisualCompare>[0]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], compareImageRpc);
  assert.equal(typeof calls[0][1], "function");
});
