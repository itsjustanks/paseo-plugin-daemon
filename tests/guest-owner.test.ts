import { setTimeout as armGuestTimer } from "node:timers";
import { afterEach, expect, it, vi } from "vitest";
import { guestApprove, guestCreate, guestDismiss, guestPublish, guestStatus, guestStop } from "../shared/guest";
import { registerGuestViews } from "../server/guest";

const captured = vi.hoisted(() => ({ port: 0, start: vi.fn(), close: vi.fn(), viewerCount: undefined as number | undefined }));
vi.mock("node:timers", async original => {
  const timers = await original<typeof import("node:timers")>();
  return { ...timers, setTimeout: vi.fn(timers.setTimeout) };
});
vi.mock("../server/tunnels", () => ({ GuestTunnel: class {
  constructor(listener: { port: number; viewerCount?(): number }) {
    captured.port = listener.port;
    if (captured.viewerCount !== undefined) listener.viewerCount = () => captured.viewerCount!;
  }
  async start(expiresAt?: number) { captured.start(expiresAt); return { id: "fixture" }; }
  list() { return [{ id: "fixture", state: "connected" }]; }
  open() { return { url: "https://example.invalid/guest" }; }
  async close() { captured.close(); }
} }));
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  captured.viewerCount = undefined;
});

it("starts only on request, limits the owner view to its chat and revokes on archive", async () => {
  const handlers = new Map<string, Function>(), hooks = new Map<string, Function>();
  const close = registerGuestViews({
    handle(contract: { name: string }, handler: Function) { handlers.set(contract.name, handler); },
    on(name: string, callback: Function) { hooks.set(name, callback); return () => hooks.delete(name); },
  } as never);
  const ctx = { paseo: { agents: { ref: () => ({ refresh: async () => ({ agent: { workspaceId: "ws", archivedAt: null } }) }) } } };
  const call = (contract: {name:string}, input: Record<string,string>) => handlers.get(contract.name)!(input, ctx);
  try {
    expect(call(guestStatus, {agentId:"one"}).active).toBe(false);
    await call(guestCreate, {agentId:"one", pin:"111222"});
    expect(call(guestStatus, {agentId:"one"}).active).toBe(true);
    expect(call(guestStatus, {agentId:"two"}).url).toBeNull();
    expect(() => call(guestPublish, {agentId:"two", text:"Private"})).toThrow();
    await call(guestPublish, {agentId:"one", text:"Reviewed reply"});
    expect(JSON.stringify(call(guestStatus, {agentId:"one"}))).not.toMatch(/111222|Reviewed reply/);
    await call(guestDismiss, {agentId:"one", id:"unknown"});
    await expect(call(guestCreate, {agentId:"one", pin:"333444"})).rejects.toThrow();
    await hooks.get("agent.archived")!({agent:{id:"one"}});
    expect(call(guestStatus, {agentId:"one"}).active).toBe(false);
    await call(guestStop, {agentId:"one"});
  } finally { await close(); }
});

