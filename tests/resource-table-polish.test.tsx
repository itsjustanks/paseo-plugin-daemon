import React from "react";
import {act,create,type ReactTestRenderer} from "react-test-renderer";
import {afterEach,expect,it,vi} from "vitest";
const platform=vi.hoisted(()=>({OS:"web"}));
vi.mock("react-native",()=>({Platform:platform,View:"View",Text:"Text",Pressable:"Pressable",ScrollView:"ScrollView"}));
vi.mock("../client/kit",()=>({Field:"Field",Meta:"Meta",RADIUS:{control:8},SPACE:{xs:4,sm:8,row:12,hair:2},TYPE:{small:{fontSize:12},secondary:{fontSize:13}}}));
import {ResourceTable,ResourceHeader,ResourceCells,ResourceToolbar,resourceColumnStyle} from "../client/resource-table";
const theme={colors:{border:"border",accent:"accent",surface1:"s1",surface2:"s2",foreground:"fg",foregroundMuted:"muted"}} as any;
const columns=[{id:"name",label:"Process",weight:2,sortable:true},{id:"owner",label:"Owner"},{id:"cpu",label:"CPU",numeric:true,compactInline:true,sortable:true},{id:"actions",label:"Actions",width:200}];
let ui:ReactTestRenderer;
const mount=async(node:React.ReactElement)=>{await act(async()=>{ui=create(node);});};
afterEach(async()=>{if(ui)await act(async()=>ui.unmount());platform.OS="web";});
it("retains wide column sizing, sort labels/callbacks and web sort semantics",async()=>{
 const sort=vi.fn();await mount(<ResourceHeader theme={theme} columns={columns} compact={false} sort={{id:"cpu",direction:"desc"}} onSort={sort}/>);
 const headers=ui.root.findAllByProps({role:"columnheader"});expect(headers).toHaveLength(4);
 headers.forEach((h,i)=>expect(h.props.style).toEqual(resourceColumnStyle(columns[i])));
 expect(headers[2].props['aria-sort']).toBe("descending");
 await act(async()=>ui.root.findByProps({accessibilityLabel:"Sort by CPU, descending"}).props.onPress());expect(sort).toHaveBeenCalledWith("cpu");
});
it("keeps identity first, groups metrics and puts narrow metadata labels beside values without losing actions",async()=>{
 await mount(<ResourceTable compact theme={theme} header={()=>null}>{()=> <ResourceCells theme={theme} columns={columns} compact cells={{name:"node",owner:"Workspace A",cpu:"5%",actions:<button aria-label="Stop node">Stop</button>}}/>}</ResourceTable>);
 expect(ui.root.findByProps({role:"listitem"})).toBeDefined();
 expect(ui.root.findAllByType("Text" as never).map(n=>n.children.join(''))).toEqual(["Owner","CPU","Actions"]);
 expect(ui.root.findByProps({'aria-label':"Stop node"})).toBeDefined();
 const row=ui.root.findByProps({role:"listitem"});expect((row.children[1] as any).props.style.flexDirection).toBe("row");expect((row.children[2] as any).props.style.flexBasis).toBe("28%");
});
it("discovers compact sort controls and preserves filter names and selected state",async()=>{
 const onFilter=vi.fn();await mount(<><ResourceHeader theme={theme} columns={columns} compact onSort={()=>{}}/><ResourceToolbar theme={theme} label="Find processes" search="" onSearch={()=>{}} filters={[{id:"all",label:"All"},{id:"jobs",label:"Jobs"}]} filter="jobs" onFilter={onFilter}/></>);
 expect(ui.root.findByProps({accessibilityLabel:"Sort inventory"})).toBeDefined();
 const filter=ui.root.findByProps({accessibilityLabel:"Filter: Jobs"});expect(filter.props['aria-pressed']).toBe(true);expect(filter.props.accessibilityState.selected).toBe(true);
 await act(async()=>filter.props.onPress());expect(onFilter).toHaveBeenCalledWith("jobs");
 expect(ui.root.findByProps({clearLabel:"Clear find processes"})).toBeDefined();
});
it("uses measured split width, avoids an empty narrow heading, and leaves native semantics on buttons",async()=>{
 const seen=vi.fn();await mount(<ResourceTable compact={false} theme={theme} header={n=>n?null:<ResourceHeader theme={theme} columns={columns} compact={false}/>}>{n=>(seen(n),<ResourceCells theme={theme} columns={columns} compact={n} cells={{name:"node"}}/>)}</ResourceTable>);
 const table=ui.root.findByProps({testID:"resource-table"});expect(table.props.role).toBe("table");
 await act(async()=>table.props.onLayout({nativeEvent:{layout:{width:500}}}));expect(seen).toHaveBeenLastCalledWith(true);expect(ui.root.findByProps({role:"list"})).toBeDefined();
 expect(ui.root.findAllByProps({role:"columnheader"})).toHaveLength(0);
 platform.OS="ios";await act(async()=>ui.update(<ResourceHeader theme={theme} columns={columns} compact onSort={()=>{}}/>));
 expect(ui.root.findAllByProps({role:"columnheader"})).toHaveLength(0);expect(ui.root.findByProps({accessibilityLabel:"Sort by CPU"}).props.accessibilityRole).toBe("button");
});

it("does not invent table semantics for headerless generic content",async()=>{
 await mount(<ResourceTable compact={false}>{()=> <ResourceCells theme={theme} columns={columns} compact={false} cells={{name:"node"}}/>}</ResourceTable>);
 expect(ui.root.findAllByProps({role:"table"})).toHaveLength(0);expect(ui.root.findAllByProps({role:"row"})).toHaveLength(0);
});
