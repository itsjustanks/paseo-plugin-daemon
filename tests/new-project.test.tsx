import React from "react";
import {act,create,type ReactTestRenderer} from "react-test-renderer";
import {afterEach,expect,it,vi} from "vitest";
const calls=vi.hoisted(()=>({create:vi.fn(),attach:vi.fn()}));
vi.mock("react-native",()=>({View:"View",Text:"Text"}));
vi.mock("@getpaseo/plugin/client",()=>({useRpc:(rpc:any)=>rpc.name.endsWith(".attach")?calls.attach:calls.create}));
vi.mock("@tanstack/react-query",()=>({useQuery:()=>({data:{root:"/managed"},refetch:vi.fn()})}));
vi.mock("../client/kit",()=>({SPACE:{sm:8},Card:({children}:any)=><div>{children}</div>,Meta:({children}:any)=><span>{children}</span>,Field:"Field",Button:({label,onPress,disabled,busy}:any)=><button aria-label={label} disabled={disabled||busy} onClick={onPress}>{label}</button>}));
import {NewProject} from "../client/new-project";
let ui:ReactTestRenderer; const theme={colors:{}} as any;
afterEach(async()=>{await act(async()=>ui?.unmount());vi.resetAllMocks();});
async function mount(opened=vi.fn()) {await act(async()=>{ui=create(<NewProject theme={theme} hostId="host" opened={opened} close={()=>{}}/>);});await act(async()=>ui.root.findByType("Field" as any).props.onChangeText("app"));return opened;}
const click=(label:string)=>ui.root.findByProps({"aria-label":label}).props.onClick();
it("creates and opens the exact returned root; open retry does not create twice",async()=>{
 calls.create.mockResolvedValue({directory:"/managed/app",workspaceId:"w"});const opened=vi.fn().mockRejectedValueOnce(Error("index pending")).mockResolvedValue(undefined);await mount(opened);
 await act(async()=>click("Create project"));expect(opened).toHaveBeenCalledWith("/managed/app");
 await act(async()=>click("Retry opening project"));expect(calls.create).toHaveBeenCalledTimes(1);expect(opened).toHaveBeenCalledTimes(2);
});
it("attaches an existing folder and reports registration uncertainty without opening",async()=>{
 calls.attach.mockResolvedValue({directory:"/managed/app",workspaceId:"w"});const opened=await mount();await act(async()=>click("Attach existing folder"));expect(calls.attach).toHaveBeenCalledWith({name:"app",expectedRoot:"/managed"});expect(opened).toHaveBeenCalledWith("/managed/app");
});
it("deduplicates concurrent submits and makes uncertain registration actionable",async()=>{
 let finish!:(v:any)=>void;calls.create.mockImplementation(()=>new Promise(r=>finish=r));const opened=await mount();
 await act(async()=>{click("Create project");click("Create project");});expect(calls.create).toHaveBeenCalledTimes(1);
 await act(async()=>finish({directory:"/managed/app",workspaceId:null}));expect(opened).not.toHaveBeenCalled();expect(ui.root.findByProps({accessibilityRole:"alert"}).children.join("")).toContain("Attach existing folder");
});
it("rejects traversal without an RPC and surfaces collision errors",async()=>{
 await mount();await act(async()=>ui.root.findByType("Field" as any).props.onChangeText("../escape"));await act(async()=>click("Create project"));expect(calls.create).not.toHaveBeenCalled();
 await act(async()=>ui.root.findByType("Field" as any).props.onChangeText("app"));calls.create.mockRejectedValue(Error("exists"));await act(async()=>click("Create project"));expect(ui.root.findByProps({accessibilityRole:"alert"}).children.join("")).toContain("already exists");
});
