import React from "react";
import {act,create,type ReactTestRenderer} from "react-test-renderer";
import {expect,it,vi} from "vitest";
const fixture=vi.hoisted(()=>({paseo:{} as any,copy:vi.fn(async()=>true)}));
vi.mock("react-native",()=>({Platform:{OS:"ios"},ScrollView:"ScrollView",View:"View",Text:"Text",Pressable:"Pressable"}));
vi.mock("@getpaseo/plugin/client",()=>({usePaseo:()=>fixture.paseo,getPaseoClient:()=>fixture.paseo}));
vi.mock("../client/chat-context-menu",()=>({ChatContextMenu:()=>null}));
vi.mock("@getpaseo/plugin/client/react-native",()=>({Icon:()=>null}));
vi.mock("../client/feedback",()=>({copyToClipboard:fixture.copy}));
import {registerSessionActions,SessionFields,useNativeSession} from "../client/provider-subagents";
import {sessionIdentity} from "../shared/provider-subagents";
it("offers pill, slash and Command Center copies; subscribes and cleans owned registrations",async()=>{
  const agent={id:"agent",workspaceId:"work",provider:"codex",model:"actual-model",runtimeInfo:{sessionId:"provider-thread"}};
  const unsubscribe=vi.fn(),observe=vi.fn((_observer:any)=>{});
  fixture.paseo={agents:{ref:vi.fn(()=>({current:()=>agent,refresh:async()=>({agent}),subscribe:()=>unsubscribe})),list:vi.fn(async()=>({subscription:{subscribe:observe}}))}};
  const remove=vi.fn(),command=vi.fn((_options:any)=>remove),slash=vi.fn((_options:any)=>remove),pill=vi.fn((_options:any)=>({remove}));
  const cleanup=registerSessionActions({paseo:fixture.paseo,addCommandCenterItem:command,addSlashCommand:slash,addComposerPill:pill} as any);
  await Promise.resolve();const observer=observe.mock.calls[0][0];observer.snapshot({entries:[{agent}]});
  expect(pill).toHaveBeenCalledWith(expect.objectContaining({agentId:"agent",workspaceId:"work"}));
  await command.mock.calls[0][0].onSelect({agent,paseo:fixture.paseo});
  expect(fixture.copy).toHaveBeenLastCalledWith(expect.stringContaining("Provider session ID: provider-thread"));
  await slash.mock.calls[0][0].onSubmit({agent,paseo:fixture.paseo});
  const Content=pill.mock.calls[0][0].button.behavior.Content;
  let ui!:ReactTestRenderer;
  await act(async()=>{ui=create(<Content context="agent" agentId="agent" theme={{colors:{}}}/>);});
  const buttons=ui.root.findAllByType("Pressable" as never);
  expect(buttons.some(button=>button.props.accessibilityLabel==="Copy Provider resume command")).toBe(true);
  expect(buttons.some(button=>button.props.accessibilityLabel==="Copy all session details")).toBe(true);
  await act(async()=>ui.unmount());expect(unsubscribe).toHaveBeenCalled();
  cleanup();expect(remove).toHaveBeenCalledTimes(3);
  expect(fixture.paseo.agents.list.mock.calls[0][0].signal.aborted).toBe(true);
});
it("keeps unavailable IDs explicit and refreshes native row info only for matching workspace/ref",async()=>{
  let value:any,update:Function=()=>{};
  const agent={id:"agent",workspaceId:"work",provider:"claude",model:"real",persistence:{sessionId:"uuid"}};
  const unsubscribe=vi.fn();fixture.paseo={agents:{ref:()=>({current:()=>agent,refresh:async()=>({agent}),subscribe:(callback:Function)=>{update=callback;return unsubscribe;}})}};
  function Row(){value=useNativeSession({key:"key",ref:{id:"agent",hostId:"source"},workspace:{id:"work"}} as any,false);return null;}
  let ui!:ReactTestRenderer;await act(async()=>{ui=create(<Row/>);});
  expect(value.info.sessionId).toBe("uuid");
  await act(async()=>update({kind:"upsert",agent:{...agent,workspaceId:"wrong",model:"wrong"}}));
  expect(value.info.model).toBe("real");
  await act(async()=>ui.unmount());expect(unsubscribe).toHaveBeenCalled();
  await act(async()=>{ui=create(<SessionFields info={sessionIdentity({id:"id",provider:"unknown"})} colors={{} as any} copy={vi.fn()}/>);});
  expect(ui.root.findAllByType("Text" as never).some(node=>node.children.includes("Not supplied"))).toBe(true);
  expect(ui.root.findAllByProps({accessibilityLabel:"Copy Provider resume command"})).toHaveLength(0);
  await act(async()=>ui.unmount());
});

it.each([["running",false],["installed",false],["available",true],["disabled",true]])("gates /ids on one host inventory read: %s",async(state,expected)=>{
  const remove=vi.fn(),slash=vi.fn((_value:any)=>remove),rpc=vi.fn(async()=>[{id:"session-ids",state}]);
  const cleanup=registerSessionActions({addSlashCommand:slash,rpc} as any);
  await Promise.resolve();
  expect(slash.mock.calls.map(([value])=>value.name)).toEqual(expected ? ["session-ids","ids"] : ["session-ids"]);
  expect(rpc).toHaveBeenCalledTimes(1);cleanup();
});
it("does not register an alias after teardown or an inventory failure",async()=>{
  let resolve!:Function;const slash=vi.fn(()=>vi.fn()),rpc=vi.fn(()=>new Promise<any>(done=>{resolve=done;}));
  const cleanup=registerSessionActions({addSlashCommand:slash,rpc} as any);cleanup();resolve([{id:"session-ids",state:"disabled"}]);await Promise.resolve();
  expect(slash).toHaveBeenCalledTimes(1);
  const failed=registerSessionActions({addSlashCommand:slash,rpc:async()=>{throw Error("offline");}} as any);await Promise.resolve();await Promise.resolve();expect(slash).toHaveBeenCalledTimes(2);failed();
});
