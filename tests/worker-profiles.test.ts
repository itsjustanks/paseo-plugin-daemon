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
