import {expect,it,vi} from "vitest";
const state=vi.hoisted(()=>({result:{} as any}));
vi.mock("../bots/server/schedules",()=>({localDaemon:()=>async(work:Function)=>work({listProviderSubagents:async()=>state.result})}));
// Bots owns its compiler configuration; exercise its runtime entry without folding it into the 0.11 client compiler.
const source="../bots/server/provider-children";
const {providerReader}=await import(source);
it("passes only real provider descriptor fields and keeps IDs and parent edges exact",async()=>{
  state.result={parentAgentId:"root",subagents:[{id:"real-child",parentAgentId:"root",parentSubagentId:"real-parent",title:" Task ",description:" Real task name ",status:"running",provider:"codex",subtitle:"Supplied description",cwd:"/source path"},{id:"foreign",parentAgentId:"other"}]};
  expect(await providerReader("/home")("root")).toEqual([{id:"real-child",parent:"real-parent",title:" Task ",description:" Real task name ",status:"running",provider:"codex",subtitle:"Supplied description",cwd:"/source path"}]);
});
it("rejects a mismatched provider response before displaying child data",async()=>{
  state.result={parentAgentId:"different",subagents:[]};
  await expect(providerReader("/home")("root")).rejects.toThrow("Could not read");
});
