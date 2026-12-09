import { describe, expect, it, vi } from "vitest";
import { planWorkerProfiles, registerWorkerProfiles, routingPolicy } from "../server/worker-profiles";
const model = (id:string) => ({id, thinkingOptions:[{id:"low"},{id:"medium"}]});
const catalog = {
  claude:["claude-fable-5-2","claude-haiku-5-5","claude-sonnet-5[1m]","claude-sonnet-5-9","claude-sonnet-5-11"].map(model),
  codex:["gpt-6.2-astra","gpt-6.1-sol","gpt-6.10-sol","gpt-6-luna"].map(model),
};
describe("native worker profiles", () => {
  it("picks the newest allowed family numerically, once per role", () => {
    const first=planWorkerProfiles([],catalog);
    expect(first.profiles.map(p=>p.model)).toEqual(["claude-haiku-5-5","gpt-6.10-sol","claude-sonnet-5-11"]);
    expect(planWorkerProfiles(first.profiles,catalog)).toMatchObject({added:0,upgraded:0,profiles:first.profiles});
    expect(planWorkerProfiles([],{codex:catalog.codex}).profiles).toHaveLength(2);
    expect(planWorkerProfiles([],{claude:[model("claude-fable-5-2")]}).available).toBe(0);
  });
  it("preserves equivalent manual profiles, names and explicitly edited models", () => {
    const [research,build,review]=planWorkerProfiles([],catalog).profiles;
    const existing=[{...research!, name:"Lookup",id:"local",notes:"Mine"}, {...build!, id:"different", name:" IMPLEMENTATION "},
      {...review!, model:"manual", notes:"Personal"}];
    expect(planWorkerProfiles(existing,catalog).profiles).toEqual(existing);
  });
  it("upgrades only its own model and preserves edits and older unavailable versions", () => {
    const first=planWorkerProfiles([],catalog).profiles;
    first[2]!.notes="Custom notes";
    const next=planWorkerProfiles(first,{...catalog,claude:[model("claude-sonnet-5-12"),model("claude-haiku-5-5")]});
    expect(next.upgraded).toBe(1);
    expect(next.profiles[2]).toMatchObject({model:"claude-sonnet-5-12",notes:"Custom notes"});
    expect(planWorkerProfiles(next.profiles,catalog).upgraded).toBe(0);
  });
  it("coalesces simultaneous requests, keeps existing host policy and avoids a second write", async () => {
    let run: Function = () => {};
    registerWorkerProfiles({handle: (_:unknown,h:Function)=>{run=h;}} as never);
    let config={appendSystemPrompt:"Existing",agentProfiles:[]};
    const patch=vi.fn(async fields=>{config={...config,...fields};});
    const ctx={paseo:{config:{get:async()=>({config}),patch},providers:{waitForReady:async()=>({entries:[
      ...Object.entries(catalog).map(([provider,models])=>({provider,models,enabled:true,status:"ready"}))]})}}};
    await Promise.all([run({},ctx),run({},ctx)]);
    expect(config.appendSystemPrompt).toBe("Existing\n\n"+routingPolicy);
    await run({},ctx);
    expect(patch).toHaveBeenCalledTimes(1);
  });
});

