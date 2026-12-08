import React from "react";
import {act,create,type ReactTestRenderer} from "react-test-renderer";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {expect,it,vi} from "vitest";
const fixture=vi.hoisted(()=>({start:vi.fn(async(_input:any)=>{}),targets:vi.fn(async()=>({targets:[{target:{kind:"native",id:"fixture-child"},title:"Synthetic child"},{target:{kind:"provider",id:"fixture-provider",parentAgentId:"fixture-root"},title:"Synthetic provider"}]}))}));
vi.mock("react-native",()=>({ScrollView:"ScrollView",Text:"Text",View:"View",TextInput:"TextInput",Pressable:"Pressable"}));
vi.mock("@getpaseo/plugin/client/ui",()=>({AgentChat:undefined}));
vi.mock("@getpaseo/plugin/client",()=>({useRpc:(contract:{name:string})=>contract.name.endsWith(".targets")?fixture.targets:contract.name.endsWith(".create")?fixture.start:async()=>({active:false,state:"closed",url:null,prompts:[]})}));
vi.mock("../client/feedback",()=>({useCopy:()=>vi.fn()}));
vi.mock("../client/kit",()=>({SPACE:{card:8,md:8},TYPE:{body:{}},Button:(props:any)=><button {...props}/>,Meta:({children}:any)=><span>{children}</span>,Row:({children}:any)=><>{children}</>,SectionTitle:({children}:any)=><span>{children}</span>}));
import {GuestPanel} from "../client/guest";
it("defaults to publish-only and includes only explicitly checked descendants in live creation",async()=>{
  const cache=new QueryClient();let ui!:ReactTestRenderer;
  try {
    await act(async()=>{ui=create(<QueryClientProvider client={cache}><GuestPanel {...{agentId:"fixture-root",host:{id:"fixture-host"},theme:{colors:{}}} as any}/></QueryClientProvider>);});
    await act(async()=>{await new Promise(resolve=>setTimeout(resolve,20));});
    expect(fixture.targets).not.toHaveBeenCalled();
    await act(async()=>ui.root.findByProps({accessibilityLabel:"Share live conversation"}).props.onPress());
    await act(async()=>{await new Promise(resolve=>setTimeout(resolve,20));});
    await act(async()=>ui.root.findByProps({accessibilityLabel:"Include Synthetic child"}).props.onPress());
    await act(async()=>ui.root.findByProps({accessibilityLabel:"Guest PIN"}).props.onChangeText("123456"));
    await act(async()=>ui.root.findByProps({label:"Create guest link"}).props.onPress());
    await act(async()=>{await new Promise(resolve=>setTimeout(resolve,20));});
    expect(fixture.start).toHaveBeenCalledWith({agentId:"fixture-root",pin:"123456",live:true,targets:[{kind:"native",id:"fixture-child"}]});
    expect(ui.root.findByProps({accessibilityLabel:"Guest PIN"}).props.value).toBe("");
  }finally{await act(async()=>ui?.unmount());cache.clear();}
});
