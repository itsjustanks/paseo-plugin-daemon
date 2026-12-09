import {expect,it,vi} from "vitest";
const fixture=vi.hoisted(()=>({client:{} as any}));
vi.mock("../bots/server/schedules",()=>({localDaemon:()=>async(work:Function)=>work(fixture.client)}));
const source="../bots/server/provider-children";
const {guestReader}=await import(source);
function client(){
  const agents:Record<string,any>={root:{id:"root",workspaceId:"project",title:"Root",labels:{}},child:{id:"child",title:"Child",labels:{"paseo.parent-agent-id":"root"}},sibling:{id:"sibling",workspaceId:"project",title:"Second chat",labels:{}},foreign:{id:"foreign",workspaceId:"other-project",title:"Foreign",labels:{}},cross:{id:"cross",labels:{"paseo.parent-agent-id":"root","paseo.parent-server-id":"other"}}};
  fixture.client={fetchAgent:vi.fn(async(id:string)=>({agent:agents[id]})),fetchAgents:vi.fn(async()=>({entries:Object.values(agents).map(agent=>({agent}))})),
    fetchAgentTimeline:vi.fn(async(agentId:string)=>({agentId,entries:[{item:{type:"user_message",text:"Fixture prompt"}},{item:{type:"reasoning",text:"HIDDEN"}},{item:{type:"tool_call",output:"AUTH DATA"}},{item:{type:"assistant_message",text:"Fixture reply"}}]})),
    listProviderSubagents:vi.fn(async(parent:string)=>({parentAgentId:parent,error:null,subagents:[{id:"p1",parentAgentId:parent,parentSubagentId:null,title:"Explore",description:"Check fixture",status:"completed"},{id:"p2",parentAgentId:parent,parentSubagentId:"p1",title:"Nested",status:"running"}]})),
    fetchProviderSubagentTimeline:vi.fn(async(parentAgentId:string,subagentId:string)=>({parentAgentId,subagentId,error:null,rows:[{item:{type:"assistant_message",text:"Provider fixture"}},{item:{type:"tool_call",output:"SECRET"}}]}))};return agents;
}
it("includes explicitly selected native and nested provider children without tools or unrelated data",async()=>{
  client();const result=await guestReader("fixture")("root",[{kind:"native",id:"child"},{kind:"provider",id:"p2",parentAgentId:"root"}],"host");
  expect(result.chats.map((c:any)=>c.title)).toEqual(["Root","Child","Nested"]);expect(JSON.stringify(result)).not.toMatch(/SECRET|HIDDEN|AUTH DATA/);
  expect(fixture.client.fetchAgentTimeline).toHaveBeenCalledWith("child",{direction:"tail",limit:60});
});
it.each(["foreign","cross","missing"])("refuses unrelated, cross-host or missing native chat %s",async(id)=>{
  client();await expect(guestReader("fixture")("root",[{kind:"native",id}],"host")).rejects.toThrow();
  expect(fixture.client.fetchAgentTimeline).not.toHaveBeenCalledWith(id,expect.anything());
});
it("validates provider parent, child identity and response identity",async()=>{
  client();await expect(guestReader("fixture")("root",[{kind:"provider",id:"p1",parentAgentId:"foreign"}],"host")).rejects.toThrow();
  expect(fixture.client.fetchProviderSubagentTimeline).not.toHaveBeenCalled();
  await expect(guestReader("fixture")("root",[{kind:"provider",id:"missing",parentAgentId:"root"}],"host")).rejects.toThrow();
  fixture.client.fetchProviderSubagentTimeline.mockImplementation(async()=>({parentAgentId:"foreign",subagentId:"p1",rows:[]}));
  await expect(guestReader("fixture")("root",[{kind:"provider",id:"p1",parentAgentId:"root"}],"host")).rejects.toThrow();
});
it("discovers only real descendants and provider subchats in an owner-bounded catalog",async()=>{
  client();const result=await guestReader("fixture")("root",null,"host");
  expect(result.targets.some((t:any)=>t.target.id==="child")).toBe(true);
  expect(result.targets.some((t:any)=>["cross","foreign"].includes(t.target.id))).toBe(false);
  expect(result.targets.length).toBeLessThanOrEqual(40);
});
it("rejects native snapshot and timeline response identity mismatches",async()=>{
  client();fixture.client.fetchAgent.mockImplementation(async()=>({agent:{id:"different",labels:{}}}));
  await expect(guestReader("fixture")("root",[],"host")).rejects.toThrow();
  client();fixture.client.fetchAgentTimeline.mockImplementation(async()=>({agentId:"different",entries:[]}));
  await expect(guestReader("fixture")("root",[],"host")).rejects.toThrow();
});

it("includes explicitly selected sibling chats only in the root workspace", async () => {
  client();
  const read = guestReader("fixture");
  const result = await read("root", [{kind:"workspace-chat",id:"sibling"}], "host");
  expect(result.chats.map((c: {title:string}) => c.title)).toEqual(["Root", "Second chat"]);
  await expect(read("root", [{kind:"workspace-chat",id:"foreign"}], "host")).rejects.toThrow(/workspace/);
  expect(fixture.client.fetchAgentTimeline).not.toHaveBeenCalledWith("foreign",expect.anything());
});

it("retains user history for an explicit canonical response without exposing assistant chunks", async () => {
  client();
  fixture.client.fetchAgentTimeline.mockImplementation(async (agentId: string) => ({ agentId, projection: "canonical", entries: [
    { item: { type: "user_message", text: "Synthetic prompt" } },
    { item: { type: "assistant_message", text: "Synthetic incomplete fragment" } },
  ] }));
  const { chats } = await guestReader("fixture")("root", [], "host");
  expect(chats[0]?.messages).toEqual([{ role: "user", text: "Synthetic prompt" }]);
});