describe("specialist routing", () => {
  const high = (id: string) => ({ id, thinkingOptions: ["low", "medium", "high"].map(id => ({ id })) });
  const host = {
    claude: ["claude-haiku-5-5", "claude-sonnet-5-5", "claude-fable-5-2", "claude-fable-5-1[1m]"].map(high),
    codex: ["gpt-6-sol", "gpt-6.2-sol", "gpt-6-astra", "gpt-6.2-astra"].map(high),
  };
  const oldProfiles = () => planWorkerProfiles([],host).profiles.map(p => {
    const old = { ...p };
    delete old.superpowersSeedEffort;
    return old;
  });

  it("migrates real 0.30 defaults and refreshes all four profiles without extra writes", () => {
    const old = oldProfiles();
    const next = planWorkerProfiles(old, host, true);
    expect(next).toMatchObject({added:1, upgraded:3, available:4});
    expect(next.profiles.slice(0,3).map(p=>p.id)).toEqual(old.map(p=>p.id));
    expect(next.profiles.map(p=>[p.provider,p.model,p.thinkingOptionId])).toEqual([
      ["claude","claude-haiku-5-5","high"],["codex","gpt-6.2-sol","high"],
      ["codex","gpt-6.2-astra","high"],["claude","claude-fable-5-2","high"],
    ]);
    expect(next.profiles[2]?.options).toEqual({service_tier:"default"});
    expect(next.profiles[2]?.featureValues).toEqual({service_tier:"default"});
    expect(planWorkerProfiles(next.profiles,host,true)).toEqual({...next,added:0,upgraded:0});
  });

  it("refreshes a 0.31 specialist host once and keeps surrounding instructions intact", async () => {
    const profiles = planWorkerProfiles([], host, true).profiles;
    const research = profiles[0]!;
    research.thinkingOptionId = research.superpowersSeedEffort = "medium";
    const legacy = "[Superpowers specialist routing]\nUse one coordinator. Choose Orchestration & design for complex planning or design; when already in Fable, do that work here. Use Research at medium effort for discovery and Implementation at high effort for everyday code. Use Review at high effort for independent review, difficult implementations or research synthesis. Pick one suitable worker, copy its settings explicitly and keep its context scoped. Routine work does not need a second coordinator.";
    const original = routingPolicy + "\n\n" + legacy + "\n\nMy guidelines";
    let config = {appendSystemPrompt: original, agentProfiles: profiles};
    const patch = vi.fn(async fields => { config = {...config,...fields}; });
    let run: Function = () => {};
    registerWorkerProfiles({handle: (_:unknown,h:Function) => {run=h;}} as never);
    const ctx = {paseo: {config: {get: async () => ({config}), patch}, providers: {waitForReady: async () => ({
      entries: Object.entries(host).map(([provider,models]) => ({provider,models,enabled:true,status:"ready"})),
    })}}};
    expect(await run({}, ctx)).toEqual({added:0,upgraded:1,available:4});
    expect(config.agentProfiles[0]).toMatchObject({id:research.id,model:research.model,thinkingOptionId:"high"});
    expect(config.agentProfiles.slice(1)).toEqual(profiles.slice(1));
    expect(config.appendSystemPrompt).toBe(original.replace(
      "Use Research at medium effort for discovery and Implementation at high effort for everyday code.",
      "Use Research for discovery and Implementation for everyday code, at the effort saved in each profile.",
    ));
    await run({}, ctx);
    expect(patch).toHaveBeenCalledTimes(1);
  });

  it("preserves an owner-set research effort", () => {
    const profiles = planWorkerProfiles([],host,true).profiles;
    profiles[0] = {...profiles[0]!,superpowersSeedEffort:"medium",thinkingOptionId:"low"};
    expect(planWorkerProfiles(profiles,host,true)).toMatchObject({added:0,upgraded:0,profiles});
  });

  it("respects custom settings during migration and avoids an equivalent manual Astra preset", () => {
    const old = oldProfiles();
    for (const extra of [{thinkingOptionId:"high"}, {model:"custom"}, {modeId:"personal"},
      {options:{custom:true}}, {systemPrompt:"Personal"}]) {
      const review = {...old[2]!,...extra};
      expect(planWorkerProfiles([...old.slice(0,2),review],host,true).profiles[2]).toEqual(review);
    }
    const review = {...old[2]!, name:"Peer",notes:"My own notes"};
    expect(planWorkerProfiles([...old.slice(0,2),review],host,true).profiles[2]).toMatchObject({
      name:"Peer",notes:"My own notes",model:"gpt-6.2-astra"});
    const manual={id:"custom",name:"My Astra",model:"gpt-6.2-astra",provider:"codex",thinkingOptionId:"high"};
    const merged=planWorkerProfiles([...old,manual],host,true);
    expect(merged.profiles.filter(p=>p.model===manual.model)).toEqual([manual]);
  });

  it("uses only available families and supported effort, with no duplicate fallback role", () => {
    const partial={codex:[model("gpt-6.2-sol"),model("gpt-6-luna")]};
    const result=planWorkerProfiles([],partial,true);
    expect(result.profiles.map(p=>[p.model,p.thinkingOptionId])).toEqual([
      ["gpt-6-luna","medium"],["gpt-6.2-sol","medium"],
    ]);
    const fallback = planWorkerProfiles([],{claude:host.claude},true);
    expect(fallback.profiles.map(p=>p.model)).toEqual(["claude-haiku-5-5","claude-sonnet-5-5","claude-fable-5-2"]);
  });

  it("remembers opt-in after a restart and serializes overlapping requests with different intents", async () => {
    let run: Function = () => {};
    const server = {handle: (_:unknown,h:Function)=>{run=h;}} as never;
    registerWorkerProfiles(server);
    let config = {appendSystemPrompt:"My host guidance",agentProfiles:oldProfiles()};
    const patch = vi.fn(async fields=>{config={...config,...fields};});
    const ctx={paseo:{config:{get:async()=>({config}),patch},providers:{waitForReady:async()=>({entries:
      Object.entries(host).map(([provider,models])=>({provider,models,enabled:true,status:"ready"}))})}}};
    await Promise.all([run({},ctx),run({enableSpecialists:true},ctx)]);
    expect(config.appendSystemPrompt).toContain("My host guidance");
    expect(config.appendSystemPrompt.match(/\[Superpowers specialist routing\]/g)).toHaveLength(1);
    registerWorkerProfiles(server);
    expect(await run({},ctx)).toEqual({added:0,upgraded:0,available:4});
    expect(patch).toHaveBeenCalledTimes(2);
  });
});
