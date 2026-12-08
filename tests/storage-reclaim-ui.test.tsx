import React from "react";
import {act,create,type ReactTestRenderer} from "react-test-renderer";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {expect,it,vi} from "vitest";
const calls=vi.hoisted(()=>({report:vi.fn(),status:vi.fn(),clear:vi.fn(),scan:0}));
vi.mock("@getpaseo/plugin/client",()=>({useRpc:(contract:{name:string})=>contract.name.endsWith("clear-status")?calls.status:contract.name.endsWith("clear")?calls.clear:calls.report}));
vi.mock("react-native",()=>({View:"View",Text:"Text",Pressable:"Pressable"}));
vi.mock("../client/ui",()=>({Button:(props:any)=><button aria-label={props.label} disabled={props.disabled} onClick={props.disabled?undefined:props.onPress}/>,useTokens:()=>({theme:{colors:{}},compact:true,text:{},color:{}})}));
vi.mock("../client/resource-table",()=>({ResourceTable:({children}:any)=><>{children(true)}</>,ResourceHeader:()=>null,ResourceCells:({cells}:any)=><>{Object.values(cells)}</>,ResourceToolbar:()=>null}));
vi.mock("../client/clear",()=>({DeleteDialog:(props:any)=><div data-dialog={true} data-tokens={props.tokens} data-start={props.onStarted} data-close={props.onClose}/>}));
import {StorageReclaim} from "../client/storage-reclaim";
it("loads on demand, selects only eligible tokens and opens dry run before any clear call",async()=>{
 const eligible={name:"node_modules",where:"node_modules",path:"/fixture/node_modules",safe:true,partial:false,blocked:null,bytes:100,sharedBytes:20,token:"signed",cost:"Reinstall"};
 const report={scan:{state:"done",finishedAt:1},workspaces:[{id:"one",names:["Workspace"],busy:null,items:[eligible,{...eligible,path:"/fixture/build",where:"build",token:null,askOnly:true}]}],caches:[]};
 calls.report.mockResolvedValue(report);calls.status.mockResolvedValue({state:"done",finishedAt:2,freedBytes:0,results:[],message:"Skipped"});
 const client=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}});const inspect=vi.fn();let ui!:ReactTestRenderer;
 const tick=()=>act(async()=>new Promise(resolve=>setTimeout(resolve,10)));
 const button=(label:string)=>ui.root.findByProps({"aria-label":label});
 try {
  await act(async()=>{ui=create(<QueryClientProvider client={client}><StorageReclaim hostId="fixture" onInspect={inspect}/></QueryClientProvider>);});expect(calls.report).not.toHaveBeenCalled();
  await act(async()=>button("Review host reclaim candidates").props.onClick());await tick();
  expect(calls.report).toHaveBeenCalledWith({});expect(calls.report).not.toHaveBeenCalledWith({scan:true});
  const eligibleControl=()=>ui.root.findByProps({accessibilityLabel:"Select reclaim node_modules"});
  expect(ui.root.findByProps({accessibilityLabel:"Select reclaim build"}).props.disabled).toBe(true);
  await act(async()=>eligibleControl().props.onPress());
  await act(async()=>button("Review selected (dry run): 1 · 80 bytes").props.onClick());
  const dialog=()=>ui.root.findByProps({"data-dialog":true});expect(dialog().props["data-tokens"]).toEqual(["signed"]);expect(calls.clear).not.toHaveBeenCalled();
  await act(async()=>dialog().props["data-close"]());
  await act(async()=>button("Inspect node_modules").props.onClick());expect(inspect).toHaveBeenCalledWith("/fixture/node_modules");
  await act(async()=>{client.setQueryData(["daemon-link","fixture","disk"],{...report,workspaces:[{...report.workspaces[0],busy:"In use"}]});});await tick();
  expect(eligibleControl().props.disabled).toBe(true);expect(button("Review selected (dry run): 0 · 0 bytes").props.disabled).toBe(true);
  expect(calls.clear).not.toHaveBeenCalled();
 }finally{await act(async()=>ui.unmount());client.clear();}
});
