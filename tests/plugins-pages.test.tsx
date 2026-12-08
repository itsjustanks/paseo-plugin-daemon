import React,{useState} from "react";
import {act,create} from "react-test-renderer";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {it,expect,vi} from "vitest";
(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
import {pluginArea,pluginRoute,inventorySummary} from "../client/plugins-model";
const read=vi.hoisted(()=>vi.fn(async(name:string)=>name==="daemon-link.ai-plugins.list"?{plugins:[{id:'["account","review"]',name:"Review",description:"Account · review@source",status:"Claude Code · Installed"}],unavailable:[]}:{servers:[]}));
vi.mock("@getpaseo/plugin/client",()=>({useRpc:(c:any)=>()=>read(c.name)}));
vi.mock("react-native",()=>Object.fromEntries(["View","Text","Pressable","ScrollView","FlatList"].map(name=>[name,(p:any)=>React.createElement(name,p,name==="FlatList"?<>{p.data.map((item:any)=>p.renderItem({item}))}{p.ListFooterComponent}</>:p.children)])));
vi.mock("../client/kit",()=>({TYPE:{},SPACE:{},HostIcon:()=>null,Button:(p:any)=><button {...p}/>,Link:(p:any)=><button {...p}/>,Field:(p:any)=><input {...p}/>,Chip:()=>null}));
vi.mock("../client/page-heading",()=>({PageHeading:({title,action}:any)=><><h1>{title}</h1>{action}</>}));
vi.mock("../client/page-layout",()=>({PageLayout:({children}:any)=><>{children}</>}));
vi.mock("../client/destination-frame",()=>({DestinationFrame:({children}:any)=><>{children}</>}));
vi.mock("../client/destination-navigation",()=>({DestinationNavigation:()=>null}));
vi.mock("../client/memories/skills-data",()=>({useSkillsInventory:()=>({data:{skills:[],findings:[]},isPending:false,isError:false})}));
vi.mock("../client/memories/skills-surface",()=>({SkillsSurface:({params}:any)=><pre>{JSON.stringify(params)}</pre>}));
vi.mock("../client/connectors/mcp",()=>({McpSurface:({params}:any)=><pre>{JSON.stringify(params)}</pre>}));
import {PluginsDirectory} from "../client/plugins-directory";
it("defaults home without reviving Library and keeps aliases/deep links",()=>{
 expect(pluginArea({})).toBe("Overview");expect(pluginArea({area:"All"})).toBe("Overview");
 expect(pluginArea({area:"Plugin"})).toBe("Plugin");expect(pluginArea({area:"skills",skill:"x"})).toBe("Skill");
 expect(pluginArea({connector:"database"})).toBe("Connector");
 expect(pluginRoute({hostId:"a",serverId:"b",skill:"old"},"Plugin",{plugin:"x",search:"review"})).toEqual({hostId:"a",serverId:"b",area:"Plugin",plugin:"x",search:"review"});
 expect(inventorySummary(false,true,0,"plugin")).toBe("Inventory unavailable");
 expect(inventorySummary(false,false,0,"plugin",true)).toBe("Inventory incomplete");
});
it("overview opens inventory, then navigable detail/back retains search and source metadata",async()=>{
 const routes:any[]=[];const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
 function App(){const[params,set]=useState<Record<string,string>>({hostId:"selected"});return <PluginsDirectory {...({host:{id:"host-a",label:"Host A"},theme:{colors:{}},layout:{compact:true}} as any)} params={params} navigate={p=>{routes.push(p);set(p);}} open={()=>{}}/>;}
 let ui:any;await act(async()=>{ui=create(<QueryClientProvider client={client}><App/></QueryClientProvider>);});
 const press=async(label:string)=>act(async()=>ui.root.findAll((n:any)=>typeof n.type==="string"&&(n.props.accessibilityLabel===label||n.props.label===label))[0].props.onPress());
 expect(ui.root.findAllByType("Pressable")).toHaveLength(3);
 await press("Open AI plugins");
 await act(async()=>ui.root.findByType("input").props.onChangeText("Review"));
 await press("Review");expect(routes.at(-1)).toMatchObject({area:"Plugin",plugin:'["account","review"]',search:"Review",hostId:"selected"});
 expect(JSON.stringify(ui.toJSON())).toContain("Account · review@source");
 await press("Back to AI plugins");expect(ui.root.findByType("input").props.value).toBe("Review");
 await act(async()=>ui.unmount());client.clear();
});

it("honours deep links and local detail/back navigation on older clients without navigate",async()=>{
 const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
 const props={host:{id:"legacy-host",label:"Legacy"},theme:{colors:{}},layout:{compact:true},open:()=>{}} as any;
 const render=(params:Record<string,string>)=><QueryClientProvider client={client}><PluginsDirectory {...props} params={params}/></QueryClientProvider>;
 let ui:any;await act(async()=>{ui=create(render({area:"skills",skill:"skill-id"}));});
 expect(JSON.stringify(ui.toJSON())).toContain("skill-id");
 await act(async()=>ui.update(render({area:"connectors",connector:"db"})));
 expect(JSON.stringify(ui.toJSON())).toContain("db");
 await act(async()=>ui.update(render({area:"Plugin",plugin:'["account","review"]',search:"Review"})));
 await act(async()=>{await new Promise(r=>setTimeout(r,10));});
 const back=ui.root.findAll((n:any)=>n.type==="button"&&n.props.accessibilityLabel==="Back to AI plugins")[0];
 await act(async()=>back.props.onPress());expect(ui.root.findByType("input").props.value).toBe("Review");
 await act(async()=>ui.unmount());client.clear();
});
