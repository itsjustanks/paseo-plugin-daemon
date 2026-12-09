import { createPaseoApi } from "@getpaseo/client";
import { AgentStreamMessageSchema } from "@getpaseo/protocol/messages";
import { expect, it, vi } from "vitest";
import { createGate } from "../server/gate";
import { guestProjection, registerGuestViews } from "../server/guest";
import { guestTransportScript } from "../server/guest-transport-script";
import { guestCreate, guestStop } from "../shared/guest";
import { callGate } from "./gate-request";

const fixture = vi.hoisted(() => ({ port: 0, read: vi.fn(), agent: vi.fn() }));
vi.mock("../bots/server/schedules", () => ({
  localDaemon: () => async (work: (client: object) => unknown) => work({
    fetchAgent: fixture.agent, fetchAgentTimeline: fixture.read,
  }),
}));
vi.mock("../server/tunnels", () => ({
  GuestTunnel: class {
    constructor(listener: { port: number }) { fixture.port = listener.port; }
    async start() { return { id: "synthetic" }; }
    async close() {}
  },
}));
const providerSource = "../bots/server/provider-children";
const { guestReader } = await import(providerSource);

it("delivers safe growing replies through the public timeline adapter, PIN and gate", async () => {
  const workspaceId = "fixture-workspace";
  const root = { id: "root", workspaceId, title: "Fixture", status: "running", activeTurn: { turnId: "turn" } };
  const watcher = new Map<string, (message: unknown) => void>();
  const released = vi.fn();
  let text = "La révision a commencé. Le";
  fixture.agent.mockResolvedValue({ agent: root });
  fixture.read.mockImplementation(async () => ({ agentId: root.id, agent: root, projection: "projected", entries: [
    { turnId: "turn", item: { type: "assistant_message", text } },
    { turnId: "turn", item: { type: "reasoning", text: "Synthetic hidden reasoning" } },
    { turnId: "turn", item: { type: "tool_call", output: "Synthetic hidden output" } },
  ] }));
  const paseo = createPaseoApi({
    fetchAgent: async () => ({ agent: root }),
    subscribeAgentTimeline: (id: string, callback: (message: unknown) => void) => {
      watcher.set(id, callback);
      const stop = Object.assign(() => { void stop.release(); }, {
        ready: Promise.resolve(),
        release: async () => { released(id); watcher.delete(id); },
      });
      return stop;
    },
  } as never);
  const handlers = new Map<string, Function>();
  const shutdown = registerGuestViews({ handle: (contract: { name: string }, fn: Function) => handlers.set(contract.name, fn) } as never,
    guestReader("synthetic-home"));
  const emit = (fragment: string, agentId = "root") => watcher.get("root")?.(AgentStreamMessageSchema.parse({
    type: "agent_stream",
    payload: {
      agentId, seq: 2, epoch: "synthetic-epoch", timestamp: new Date().toISOString(),
      event: { type: "timeline", provider: "codex", turnId: "turn", item: { type: "assistant_message", text: fragment } },
    },
  }));
  try {
    await handlers.get(guestCreate.name)!(guestCreate.input.parse({ agentId: "root", pin: "123456", live: true }), { paseo });
    expect(watcher.size).toBe(0);
    fixture.read.mockClear();
    const gate = await createGate({ port: fixture.port, id: "fixture", expiresAt: Date.now() + 60_000, verify: async () => true });
    try {
      gate.setOrigin("https://fixture.example");
      const link = new URL(gate.openUrl());
      const visit = (path: string, cookies: string[], method = "GET", body?: string) =>
        callGate(gate, path, { host: link.host, origin: link.origin, cookie: cookies.join("; "), "content-type": "application/x-www-form-urlencoded" }, method, body);
      const bootstrap = await visit(link.pathname + "/session", [], "POST", link.hash.slice(1));
      const gateCookie = bootstrap.headers["set-cookie"]![0]!.split(";")[0]!;
      expect((await visit("/updates?wait=1", [gateCookie])).status).toBe(403);
      expect(fixture.read).not.toHaveBeenCalled();
      const signIn = async () => {
        const signedIn = await visit("/login", [gateCookie], "POST", "pin=123456");
        expect(signedIn.status).toBe(303);
        return [gateCookie, signedIn.headers["set-cookie"]![0]!.split(";")[0]!];
      };
      const [first, second] = [await signIn(), await signIn()];
      const initial = async () => JSON.parse((await visit("/updates", first)).body);
      await expect.poll(async () => (await initial()).chats[0]?.messages[0]?.text).toBe("La révision a commencé.");
      const seed = await initial();
      expect(watcher.size).toBe(1);
      expect(fixture.read).toHaveBeenCalledTimes(1);
      const waiting = "/updates?wait=1&since=" + seed.cursor;
      let returned = false;
      const pending = [visit(waiting, first).then(response => { returned = true; return response; }), visit(waiting, second)];
      await new Promise(resolve => setTimeout(resolve, 40));
      expect(returned).toBe(false);
      expect((await visit(waiting, first)).status).toBe(429);
      emit("Unrelated event", "foreign");
      expect(fixture.read).toHaveBeenCalledTimes(1);

      const started = performance.now();
      const fragment = ["g", "hp", "_SyntheticFragment"].join("");
      text = "La révision a commencé. 修改已经开始。 3. `" + fragment;
      for (let event = 0; event < 50; event++) emit(fragment);
      const copies = await Promise.all(pending);
      const latency = Math.round(performance.now() - started);
      expect(latency).toBeLessThan(1800);
      for (const update of copies) {
        expect(update.status).toBe(200);
        expect(update.body).not.toMatch(/SyntheticFragment|hidden reasoning|hidden output/);
        expect(JSON.parse(update.body).chats[0].messages).toMatchObject([{
          role: "assistant", text: "La révision a commencé. 修改已经开始。", draft: true,
        }]);
      }
      expect(fixture.read).toHaveBeenCalledTimes(2);
      console.log(`Synthetic event-to-guest update: ${latency} ms, one projected read for two waiting guests and 50 events.`);

      const current = JSON.parse(copies[0].body);
      const next = visit("/updates?wait=1&since=" + current.cursor, first);
      root.workspaceId = "other";
      emit("A newly unauthorized fragment");
      expect(JSON.parse((await next).body)).toMatchObject({ state: "unavailable", chats: [] });
      const parked = visit("/updates?wait=1&since=" + (await initial()).cursor, first);
      await new Promise(resolve => setTimeout(resolve, 30));
      await handlers.get(guestStop.name)!({ agentId: "root" });
      const closed = await parked.then(response => response.status, () => 410);
      expect(closed).toBe(410);
      expect(released).toHaveBeenCalledExactlyOnceWith("root");
    } finally { await gate.close(); }
  } finally {
    await shutdown();
    await paseo.dispose();
  }
});