it("sends only after owner approval to the original chat and handles ambiguous delivery", async () => {
  const handlers = new Map<string, Function>();
  const refresh = vi.fn(async () => ({ agent:{workspaceId:"fixture",archivedAt:null} }));
  const send = vi.fn(async (_text:string, _opts:unknown) => {});
  const close = registerGuestViews({ handle(r:{name:string}, fn:Function) { handlers.set(r.name,fn); } } as never);
  const call = (rpc:{name:string}, agentId="signed-in-chat", args={}) => handlers.get(rpc.name)!({agentId,...args},{paseo:{agents:{ref:()=>({refresh,send})}}});
  try {
    await call(guestCreate,undefined,{pin:"112233"});
    const host="localhost:"+captured.port, base="http://"+host;
    async function suggest(text:string) {
      const post = (path:string, fields:Record<string,string>, cookie="") => fetch(base+path,{
        method:"POST",headers:{host,origin:base,cookie,"content-type":"application/x-www-form-urlencoded"},
        redirect:"manual",body:new URLSearchParams(fields).toString(),
      });
      const cookie=(await post("/login",{pin:"112233"})).headers.get("set-cookie")!.split(";")[0];
      const view=await (await fetch(base,{headers:{host,cookie}})).text();
      const csrf=/name="csrf" value="([^"]+)"/.exec(view)![1];
      expect((await post("/prompt",{text,csrf},cookie)).status).toBe(200);
      return call(guestStatus).prompts.at(-1).id;
    }
    const id=await suggest("Exact reviewed text");
    expect(send).not.toHaveBeenCalled();
    await expect(call(guestApprove,"another-chat",{id})).rejects.toThrow();
    refresh.mockRejectedValueOnce(new Error("offline"));
    await expect(call(guestApprove,undefined,{id})).rejects.toThrow(/No message/);
    const delivery=call(guestApprove,undefined,{id});
    await expect(call(guestApprove,undefined,{id})).rejects.toThrow();
    await delivery;
    await call(guestApprove,undefined,{id});
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("Exact reviewed text",{messageId:id,activeTurnBehavior:"steer"});
    const ambiguous=await suggest("Another suggestion");
    send.mockRejectedValueOnce(new Error("lost acknowledgement"));
    await expect(call(guestApprove,undefined,{id:ambiguous})).rejects.toThrow(/acknowledge/);
    await expect(call(guestApprove,undefined,{id:ambiguous})).rejects.toThrow();
    expect(call(guestStatus).prompts.at(-1).state).toBe("unknown");
    await call(guestDismiss,undefined,{id:ambiguous});
    await expect(call(guestApprove,undefined,{id:ambiguous})).rejects.toThrow();
    await call(guestStop);
    await expect(call(guestApprove,undefined,{id})).rejects.toThrow();
    expect(send).toHaveBeenCalledTimes(2);
  } finally { await close(); }
});

it("shares only explicit live selections and revokes the parent link when a selected child closes",async()=>{
  const handlers=new Map<string,Function>(),hooks=new Map<string,Function>();
  const reader=vi.fn(async(_root:string,selected:unknown)=>({targets:[],chats:selected ? [{title:"Synthetic selected chat",status:"running",messages:[{role:"assistant",text:"Fixture reply"}]}] : []}));
  const close=registerGuestViews({handle:(r:{name:string},fn:Function)=>handlers.set(r.name,fn),on:(name:string,fn:Function)=>{hooks.set(name,fn);return()=>{};}} as never,reader);
  const refresh=vi.fn(async()=>({agent:{workspaceId:"fixture",archivedAt:null}}));
  const context={paseo:{agents:{ref:()=>({address:{serverId:"fixture-host"},refresh})}}};
  try {
    await handlers.get(guestCreate.name)!({agentId:"root",pin:"112233",live:true,targets:[{kind:"native",id:"selected-child"}]},context);
    expect(reader).toHaveBeenCalledWith("root",[{kind:"native",id:"selected-child"}],"fixture-host");
    const base="http://localhost:"+captured.port;
    expect((await fetch(base+"/updates")).status).toBe(403);expect(reader).toHaveBeenCalledTimes(1);
    const login=await fetch(base+"/login",{method:"POST",headers:{origin:base,"content-type":"application/x-www-form-urlencoded"},body:"pin=112233",redirect:"manual"});
    const cookie=login.headers.get("set-cookie")!.split(";")[0];
    await fetch(base+"/updates",{headers:{cookie}});await new Promise(resolve=>setTimeout(resolve,5));
    const data=await (await fetch(base+"/updates",{headers:{cookie}})).text();expect(data).toContain("Fixture reply");
    expect(handlers.get(guestStatus.name)!({agentId:"root"}).live).toBe(true);
    await hooks.get("agent.archived")!({agent:{id:"selected-child"}});
    expect(handlers.get(guestStatus.name)!({agentId:"root"}).active).toBe(false);
  }finally{await close();}
});

