import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

test("reopening a chat retries only its undelivered, latest review row", async (t) => {
  const { createReviewTimeline } = await import("../server/review-timeline.ts");
  const root = await mkdtemp(join(tmpdir(), "bot-review-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const timeline = createReviewTimeline(Promise.resolve(root));
  const sent = [];
  const origin = { id: "origin", timeline: { async append(item) {
    if (item.id === "draft" && sent.length === 0) throw new Error("offline");
    sent.push(item);
  }, async refetch() { return { entries: sent.filter((item) => typeof item === "object").map((item) => ({ item })) }; } } };
  const other = { id: "other", timeline: { async append() { assert.fail("wrong conversation"); } } };
  await timeline.publish(origin, { id: "draft", name: "Revision", state: "pending" });
  await timeline.publish(origin, { id: "draft", name: "Revision", state: "confirmed" });
  await timeline.restore(other);
  assert.deepEqual(sent, []);
  sent.push("ready");
  const restarted = createReviewTimeline(Promise.resolve(root));
  await restarted.restore(origin);
  await restarted.restore(origin);
  assert.deepEqual(sent.slice(1).map(({ id, data }) => ({ id, state: data.state })), [
    { id: "draft", state: "confirmed" },
  ]);
});

test("resolved reviews stay together at the visible queue anchor across reopening", async (t) => {
  const { createReviewTimeline } = await import("../server/review-timeline.ts");
  const root = await mkdtemp(join(tmpdir(), "bot-review-anchor-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const timeline = createReviewTimeline(Promise.resolve(root));
  const items = new Map();
  const chat = { id: "origin", timeline: {
    async append(item) { items.set(item.id, item); },
    async refetch() { return { entries: [...items.values()].map((item) => ({ item })) }; },
  } };
  await timeline.publish(chat, { id: "short", name: "Short draft", state: "pending" });
  await timeline.publish(chat, { id: "long", name: "Long draft", state: "pending" });
  await timeline.publish(chat, { id: "revealed", name: "Original", state: "replaced" });
  await timeline.resolve(chat, "revealed", { id: "short", name: "Short draft", state: "confirmed", created: true });
  await timeline.resolve(chat, "revealed", { id: "long", name: "Long draft", state: "discarded" });
  items.delete("revealed");
  await createReviewTimeline(Promise.resolve(root)).restore(chat);
  assert.deepEqual(items.get("revealed").data.receipts, [
    { id: "revealed", name: "Original", state: "replaced" },
    { id: "short", name: "Short draft", state: "confirmed", created: true },
    { id: "long", name: "Long draft", state: "discarded" },
  ]);
  assert.equal(items.get("short").data.anchorId, "revealed");
  assert.equal(items.get("long").data.anchorId, "revealed");
});