it("withholds unfinished, sensitive or structured draft sentences and keeps proven Unicode prose", () => {
  const row = (text: string) => ({ title: "Fixture", status: "running", messages: [{ role: "assistant", text, draft: true }] });
  const preview = (text: string) => guestProjection([row(text)])[0].messages.at(0)?.text;
  expect(preview("Nous avons terminé. `open")).toBe("Nous avons terminé.");
  expect(preview("L’analyse est prête. 3")).toBe("L’analyse est prête.");
  expect(preview("確認しました。続")).toBe("確認しました。");
  expect(preview("El enlace sigue pendiente")).toBeUndefined();
  expect(preview("Authorization: Bearer synthetic. Continue. ")).toBeUndefined();
  expect(preview("Passphrase draft begins. ")).toBeUndefined();
  expect(preview("abc-123. Container is ready. ")).toBeUndefined();
  expect(preview("We can proceed. " + ["sk", "-frag"].join(""))).toBe("We can proceed.");
});

type ReadResult = { kind: string; data?: object; delay?: number; stale?: boolean };
type Transport = { read(immediate?: boolean): Promise<ReadResult>; interrupt(): void };

it("uses cursors and heartbeats, backs off, and reloads content after a stale disconnect", async () => {
  const now = vi.spyOn(Date, "now").mockReturnValue(1000);
  const cursor = "a".repeat(64);
  const fake = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ cursor }), { status: 200 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockRejectedValueOnce(new Error("synthetic disconnect"))
    .mockRejectedValueOnce(new Error("synthetic disconnect"))
    .mockResolvedValueOnce(new Response(null, { status: 410 }));
  const transport = new Function(guestTransportScript + "\nreturn createGuestUpdates;")()(fake) as Transport;
  try {
    expect(await transport.read()).toMatchObject({ kind: "update", delay: 75 });
    expect(await transport.read()).toMatchObject({ kind: "unchanged", delay: 75 });
    expect(fake.mock.calls[1]?.[0]).toBe("/updates?wait=1&since=" + cursor);
    expect(await transport.read()).toMatchObject({ kind: "retry", delay: 750, stale: false });
    now.mockReturnValue(22_000);
    expect(await transport.read()).toMatchObject({ kind: "retry", delay: 1500, stale: true });
    expect(await transport.read()).toMatchObject({ kind: "ended", status: 410 });
    expect(fake.mock.calls[4]?.[0]).toBe("/updates");
  } finally { now.mockRestore(); }
});
