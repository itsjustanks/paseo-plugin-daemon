import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  mkdtemp,
  mkdir,
  readFile,
  realpath,
  rm,
  writeFile,
  symlink,
} from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { designReviews, registerDesignReviews } from "../server/design-review";
import {
  fingerprintImage,
  loadComparisonImage,
} from "../server/visual-compare";
import { chatPageDirectory, saveChatPage, chatPage } from "../server/chat-page";
import { comparePairSchema } from "../shared/visual-compare";
import { reviewSchema } from "../shared/design-review";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4HyUJAAPOAXPqi81wAAAAAElFTkSuQmCC",
  "base64",
);
const agentId = randomUUID(),
  other = randomUUID();
const pair = comparePairSchema.parse({
  title: "Checkout spacing",
  before: "reviews/before.png",
  after: "reviews/after.png",
  review: {
    asIs: "Two lines",
    toBe: "One line",
    evidence: ["Checked at 390 px", "Dark theme still pending"],
  },
});
let home: string, root: string;
const load = (input: unknown) => loadComparisonImage(input, root);
const store = () => designReviews(home, load);
async function input() {
  const before = fingerprintImage(await load({ agentId, path: pair.before })),
    after = fingerprintImage(await load({ agentId, path: pair.after }));
  return { agentId, pair, beforeHash: before.hash, afterHash: after.hash };
}
beforeEach(async () => {
  home = await realpath(await mkdtemp(join(tmpdir(), "design-review-")));
  root = join(home, "capture");
  await mkdir(join(root, agentId, "reviews"), { recursive: true });
  for (const path of [pair.before, pair.after])
    await writeFile(join(root, agentId, path), png);
});
afterEach(() => rm(home, { recursive: true, force: true }));

it("keeps a matched pair after capture removal and generic page replacement, with one round across repeated saves", async () => {
  expect(await store().list({ agentId, offset: 0 })).toEqual({
    items: [],
    hasMore: false,
  });
  const request = await input();
  await saveChatPage(home, agentId, "<p>Report</p>", null);
  const [first, second] = await Promise.all([
    store().save(request),
    store().save(request),
  ]);
  expect(first).toEqual(second);
  await rm(root, { recursive: true });
  const original = await chatPage(home, agentId);
  await saveChatPage(home, agentId, "<p>Updated</p>", original.revision);
  const listing = await store().list({ agentId, offset: 0 });
  expect(listing.items).toHaveLength(1);
  expect(listing.items[0]).toMatchObject({ pair, revision: 0, decision: null });
  expect(JSON.stringify(listing)).not.toContain("base64");
  for (const side of ["before", "after"] as const) {
    expect((await store().image({ agentId, id: first.id, side })).uri).toBe(
      "data:image/png;base64," + png.toString("base64"),
    );
    await expect(
      store().image({ agentId: other, id: first.id, side }),
    ).rejects.toThrow("unavailable");
  }
});
it("retains both decisions and rejects a second reviewer working on a stale revision", async () => {
  const { id } = await store().save(await input());
  const d = {
    agentId,
    id,
    revision: 0,
    decision: {
      verdict: "changes-requested" as const,
      reason: "Test the dark theme",
    },
  };
  const result = await Promise.allSettled([
    store().decide(d),
    store().decide(d),
  ]);
  expect(result.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  const latest = await store().decide({
    ...d,
    revision: 1,
    decision: { verdict: "approved", reason: "Checked both themes" },
  });
  expect(reviewSchema.parse(latest).revision).toBe(2);
  const past = await store().history({ agentId, id });
  expect(past.map((x) => x.reason)).toEqual([
    "Checked both themes",
    "Test the dark theme",
  ]);
  await expect(store().decide({ ...d, agentId: other })).rejects.toThrow();
  expect((await store().list({ agentId: other, offset: 0 })).items).toEqual([]);
});
it("rejects changed or unreadable captures before saving and distinguishes new evidence rounds", async () => {
  const data = await input();
  await expect(
    store().save({ ...data, afterHash: "0".repeat(64) }),
  ).rejects.toThrow("changed");
  const first = await store().save(data);
  const next = await store().save({
    ...data,
    pair: {
      ...pair,
      review: { ...pair.review!, evidence: ["Retested at 320 px"] },
    },
  });
  expect(next.id).not.toBe(first.id);
  await rm(join(root, agentId, pair.after));
  await expect(store().save(data)).rejects.toThrow("unavailable");
  const items = (await store().list({ agentId, offset: 0 })).items;
  expect(items).toHaveLength(2);
  expect(items.every((r) => r.decision === null)).toBe(true);
});
it("refuses a linked database file", async () => {
  const dir = await chatPageDirectory(home, agentId, true);
  const outside = join(home, "outside");
  await writeFile(outside, "sentinel");
  await symlink(outside, join(dir.path, "design-reviews.sqlite"));
  await expect(store().list({ agentId, offset: 0 })).rejects.toThrow(
    "unavailable",
  );
  expect(await readFile(outside, "utf8")).toBe("sentinel");
});
it("checks the owning chat and refuses archived edits before storage access", async () => {
  const handle = vi.fn();
  registerDesignReviews({ handle } as never);
  const fn = (name: string) =>
    handle.mock.calls.find(([c]) => c.name.endsWith(name))![1];
  const ctx = (id: string, archivedAt: number | null) => ({
    paseo: {
      agents: {
        ref: () => ({ refresh: async () => ({ agent: { id, archivedAt } }) }),
      },
    },
  });
  await expect(fn(".save")({ agentId }, ctx(other, null))).rejects.toThrow(
    "unavailable",
  );
  await expect(fn(".decide")({ agentId }, ctx(agentId, 1))).rejects.toThrow(
    "unavailable",
  );
});
