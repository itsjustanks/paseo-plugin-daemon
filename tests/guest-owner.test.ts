import { expect, it, vi } from "vitest";
import { guestApprove, guestCreate, guestDismiss, guestPublish, guestStatus, guestStop } from "../shared/guest";
import { registerGuestViews } from "../server/guest";

const captured = vi.hoisted(() => ({ port: 0 }));
vi.mock("../server/tunnels", () => ({ TunnelManager: class {
  async start({port}: {port:number}) { captured.port = port; return { id: "fixture" }; }
  list() { return [{ id: "fixture", state: "connected" }]; }
  open() { return { url: "https://example.invalid/guest" }; }
  async close() {}
} }));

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
