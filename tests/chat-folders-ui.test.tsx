import React from "react";
import {act,create} from "react-test-renderer";
import {expect,it,vi} from "vitest";
vi.mock("react-native",()=>({View:"View",Text:"Text",Pressable:"Pressable",TextInput:"TextInput"}));
vi.mock("@getpaseo/plugin/client/ui",()=>({TextInput:"TextInput"}));
vi.mock("../client/feedback",()=>({Sheet:({children}:any)=><>{children}</>,ReviewActions:({children}:any)=><>{children}</>}));
vi.mock("../client/kit",()=>({Button:({label,onPress,disabled}:any)=><button aria-label={label} disabled={disabled} onClick={disabled?undefined:onPress}>{label}</button>}));
import {ChatFolderSheet,folderDirectory} from "../client/chat-folders";
import {chatFolders,folderNameError} from "../shared/chat-folders";
const root={key:'["a","same"]',hostId:"a"},child={key:'["b","same"]',hostId:"b"};
const ws=(workspace:any,name:string)=>({key:"workspace:"+workspace.key,workspace,workspaceName:name,project:{name:"Project"}});
const directory:any={workspaceItems:new Map([["root",ws(root,"Root")],["child",ws(child,"Child")],["other",ws({key:"other",hostId:"a"},"Other")]]),
  items:new Map([["parent-chat",{workspace:root,status:"Idle"}],["child-chat",{workspace:child,status:"Working"}]]),
  outlineLinks:new Map([["root",{key:"root",parent:null}],["parent-chat",{key:"parent-chat",parent:"root"}],["child",{key:"child",parent:"parent-chat"}],["child-chat",{key:"child-chat",parent:"child"}],["other",{key:"other",parent:null}]]),
  outlineTree:new Map([[null,[{key:"root"},{key:"other"}]],["root",[{key:"parent-chat"}]],["parent-chat",[{key:"child"}]],["child",[{key:"child-chat"}]]])};
it("defaults old settings, validates names and keeps host-qualified memberships with real ancestry",()=>{
 expect(chatFolders.schema.parse({})).toEqual({folders:[]});
 expect(folderNameError(" work ",[{id:"f",name:"Work",workspaces:[]}])).toContain("already exists");
 expect(folderNameError("Work",[{id:"f",name:"Work",workspaces:[]}],"f")).toBe("");
 const selected=folderDirectory(directory,{id:"f",name:"Work",workspaces:[child.key]});
 expect([...selected.workspaceItems.keys()]).toEqual(["root","child"]);
 expect(selected.outlineLinks.get("child")!.parent).toBe("parent-chat");
 expect(selected.items.has("child-chat")).toBe(true);expect(selected.outlineTree.get(null)).toEqual([{key:"root"}]);
 expect(directory.workspaceItems.has("other")).toBe(true);
 expect(folderDirectory(directory,{id:"f",name:"Empty",workspaces:[]}).workspaceItems.size).toBe(0);
});
it("creates a folder with selected workspace, prevents duplicate writes and retains drafts on failure",async()=>{
 let resolve!:(ok:boolean)=>void;const save=vi.fn((_values:any,_revision:string)=>new Promise<boolean>(done=>{resolve=done;})),show=vi.fn(),close=vi.fn();
 const prefs:any={status:"ready",values:{folders:[]},revision:"r7",saving:false,save};let ui:any;
 await act(async()=>{ui=create(<ChatFolderSheet theme={{colors:{}} as any} prefs={prefs} directory={directory} activeWorkspace={child.key} selected="" show={show} close={close}/>);});
 const name=()=>ui.root.findByProps({accessibilityLabel:"Folder name"});
 await act(async()=>name().props.onChangeText("  Reviews  "));
 const submit=()=>name().props.onSubmitEditing();
 await act(async()=>{submit();submit();});
 expect(save).toHaveBeenCalledTimes(1);expect(save.mock.calls[0][1]).toBe("r7");
 expect(save.mock.calls[0][0].folders[0]).toMatchObject({name:"Reviews",workspaces:[child.key]});
 await act(async()=>resolve(false));expect(close).not.toHaveBeenCalled();expect(name().props.value).toBe("  Reviews  ");
 expect(ui.root.findByProps({accessibilityRole:"alert"}).children.join("")).toContain("Couldn’t save");
 await act(async()=>submit());await act(async()=>resolve(true));expect(show).toHaveBeenCalled();expect(close).toHaveBeenCalledOnce();
 await act(async()=>ui.unmount());
});
it("edits folder membership without dropping offline references and opens existing folder filters",async()=>{
 const save=vi.fn(async(_values:any,_revision:string)=>true),show=vi.fn(),close=vi.fn();let ui:any;
 const prefs:any={status:"ready",values:{folders:[{id:"f",name:"Work",workspaces:["offline",child.key]}]},revision:"r8",saving:false,save};
 await act(async()=>{ui=create(<ChatFolderSheet theme={{colors:{}} as any} prefs={prefs} directory={directory} selected="f" show={show} close={close}/>);});
 await act(async()=>ui.root.findByProps({accessibilityLabel:"Root, Project, a"}).props.onPress());
 await act(async()=>ui.root.findByProps({accessibilityLabel:"Folder name"}).props.onSubmitEditing());
 expect(save.mock.calls[0][0].folders[0].workspaces).toEqual(["offline",child.key,root.key]);
 await act(async()=>ui.root.findByProps({"aria-label":"Open folder Work"}).props.onClick());expect(show).toHaveBeenCalledWith("f");
 await act(async()=>ui.unmount());
});
