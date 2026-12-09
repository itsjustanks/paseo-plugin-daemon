import {afterEach,expect,it,vi} from "vitest";
import {guestPage} from "../server/guest-page";
import {guestProjection,registerGuestViews} from "../server/guest";
import {guestCreate,guestTargets} from "../shared/guest";
let page:Awaited<ReturnType<typeof guestPage>>|undefined;
afterEach(async()=>{await page?.close();page=undefined;});
it("requires PIN authentication before any live read and coalesces repeated requests",async()=>{
  let resolve!:Function;const source=vi.fn(()=>new Promise<any>(done=>{resolve=done;}));
  page=await guestPage("123456",Date.now()+60000,source);
  const base="http://localhost:"+page.port;
  expect((await fetch(base+"/updates")).status).toBe(403);expect(source).not.toHaveBeenCalled();
  const response=await fetch(base+"/login",{method:"POST",redirect:"manual",headers:{origin:base,"content-type":"application/x-www-form-urlencoded"},body:"pin=123456"});
  const cookie=response.headers.get("set-cookie")!.split(";")[0];
  const read=()=>fetch(base+"/updates",{headers:{cookie}});
  expect(((await (await read()).json()) as {state:string}).state).toBe("loading");
  await read();await read();expect(source).toHaveBeenCalledTimes(1);
  resolve([{title:"Synthetic child",status:"running",messages:[{role:"assistant",text:"Fixture reply <script>"}]}]);await Promise.resolve();
  const snapshot=await (await read()).json() as {chats:{messages:{text:string}[]}[]};expect(snapshot.chats[0].messages[0].text).toBe("Fixture reply <script>");
  const html=await (await fetch(base,{headers:{cookie}})).text();expect(html).toMatch(/text\.textContent\s*=\s*message\.text/);expect(html).not.toContain("innerHTML");
  expect((await fetch(base,{headers:{cookie}})).headers.get("content-security-policy")).toContain("script-src 'sha256-");
  await page.close();page=undefined;
});
it("projects only bounded redacted messages and bounded public status",()=>{
  const chats=guestProjection(Array.from({length:9},()=>({title:"Fixture",status:"private-status",messages:[{role:"reasoning",text:"private reasoning"},{role:"assistant",text:"token=" + ["sk", "test-abcdefghijklmnopqrstuvwxyz0123456789"].join("-")},...Array.from({length:70},()=>({role:"user",text:"x".repeat(5000)}))]})));
  expect(chats).toHaveLength(5);expect(chats[0].status).toBe("idle");
  expect(chats.flatMap(c=>c.messages).reduce((n,m)=>n+m.text.length,0)).toBeLessThanOrEqual(32000);
  const redacted=guestProjection([{title:"Title",status:"running",messages:[{role:"reasoning",text:"hidden"},{role:"assistant",text:"Authorization: Bearer abcdefghijklmnopqrstuv"}]}]);
  expect(JSON.stringify(redacted)).not.toContain("abcdefghijklmnopqrstuv");expect(JSON.stringify(redacted)).not.toContain("hidden");
});
it("keeps legacy create contracts publish-only and rejects excessive selection",()=>{
  expect(guestCreate.input.parse({agentId:"a",pin:"123456"})).toMatchObject({live:false,targets:[]});
  expect(()=>guestCreate.input.parse({agentId:"a",pin:"123456",targets:Array.from({length:5},(_,i)=>({kind:"native",id:String(i)}))})).toThrow();
});
it("routes owner discovery through the selected active chat only",async()=>{
  const handlers=new Map<string,Function>(),reader=vi.fn(async()=>({targets:[],chats:[]}));
  const close=registerGuestViews({handle:(c:{name:string},h:Function)=>handlers.set(c.name,h)} as never,reader);
  try {
    const context={paseo:{agents:{ref:()=>({address:{serverId:"selected-host"},refresh:async()=>({agent:{workspaceId:"w",archivedAt:null}})})}}};
    await handlers.get(guestTargets.name)!({agentId:"root"},context);
    expect(reader).toHaveBeenCalledWith("root",null,"selected-host");
    await expect(handlers.get(guestTargets.name)!({agentId:"root"},{paseo:{agents:{ref:()=>({refresh:async()=>({agent:null})})}}})).rejects.toThrow();
  }finally{await close();}
});
it("filters discovery by caller permission and refuses denied live selections before exposing a listener",async()=>{
  const handlers=new Map<string,Function>();
  const reader=vi.fn(async()=>({targets:[{target:{kind:"native" as const,id:"allowed"},title:"Allowed"},{target:{kind:"native" as const,id:"denied"},title:"Private"}],chats:[]}));
  const close=registerGuestViews({handle:(c:{name:string},h:Function)=>handlers.set(c.name,h)} as never,reader);
  const context={paseo:{agents:{ref:(id:string)=>({address:{serverId:"host"},refresh:async()=>{if(id==="denied")throw Error("permission denied");return {agent:{workspaceId:"w",archivedAt:null}};}})}}};
  try {
    const result=await handlers.get(guestTargets.name)!({agentId:"root"},context);
    expect(result.targets.map((row:any)=>row.title)).toEqual(["Allowed"]);
    reader.mockClear();
    await expect(handlers.get(guestCreate.name)!({agentId:"root",pin:"123456",live:true,targets:[{kind:"native",id:"denied"}]},context)).rejects.toThrow();
    expect(reader).not.toHaveBeenCalled();
  }finally{await close();}
});
it("reserves live snapshot space for each selected chat and favors recent messages",()=>{
  const root={title:"Root",status:"running",messages:Array.from({length:60},(_,i)=>({role:"assistant",text:`Message ${i}: `+"readable text ".repeat(300)}))};
  const child={title:"Child",status:"completed",messages:[{role:"assistant",text:"Selected child reply"}]};
  const result=guestProjection([root,child]);
  expect(result[0].messages.at(-1)?.text).toContain("Message 59:");
  expect(result[0].messages[0].text).not.toContain("Message 0:");
  expect(result[1].messages[0].text).toBe("Selected child reply");
});

it("checks same-workspace membership before reading a selected sibling", async () => {
  const handlers = new Map<string, Function>();
  const reader = vi.fn(async () => ({ targets: [], chats: [] }));
  const close = registerGuestViews({ handle: (rpc: { name: string }, fn: Function) => handlers.set(rpc.name, fn) } as never, reader);
  const context = { paseo: { agents: { ref: (id: string) => ({
    refresh: async () => ({ agent: { id, workspaceId: id === "root" ? "one" : "two" } }),
  }) } } };
  try {
    const input = guestCreate.input.parse({ agentId: "root", pin: "123456", live: true, targets: [{ kind: "workspace-chat", id: "sibling" }] });
    await expect(handlers.get(guestCreate.name)!(input, context)).rejects.toThrow(/workspace/);
    expect(reader).not.toHaveBeenCalled();
  } finally { await close(); }
});