function lifetimeFixture(refresh = vi.fn(async () => ({ agent: { workspaceId: "fixture", archivedAt: null } }))) {
  const handlers = new Map<string, Function>();
  const shutdown = registerGuestViews({ handle: (rpc: { name: string }, fn: Function) => handlers.set(rpc.name, fn) } as never);
  const call = (rpc: { name: string }, input = {}) => handlers.get(rpc.name)!({ agentId: "lifetime-fixture", ...input }, {
    paseo: { agents: { ref: () => ({ refresh }) } },
  });
  return { call, shutdown, refresh };
}

it("accepts only the four guest lifetimes and defaults to four hours", () => {
  const input = { agentId: "lifetime-fixture", pin: "112233" };
  expect(guestCreate.input.parse(input).lifetime).toBe("4h");
  for (const lifetime of ["1h", "4h", "24h", "until-revoked"])
    expect(guestCreate.input.parse({ ...input, lifetime }).lifetime).toBe(lifetime);
  for (const invalid of ["forever", "72h", 24, Infinity, null])
    expect(guestCreate.input.safeParse({ ...input, lifetime: invalid }).success).toBe(false);
});

it.each([[undefined, 4], ["1h", 1], ["4h", 4], ["24h", 24]] as const)(
  "uses one shared finite deadline for the listener, tunnel and owner status (%s)", async (lifetime, hours) => {
    const now = 1_900_000_000_000;
    vi.useFakeTimers({ now, toFake: ["Date"] });
    const { call, shutdown } = lifetimeFixture();
    const duration = hours * 3600_000;
    try {
      await call(guestCreate, { pin: "112233", lifetime });
      expect(captured.start).toHaveBeenCalledExactlyOnceWith(now + duration);
      expect(guestStatus.output.parse(call(guestStatus))).toMatchObject({ active: true, expires: now + duration, viewerCount: 0 });
      const timer = vi.mocked(armGuestTimer).mock.calls.find(([, delay]) => delay === duration);
      expect(timer).toBeDefined();
      vi.setSystemTime(now + duration);
      expect((await fetch("http://localhost:" + captured.port)).status).toBe(410);
      expect(call(guestStatus)).toMatchObject({ active: false, url: null });
      timer![0]();
      await vi.waitFor(() => expect(captured.close).toHaveBeenCalledOnce());
    } finally { await shutdown(); }
  },
);

it("keeps untimed guest views live without a timer and reports only opted-in viewer count", async () => {
  const now = 1_900_000_000_000;
  vi.useFakeTimers({ now, toFake: ["Date"] });
  captured.viewerCount = 3;
  const { call, shutdown } = lifetimeFixture();
  try {
    await call(guestCreate, { pin: "112233", lifetime: "until-revoked" });
    expect(captured.start).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(armGuestTimer).not.toHaveBeenCalled();
    vi.setSystemTime(now + 7 * 24 * 3600_000);
    const state = call(guestStatus);
    expect(guestStatus.output.parse(state)).toMatchObject({ active: true, viewerCount: 3 });
    expect(Object.hasOwn(state, "expires")).toBe(false);
    expect(JSON.stringify(state)).not.toContain("Infinity");
    expect((await fetch("http://localhost:" + captured.port)).status).toBe(200);
    await call(guestStop);
    expect(captured.close).toHaveBeenCalledOnce();
    expect(Object.hasOwn(call(guestStatus), "viewerCount")).toBe(false);
    await expect(fetch("http://localhost:" + captured.port)).rejects.toThrow();
  } finally { await shutdown(); }
});

it("shuts down an untimed link even while it is waiting on the final chat recheck", async () => {
  const { call, shutdown, refresh } = lifetimeFixture();
  let resume: (() => void) | undefined;
  refresh.mockImplementationOnce(async () => ({ agent: { workspaceId: "fixture", archivedAt: null } }));
  refresh.mockImplementationOnce(() => new Promise(resolve => {
    resume = () => resolve({ agent: { workspaceId: "fixture", archivedAt: null } });
  }));
  const starting = call(guestCreate, { pin: "112233", lifetime: "until-revoked" });
  const rejected = expect(starting).rejects.toThrow("closed while sharing");
  try {
    await vi.waitFor(() => expect(resume).toBeDefined());
    await shutdown();
    expect(captured.close).toHaveBeenCalledOnce();
    expect(call(guestStatus)).toMatchObject({ active: false, url: null });
    await expect(fetch("http://localhost:" + captured.port)).rejects.toThrow();
  } finally {
    resume?.();
    await rejected;
    await shutdown();
  }
});

