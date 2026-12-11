import React from "react";
import { act,create,type ReactTestRenderer } from "react-test-renderer";
import { expect,it,vi } from "vitest";
const output=vi.hoisted(()=>({posted:vi.fn(),sizing:vi.fn(),receive:(_:unknown)=>{}}));
vi.mock("@getpaseo/plugin/client/ui",async()=>{
  const {forwardRef,useImperativeHandle}=await import("react");
  return {HtmlFrame:forwardRef((p:{onMessage:(m:unknown)=>void},ref)=>{
    output.sizing(p);useImperativeHandle(ref,()=>({postMessage:output.posted}));output.receive=p.onMessage;return null;
  })};
});
vi.mock("../client/connectors/ui",()=>({isDarkSurface:()=>false}));
vi.mock("react-native",()=>({Text:"Text",TextInput:"TextInput",Pressable:"Pressable",View:"View",ScrollView:"ScrollView"}));
import { McpAppFrame } from "../client/mcp-app-frame";
Object.assign(globalThis,{IS_REACT_ACT_ENVIRONMENT:true});
it("opens without execution, validates arguments and sends the approved initial result to the app",async()=>{
  const run=vi.fn(async()=>({content:[{type:"text",text:"eight"}]}));
  let tree!:ReactTestRenderer;
  await act(async()=>{tree=create(<McpAppFrame html="<p>Counter</p>" label="Counter" foreground="#101010" background="#fff"
    initialTool="count" callable={["count"]} run={run}/>);});
  const send=(method:string,id?:number,params?:unknown)=>output.receive({jsonrpc:"2.0",method,id,params});
  await act(async()=>{send("ui/initialize",0);send("ui/notifications/initialized");});
  const press=async(label:string)=>act(async()=>tree.root.findByProps({accessibilityLabel:label}).props.onPress());
  await press("Run count…");
  const args=()=>tree.root.findByProps({accessibilityLabel:"Tool arguments as JSON"});
  await act(async()=>args().props.onChangeText("x"));
  await press("Run and show result");expect(run).not.toHaveBeenCalled();
  await act(async()=>args().props.onChangeText('{"value":8}'));
  await press("Run and show result");
  expect(run).toHaveBeenCalledWith(1,"count",{value:8});
  expect(output.posted).toHaveBeenCalledWith(expect.objectContaining({method:"ui/notifications/tool-result",params:{content:[{type:"text",text:"eight"}]}}));
  await act(async()=>send("tools/call",7,{name:"count",arguments:{value:9}}));
  const approve=tree.root.findByProps({accessibilityLabel:"Run tool once"}).props.onPress;
  await act(async()=>{approve();approve();});
  expect(run.mock.calls).toHaveLength(2);
  await act(async()=>tree.unmount());
});

it("sizes a historical app to its content within a bounded chat row", async () => {
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(<McpAppFrame html="<p>Sample</p>" label="Sample"
    foreground="#101010" background="#fff" snapshot={{input:{},result:{content:[]}}}/>); });
  expect(output.sizing).toHaveBeenLastCalledWith(expect.objectContaining({autoHeight:{min:96,max:480},scrollEnabled:true}));
  await act(async () => tree.unmount());
});
