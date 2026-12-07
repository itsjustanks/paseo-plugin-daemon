import { expect, it, vi } from "vitest";
import { createMessageQueue } from "../../server/cross-daemon/message-queue.server";
import { createWatchList } from "../../server/cross-daemon/watch-list.server";
import { createMessenger } from "../../server/cross-daemon/messenger.server";
import { makeTempDir } from "./temp-dir.test-support";

it("returns only the selected worker’s assistant response to the original thread after a restart", async () => {
  const dir = makeTempDir("machine-result-");
  const peer = { name: "Mac mini", serverId: "mini", link: "test-peer" };
  createWatchList(dir).add({ agentId: "worker", callerAgentId: "original", peerServerId: peer.serverId,
    updatedAtBeforeSend: "", machineTask: true }, new Date());
  const watches = createWatchList(dir);
  let items = [{ type: "user_message", text: "run the tests" }];
  const inspect = (id: string, status = "idle") => JSON.stringify({ Id: id, Status: status, UpdatedAt: "today" });
  const run = vi.fn(async (_link, args) => args[0] === "inspect" ? inspect("worker") : JSON.stringify({ agentId: "worker", items }));
  let busy = true;
  const runLocal = vi.fn(async (args, _options) => args[0] === "inspect" ? inspect("original", busy ? "running" : "idle") : "{}");
  const worker = createMessenger({ watches, queue: createMessageQueue(dir), readPeers: () => [peer], cli: { run, runLocal } });
  await worker.runRound();
  expect(watches.list()).toHaveLength(1);
  items = [...items, { type: "assistant_message", text: "3 tests passed on the mini" }, { type: "reasoning", text: "private reasoning" }];
  await worker.runRound();
  expect(runLocal.mock.calls.some(([args]) => args[0] === "send")).toBe(false);
  busy = false;
  await worker.runRound();
  const sends = runLocal.mock.calls.filter(([args]) => args[0] === "send");
  expect(sends).toHaveLength(1);
  expect(sends[0][0][1]).toBe("original");
  expect(sends[0][1].promptText).toContain("3 tests passed on the mini");
  expect(sends[0][1].promptText).not.toContain("private reasoning");
  expect(watches.list()).toEqual([]);
});
