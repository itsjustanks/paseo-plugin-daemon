import { expect, it, vi } from "vitest";
import { registerChatOperations } from "../server/chat-operations";

it("attaches without scanning or allocating, preserves existing tools, and restricts actions to the calling chat", async () => {
  const server = { addHook: vi.fn() };
  const boxes = { choices: async () => ({ sizes: [], images: [], defaultSize: "Small", defaultImage: "Base" }), account: vi.fn(async () => ({ connected: true })), chatWorker: vi.fn(async () => null), startChatWorker: vi.fn(), removeChatWorker: vi.fn() };
  const row = { name: "builder", pid: 123, rssBytes: 500, tree: { rssBytes: 600 }, owner: { label: "Design" }, command: "private", actionToken: "sensitive" };
  const rt = { withContext: (_: unknown, f: () => unknown) => f(), monitor: { snapshot: vi.fn(async () => ({ supported: true, memory: { availableBytes: 700 } })) },
    processes: { report: vi.fn(async () => ({ processes: [row], heavyJobs: { count: 1, limit: 4 } })) } };
  registerChatOperations(server, rt as never, boxes as never);
  const [name, open] = server.addHook.mock.calls[0];
  expect(name).toBe("agent.open.before");
  const request = { purpose: "interactive", agentId: "chat-a", tools: [{ name: "earlier" }], appendSystemPrompt: ["existing"] };
  for (const diff of [{ purpose: "history" }, { untrusted: true }, { background: true }, { tools: undefined }])
    expect(open({ request: { ...request, ...diff } })).toBeUndefined();
  const result = open({ request });
  expect(result.tools[0]).toBe(request.tools[0]);
  expect(result.appendSystemPrompt[0]).toBe("existing");
  expect(rt.monitor.snapshot).not.toHaveBeenCalled();
  expect(boxes.account).not.toHaveBeenCalled();
  const metadata: Record<string, unknown> = {};
  const ctx = { paseo: { agents: { ref: () => ({ refresh: async () => ({ agent: { metadata } }) }) } }, agent: { id: "chat-a" }, signal: new AbortController().signal };
  const [, page, memory, status, start, remove] = result.tools;
  await expect(page.execute({ action: "read" }, { ...ctx, agent: { id: "other" } })).rejects.toThrow("another chat");
  expect(JSON.parse((await memory.execute({}, ctx)).text).largestProcesses[0]).toEqual({ name: "builder", pid: 123, rssBytes: 500, treeRssBytes: 600, owner: "Design", protected: false });
  expect(JSON.parse((await status.execute({}, ctx)).text)).toMatchObject({ connected: true, worker: null, defaultSize: "Small", defaultImage: "Base" });
  await expect(start.execute({ size: "Build" }, { ...ctx, agent: { id: "b" } })).rejects.toThrow("another chat");
  await expect(start.execute({ size: "" }, ctx)).rejects.toThrow();
  expect(boxes.startChatWorker).not.toHaveBeenCalled();
  await start.execute({ size: "Build" }, ctx);
  expect(boxes.startChatWorker).toHaveBeenCalledWith("chat-a", "Build", undefined);
  metadata["daemon-link.threadMachine"] = { kind: "modal", size: "Small", image: "Base" };
  await expect(start.execute({ size: "Build" }, ctx)).rejects.toThrow("selected");
  await start.execute({}, ctx);
  expect(boxes.startChatWorker).toHaveBeenCalledWith("chat-a", "Small", "Base");
  await remove.execute({ sandboxId: "id" }, ctx);
  expect(boxes.removeChatWorker).toHaveBeenCalledWith("chat-a", "id");
});
