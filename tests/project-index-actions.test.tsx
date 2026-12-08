import React from "react";
import {act,create,type ReactTestRenderer} from "react-test-renderer";
import {afterEach,expect,it,vi} from "vitest";
const rpc=vi.hoisted(()=>vi.fn());
vi.mock("react-native",()=>({View:"View",Text:"Text",Pressable:"Pressable"}));
vi.mock("@getpaseo/plugin/client",()=>({useRpc:()=>rpc}));
vi.mock("../client/chat-context-menu",()=>({ChatContextMenu:"Menu"}));
vi.mock("../client/project-row",()=>({ProjectRow:"Row"}));
vi.mock("../client/kit",()=>({SPACE:{sm:8},HostIcon:null,Meta:({children}:any)=><span>{children}</span>,Field:"Field",Button:({label,onPress}:any)=><button aria-label={label} onClick={onPress}>{label}</button>}));
import {ProjectIndexRow} from "../client/project-index-row";
import {registerProjectActions} from "../server/project-actions";
let ui:ReactTestRenderer;afterEach(async()=>{await act(async()=>ui?.unmount());vi.resetAllMocks();});
it("opens row actions by right-click and renames only the stable project identity",async()=>{
 const refresh=vi.fn(),open=vi.fn();rpc.mockResolvedValue({name:"Renamed"});await act(async()=>{ui=create(<ProjectIndexRow theme={{colors:{}} as any} project={{id:"p",root:"/original",name:"Original"}} refresh={refresh} open={open}/>);});
 const wrapper=ui.root.findAllByType("View" as any).find(n=>n.props.onContextMenu)!;const preventDefault=vi.fn();await act(async()=>wrapper.props.onContextMenu({preventDefault,pageX:10,pageY:20}));expect(preventDefault).toHaveBeenCalledOnce();
 const menu=()=>ui.root.findByType("Menu" as any);
 await act(async()=>menu().props.close());
 await act(async()=>ui.root.findByProps({accessibilityLabel:"Actions for Original"}).props.onPress());expect(menu()).toBeTruthy();
 await act(async()=>menu().props.close());await act(async()=>wrapper.props.onKeyDown({key:"F10",shiftKey:true,preventDefault}));expect(menu()).toBeTruthy();
 await act(async()=>menu().props.actions.find((a:any)=>a.label==="Rename project").run());
 await act(async()=>ui.root.findByType("Field" as any).props.onChangeText("Renamed"));await act(async()=>ui.root.findByProps({"aria-label":"Save project name"}).props.onClick());
 expect(rpc).toHaveBeenCalledWith({projectId:"p",expectedRoot:"/original",name:"Renamed"});expect(refresh).toHaveBeenCalledOnce();expect(open).not.toHaveBeenCalled();
});
it("verifies the native project display name and root before confirming CLI rename",async()=>{
 let handler:any;const current={projectId:"p",projectRootPath:"/root",projectDisplayName:"Old"};const list=vi.fn().mockResolvedValueOnce({projects:[current]}).mockResolvedValueOnce({projects:[{...current,projectDisplayName:"New"}]});const runLocal=vi.fn().mockResolvedValue("");
 registerProjectActions({handle:(_rpc:any,fn:any)=>handler=fn} as any,{runLocal});
 expect(await handler({projectId:"p",expectedRoot:"/root",name:"New"},{paseo:{projects:{list}}})).toEqual({name:"New"});expect(runLocal).toHaveBeenCalledWith(["project","rename","--json","--","p","New"]);
 list.mockResolvedValue({projects:[current]});await expect(handler({projectId:"p",expectedRoot:"/other",name:"New"},{paseo:{projects:{list}}})).rejects.toThrow(/changed/);expect(runLocal).toHaveBeenCalledTimes(1);
});
