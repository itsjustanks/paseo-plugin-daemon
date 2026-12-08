import {expect,it} from "vitest";
import {providerChildPresentation,providerChildren} from "../shared/provider-subagents";
const child={id:"transport-id",title:"Explore",description:null,subtitle:null};
it("matches stock description/title precedence and provider-supplied subtitles",()=>{
  expect(providerChildPresentation({...child,description:" Review document headings ",subtitle:"Explore · Opus 5.5 · Medium · 2k tokens"}))
    .toEqual({label:"Review document headings",subtitle:"Explore · Opus 5.5 · Medium · 2k tokens"});
  expect(providerChildPresentation({...child,description:"Check navigation shortcuts"}))
    .toEqual({label:"Check navigation shortcuts",subtitle:"Explore"});
  expect(providerChildPresentation(child)).toEqual({label:"Explore",subtitle:null});
});
it("handles legacy fields, stock placeholders and missing names without an ID fallback",()=>{
  const legacy=providerChildren.output.parse({children:[{id:child.id,parent:null,title:" Worker ",status:"completed"}]}).children[0];
  expect(providerChildPresentation(legacy)).toEqual({label:"Worker",subtitle:null});
  expect(providerChildPresentation({...child,title:" new AGENT ",description:"  ",subtitle:"New agent"})).toEqual({label:"Subagent",subtitle:null});
  expect(providerChildPresentation({...child,title:child.id})).toEqual({label:"Subagent",subtitle:null});
  expect(providerChildPresentation({...child,title:"",description:child.id,subtitle:child.id})).toEqual({label:"Subagent",subtitle:null});
});
it("preserves user-authored names instead of removing ID-shaped text heuristically",()=>{
  for(const name of ["Audit 01234567-abcd-4321-abcd-012345678901", "Subagent transport-id", "Review agent_123 results", "01234567-abcd-4321-abcd-012345678901"])
    expect(providerChildPresentation({...child,title:name}).label).toBe(name);
});