it("delivers a PIN-authenticated guest message once to the primary agent and streams its reply", async () => {
  const { setRunningPaseoVersion } = await import("../server/connectors/paseo-version");
  const handlers = new Map<string, Function>();
  const messages = [{ role: "user", text: "Existing context" }];
  const agent = { id: "primary", workspaceId: "ws", archivedAt: null as string | null };
  const send = vi.fn(async (text: string) => {
    messages.push({ role: "user", text }, { role: "assistant", text: "The projected agent reply." });
  });
  const ref = vi.fn(() => ({ refresh: async () => ({ agent }), send }));
  const close = registerGuestViews({ handle: (r: { name: string }, fn: Function) => handlers.set(r.name, fn) } as never,
    async () => ({ targets: [], chats: [{ title: "Shared chat", status: "idle", messages }] }));
  const call = (rpc: { name: string }, input: object = {}) =>
    handlers.get(rpc.name)!({ agentId: agent.id, ...input }, { paseo: { agents: { ref } } });
  const create = { pin: "112233", live: true, direct: true };
  try {
    setRunningPaseoVersion("0.17.9");
    await expect(call(guestCreate, create)).rejects.toThrow(/Update the Paseo host/);
    setRunningPaseoVersion("0.20.2");
    await expect(call(guestCreate, { ...create, live: false })).rejects.toThrow(/live conversation/);
    await call(guestCreate, create);
    expect(call(guestStatus)).toMatchObject({ active: true, direct: true, live: true, prompts: [] });
    const base = "http://localhost:" + captured.port;
    const post = (path: string, fields: Record<string, string>, cookie = "") => fetch(base + path, {
      method: "POST", redirect: "manual", headers: { origin: base, cookie, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields).toString(),
    });
    const cookie = (await post("/login", { pin: create.pin })).headers.get("set-cookie")!.split(";")[0]!;
    const html = await (await fetch(base, { headers: { cookie } })).text();
    expect(html).toContain(">Reply to the shared agent</label>");
    expect(html).not.toContain(">Send for review</button>");
    const field = (name: string) => new RegExp('name="' + name + '" value="([^"]+)"').exec(html)![1]!;
    const fields = { csrf: field("csrf"), messageId: field("messageId"), text: "Continue the existing chat." };
    expect((await post("/prompt", fields)).status).toBe(403);
    expect((await post("/prompt", { ...fields, csrf: "wrong" }, cookie)).status).toBe(403);
    const response = await post("/prompt", { ...fields, agentId: "unrelated" }, cookie);
    expect(response.status).toBe(200);
    expect((await post("/prompt", fields, cookie)).status).toBe(200);
    expect((await post("/prompt", { ...fields, text: "different" }, cookie)).status).toBe(409);
    expect(send).toHaveBeenCalledExactlyOnceWith(fields.text, { messageId: fields.messageId, activeTurnBehavior: "queue" });
    expect(ref.mock.calls.flat()).not.toContain("unrelated");
    expect(call(guestStatus).prompts).toEqual([]);
    await expect.poll(async () => {
      const response = await fetch(base + "/updates", { headers: { cookie } });
      const snapshot = await response.json() as { chats: { messages: typeof messages }[] };
      return snapshot.chats[0]?.messages;
    }).toMatchObject(messages);
    agent.archivedAt = "today";
    vi.useFakeTimers({ now: Date.now() + 4000, toFake: ["Date"] });
    expect((await post("/prompt", { ...fields, messageId: response.headers.get("X-Guest-Next-Message")! }, cookie)).status).toBe(410);
    expect(send).toHaveBeenCalledTimes(1);
  } finally { setRunningPaseoVersion(undefined); await close(); }
});
