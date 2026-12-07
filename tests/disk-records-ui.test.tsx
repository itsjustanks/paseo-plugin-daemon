import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";
const tokens = vi.hoisted(()=>({ compact:false, text:{}, color:{} }));
vi.mock("react-native",()=>({ View:"View", Text:"Text", TextInput:"TextInput", Pressable:"Pressable" }));
vi.mock("../client/ui",()=>({ Button:(props:object)=>React.createElement("Button",props), useTokens:()=>tokens }));
const { DiskRecords } = await import("../client/disk-records");
it("provides columns, directional sorting, page filtering, compact labels and original directory drill-down",async()=>{
  const onOpen=vi.fn(); let ui!:ReactTestRenderer;
  const entries=[{name:"file",path:"/fixture/file",kind:"file" as const,allocated:8192,partial:false,measured:true,note:null},{name:"folder",path:"/fixture/folder",kind:"directory" as const,allocated:4096,partial:true,measured:false,note:"Depth bound"}];
  const names=()=>ui.root.findAllByProps({testID:"disk-record-row"}).map(node=>node.findAllByType("Text" as never)[0]!.children[0]);
  try {
    await act(async()=>{ui=create(<DiskRecords entries={entries} partialScope={true} onOpen={onOpen}/>);});
    expect(names()).toEqual(["file","folder"]);
    await act(async()=>ui.root.findByProps({accessibilityLabel:"Sort by Allocated, descending"}).props.onPress());
    expect(names()).toEqual(["folder","file"]);
    await act(async()=>ui.root.findByProps({accessibilityLabel:"Search disk records on this page"}).props.onChangeText("depth"));
    expect(names()).toEqual(["folder"]);
    await act(async()=>ui.root.findByProps({label:"Open folder"}).props.onPress());
    expect(onOpen).toHaveBeenCalledWith("/fixture/folder");
    await act(async()=>ui.root.findByProps({testID:"disk-records"}).props.onLayout({nativeEvent:{layout:{width:390}}}));
    expect(JSON.stringify(ui.toJSON())).toContain("Coverage");
    await act(async()=>ui.root.findByProps({accessibilityLabel:"Search disk records on this page"}).props.onChangeText("missing"));
    expect(JSON.stringify(ui.toJSON())).toContain("No matching records on this page");
    await act(async()=>ui.root.findByProps({accessibilityLabel:"Clear record search"}).props.onPress());
    expect(ui.root.findAllByProps({testID:"disk-record-row"})).toHaveLength(2);
  } finally {await act(async()=>ui?.unmount());}
});
