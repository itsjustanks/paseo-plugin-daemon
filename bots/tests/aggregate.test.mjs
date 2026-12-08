import { strict as assert } from "node:assert";
import { test } from "node:test";

test("mergeHostBots tags every bot with its host and orders the current host first", async () => {
  const { mergeHostBots } = await import("../server/aggregate.ts");
  const bot = (name) => ({ id: name, name });
  const merged = mergeHostBots([
    { hostId: "remote-b", hostLabel: "Server", bots: [bot("ServerBot")] },
    { hostId: "self", hostLabel: "MacBook", bots: [bot("LocalBot")] },
    { hostId: "remote-a", hostLabel: "Home", bots: [bot("HomeBot")] },
  ], "self");
  assert.deepEqual(merged.map((b) => b.name), ["LocalBot", "HomeBot", "ServerBot"]);
  assert.deepEqual(merged.map((b) => [b.hostId, b.hostLabel]), [
    ["self", "MacBook"], ["remote-a", "Home"], ["remote-b", "Server"],
  ]);
});

test("mergeHostBots sorts remaining hosts by label when the current host is absent", async () => {
  const { mergeHostBots } = await import("../server/aggregate.ts");
  const bot = (name) => ({ id: name, name });
  const merged = mergeHostBots([
    { hostId: "z", hostLabel: "Zed", bots: [bot("zBot")] },
    { hostId: "a", hostLabel: "Alpha", bots: [bot("aBot")] },
  ], "self");
  assert.deepEqual(merged.map((b) => b.name), ["aBot", "zBot"]);
});

test("mergeHostBots drops nothing from an empty host entry", async () => {
  const { mergeHostBots } = await import("../server/aggregate.ts");
  const merged = mergeHostBots([
    { hostId: "self", hostLabel: "MacBook", bots: [{ id: "s1", name: "LocalBot" }] },
    { hostId: "offline", hostLabel: "Home", bots: [] },
  ], "self");
  assert.deepEqual(merged.map((b) => b.name), ["LocalBot"]);
});

test("mergeHostBots preserves the offline flag on cached bots", async () => {
  const { mergeHostBots } = await import("../server/aggregate.ts");
  const merged = mergeHostBots([
    { hostId: "self", hostLabel: "MacBook", bots: [{ id: "s1", name: "LocalBot" }] },
    { hostId: "offline", hostLabel: "Home", bots: [{ id: "r1", name: "HomeBot", offline: true }] },
  ], "self");
  assert.deepEqual(merged.map((b) => [b.name, b.offline]), [["LocalBot", undefined], ["HomeBot", true]]);
});
