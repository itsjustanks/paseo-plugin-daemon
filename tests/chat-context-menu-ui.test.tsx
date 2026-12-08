import React, { useState } from "react";
import {act, create, type ReactTestRenderer} from "react-test-renderer";
import {afterEach, expect, it, vi} from "vitest";
const fixture=vi.hoisted(()=>({platform:"web",action:vi.fn(),save:vi.fn(),navigate:vi.fn(),focus:vi.fn()}));
vi.mock("react-native",()=>({
  Platform:{get OS(){return fixture.platform;}},useWindowDimensions:()=>({width:390,height:844}),
  Modal: "Modal", ScrollView:"ScrollView", View:"View", Text:"Text", Pressable:"Pressable", TextInput:"TextInput",Image:"Image",
  PanResponder:{create:()=>({panHandlers:{}})},
}));
vi.mock("@getpaseo/plugin/client/react-native",()=>({Icon:()=>null}));
vi.mock("../client/feedback",()=>({Sheet:({children}:any)=><>{children}</>}));
vi.mock("../client/chat-sidebar-actions",()=>({applyChatAction:fixture.action,horizontalSwipe:()=>false}));
import {ChatRow} from "../client/chat-row";
import {ChatContextMenu,menuKeyIndex,menuPlacement} from "../client/chat-context-menu";
import type {ChatRowData} from "../client/chat-sidebar-model";
const workspace={kind:"workspace",id:"checkout",hostId:"peer",key:'["peer","checkout"]'} as const;
const chat={kind:"agent",id:"chat",hostId:"peer",key:'["peer","chat"]'} as const;
const row:ChatRowData={kind:"chat",key:chat.key,primary:true,depth:1,count:2,open:false,item:{key:chat.key,ref:chat,workspace,title:"Review mobile",workspaceName:"Library",project:{id:"project:p",name:"Design",host:"peer"},parent:null,pinned:false,unread:false,status:"Idle"}};
const view={theme:{colors:{}},active:{agent:chat,workspace:null},navigation:{openAgent:fixture.navigate,openWorkspace:fixture.navigate}} as any;
let ui:ReactTestRenderer;
const press=(label:string)=>ui.root.findByProps({accessibilityLabel:label}).props.onPress();
const key=(value:string)=>({key:value,preventDefault:vi.fn(),stopPropagation:vi.fn()});
const refs=()=>({focus:fixture.focus,measureInWindow:(fn:Function)=>fn(300,100,44,44)});
function Fixture(){const [editing,edit]=useState(false);return <ChatRow row={row} view={view} toggle={fixture.save} editing={editing} edit={edit} avatars={{}} saveAvatar={fixture.save}/>;}
afterEach(async()=>{if(ui) await act(async()=>ui.unmount());fixture.platform="web";vi.clearAllMocks();vi.useRealTimers();});
it("anchors right-click at the pointer, dismisses outside/Escape, and returns focus to the invoking row",async()=>{
  vi.useFakeTimers();await act(async()=>{ui=create(<Fixture/>,{createNodeMock:refs});});
  const container=ui.root.findAllByType("View" as never).find(n=>n.props.onContextMenu)!;
  const event={...key(""),clientX:382,clientY:820};
  await act(async()=>container.props.onContextMenu(event));
  expect(event.preventDefault).toHaveBeenCalled();
  expect(ui.root.findByType(ChatContextMenu).props.anchor).toEqual({x:382,y:820});
  expect(ui.root.findAllByType("Modal" as never)).toHaveLength(1);
  const menu=()=>ui.root.findByProps({accessibilityRole:"menu"});
  expect(menu().props.style.left).toBe(114); // 390 - 264 - 12
  await act(async()=>menu().props.onKeyDown(key("Escape")));
  expect(ui.root.findAllByType("Modal" as never)).toHaveLength(0);
  await act(async()=>{vi.runAllTimers();});expect(fixture.focus).toHaveBeenCalled();
  await act(async()=>press("Actions for Review mobile"));
  expect(ui.root.findByType(ChatContextMenu).props.anchor).toEqual({x:300,y:100,width:44,height:44});
  await act(async()=>press("Dismiss chat actions"));
  expect(ui.root.findAllByType("Modal" as never)).toHaveLength(0);
  expect(fixture.navigate).not.toHaveBeenCalled();expect(fixture.action).not.toHaveBeenCalled();
});
it("opens by keyboard, roves items and keeps destructive confirmation and forms separate",async()=>{
  await act(async()=>{ui=create(<Fixture/>,{createNodeMock:refs});});
  await act(async()=>ui.root.findByProps({accessibilityLabel:"Actions for Review mobile"}).props.onKeyDown({...key("F10"),shiftKey:true}));
  const menu=()=>ui.root.findByProps({accessibilityRole:"menu"});
  await act(async()=>menu().props.onKeyDown(key("End")));
  expect(ui.root.findByProps({accessibilityLabel:"Archive workspace"}).props.tabIndex).toBe(0);
  await act(async()=>menu().props.onKeyDown(key("ArrowDown")));
  expect(ui.root.findByProps({accessibilityLabel:"Pin workspace"}).props.tabIndex).toBe(0);
  await act(async()=>menu().props.onKeyDown(key("End")));
  await act(async()=>menu().props.onKeyDown(key(" ")));
  expect(ui.root.findAllByType("Modal" as never)).toHaveLength(0);
  expect(fixture.action).not.toHaveBeenCalled();
  await act(async()=>press("Cancel"));
  await act(async()=>press("Workspace avatar"));
  expect(ui.root.findByProps({accessibilityLabel:"Custom avatar"})).toBeTruthy();
  expect(ui.root.findAllByType("Modal" as never)).toHaveLength(0);
  await act(async()=>press("Cancel"));
  await act(async()=>press("Pin workspace"));
  expect(fixture.action).toHaveBeenCalledWith(row.item,"pin");
  expect(ui.root.findAllByType("Modal" as never)).toHaveLength(0);
});
it("touch long press opens without selecting; disclosure and ordinary selection keep independent handlers",async()=>{
  fixture.platform="ios";await act(async()=>{ui=create(<Fixture/>,{createNodeMock:refs});});
  const main=ui.root.findAllByType("Pressable" as never).find(n=>n.props.onLongPress)!;
  await act(async()=>main.props.onLongPress({nativeEvent:{pageX:180,pageY:780}}));
  expect(ui.root.findByType(ChatContextMenu).props.anchor).toEqual({x:180,y:780});
  expect(fixture.navigate).not.toHaveBeenCalled();
  await act(async()=>ui.root.findByType("Modal" as never).props.onRequestClose());
  await act(async()=>press("Expand Review mobile"));expect(fixture.save).toHaveBeenCalledOnce();
  await act(async()=>main.props.onPress());expect(fixture.navigate).toHaveBeenCalledWith(chat);
  expect(main.props.accessibilityState.selected).toBe(true);
});
it("clamps every edge, including narrow/short viewports, and cycles past disabled items",()=>{
  for(const width of [280,390,1440]) for(const height of [200,844]) for(const point of [{x:0,y:0},{x:2000,y:2000}]){
    const result=menuPlacement(point,{width,height},340);
    expect(result.left).toBeGreaterThanOrEqual(12);expect(result.top).toBeGreaterThanOrEqual(12);
    expect(result.left+result.width).toBeLessThanOrEqual(width-12);
    expect(result.top+Math.min(340,result.maxHeight)).toBeLessThanOrEqual(height-12);
  }
  expect(menuKeyIndex("ArrowDown",0,[0,2,4])).toBe(2);
  expect(menuKeyIndex("ArrowUp",0,[0,2,4])).toBe(4);
  expect(menuKeyIndex("Home",4,[0,2,4])).toBe(0);
});
