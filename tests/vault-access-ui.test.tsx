import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
const calls = vi.hoisted(() => ({ list: vi.fn(async () => ({available:true,entries:[{name:"EXAMPLE_KEY",kind:"secret"}]})), issue: vi.fn(async () => ({name:"EXAMPLE_KEY",kind:"secret",value:"synthetic-value",access:null,createdAt:"test",updatedAt:"test"})), save:vi.fn() }));
vi.mock("@getpaseo/plugin/client", () => ({useRpc:(contract:{name:string}) => contract.name.endsWith(".list") ? calls.list : contract.name.endsWith(".issue") ? calls.issue : calls.save}));
vi.mock("react-native", () => ({Platform:{OS:"web"},View:"View",Text:"Text",TextInput:"TextInput",Pressable:"Pressable",ScrollView:"ScrollView",Modal:({visible,children}:any)=>visible?children:null}));
vi.mock("../client/connectors/ui", () => ({ useTokens:()=>({space:{sm:8,xs:4},text:{body:{},caption:{},label:{}},color:{border:"gray"},radius:{sm:4}}),
 Button:(props:object)=>React.createElement("Button",props), Field:(props:object)=>React.createElement("Field",props) }));
vi.mock("@getpaseo/plugin/client/react-native",()=>({Modal:undefined}));
vi.mock("../client/kit",()=>({Button:(props:any)=>React.createElement("Button",props),SPACE:{sm:8,card:16,row:8},TYPE:{item:{}},RADIUS:{},Note:"Note"}));
const { EnvCatalogue } = await import("../client/connectors/env-catalog");
let ui:ReactTestRenderer, cache:QueryClient;
async function mount(host="owner-one",request?:any) {
 cache=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:0}}});
 await act(async()=>{ui=create(<QueryClientProvider client={cache}><EnvCatalogue hostId={host} request={request}/></QueryClientProvider>);});
 await tick();
}
const tick=()=>act(async()=>{await new Promise(r=>setTimeout(r,10));});
const button=(label:string)=>ui.root.findByProps({label});
afterEach(async()=>{await act(async()=>ui?.unmount());cache?.clear();vi.clearAllMocks();});
it("lists only metadata, requires purpose, and keeps issued values out of the query cache",async()=>{
 await mount();expect(calls.issue).not.toHaveBeenCalled();
 await act(async()=>ui.root.findByProps({accessibilityLabel:"EXAMPLE_KEY · secret"}).props.onPress());
 expect(button("Open credential").props.disabled).toBe(true);
 await act(async()=>ui.root.findByProps({label:"Purpose"}).props.onChangeText("Connect the synthetic service"));
 await act(async()=>button("Open credential").props.onPress());await tick();
 expect(calls.issue).toHaveBeenCalledWith({name:"EXAMPLE_KEY",purpose:"Connect the synthetic service"});
 const field=ui.root.findByProps({accessibilityLabel:"Secret value"});expect(field.props.secureTextEntry).toBe(true);
 expect(JSON.stringify(cache.getQueryCache().getAll().map(q=>q.state.data))).not.toContain("synthetic-value");
 await act(async()=>button("Close").props.onPress());await tick();
 expect(ui.root.findAllByProps({accessibilityLabel:"Secret value"})).toHaveLength(0);
});
it("requests a single named value through a masked form, without issuing anything",async()=>{
 await mount("owner-one",{name:"EXAMPLE_NEW",kind:"secret",purpose:"Synthetic setup"});
 expect(calls.issue).not.toHaveBeenCalled();
 expect(ui.root.findByProps({label:"Credential name"}).props.value).toBe("EXAMPLE_NEW");
 expect(ui.root.findByProps({accessibilityLabel:"Secret value"}).props.secureTextEntry).toBe(true);
 expect(calls.save).not.toHaveBeenCalled();
});
it("clears the editor when the owning host changes",async()=>{
 await mount("owner-one",{name:"EXAMPLE_NEW",kind:"secret",purpose:"Synthetic setup"});
 await act(async()=>ui.root.findByProps({accessibilityLabel:"Secret value"}).props.onChangeText("synthetic-local-draft"));
 await act(async()=>ui.update(<QueryClientProvider client={cache}><EnvCatalogue hostId="owner-two"/></QueryClientProvider>));await tick();
 expect(ui.root.findAllByProps({accessibilityLabel:"Secret value"})).toHaveLength(0);
 expect(JSON.stringify(ui.toJSON())).not.toContain("synthetic-local-draft");
});

it("filters by kind and accessible search without issuing credentials",async()=>{
 calls.list.mockResolvedValueOnce({available:true,entries:[{name:"EXAMPLE_KEY",kind:"secret"},{name:"DEPLOY",kind:"ssh"}]} as any);
 await mount();
 await act(async()=>ui.root.findByProps({accessibilityLabel:"SSH"}).props.onPress());
 expect(ui.root.findAllByProps({accessibilityLabel:"EXAMPLE_KEY · secret"})).toHaveLength(0);
 expect(ui.root.findByProps({accessibilityLabel:"DEPLOY · ssh"})).toBeTruthy();
 await act(async()=>ui.root.findByProps({label:"Search credentials"}).props.onChangeText("missing"));
 expect(JSON.stringify(ui.toJSON())).toContain("No credentials match your search.");
 expect(calls.issue).not.toHaveBeenCalled();
});
it("retains a failed purpose request and closes the editor after a successful save",async()=>{
 calls.issue.mockRejectedValueOnce(Error("synthetic failure"));
 await mount();
 await act(async()=>ui.root.findByProps({accessibilityLabel:"EXAMPLE_KEY · secret"}).props.onPress());
 await act(async()=>ui.root.findByProps({label:"Purpose"}).props.onChangeText("Synthetic edit"));
 await act(async()=>button("Open credential").props.onPress());await tick();
 expect(JSON.stringify(ui.toJSON())).toContain("Could not open this credential.");
 await act(async()=>button("Open credential").props.onPress());await tick();
 await act(async()=>button("Save credential").props.onPress());await tick();
 expect(calls.save).toHaveBeenCalledWith(expect.objectContaining({expectedRevision:"test"}));
 expect(ui.root.findAllByProps({accessibilityLabel:"Secret value"})).toHaveLength(0);
});
it("shows a save error without losing the masked draft",async()=>{
 await mount("owner-one",{name:"EXAMPLE_NEW",kind:"secret",purpose:"Synthetic setup"});
 calls.save.mockRejectedValueOnce(Error("synthetic save failure"));
 await act(async()=>ui.root.findByProps({accessibilityLabel:"Secret value"}).props.onChangeText("synthetic-only"));
 await act(async()=>button("Save credential").props.onPress());await tick();
 expect(JSON.stringify(ui.toJSON())).toContain("Could not save.");
 expect(ui.root.findByProps({accessibilityLabel:"Secret value"}).props.secureTextEntry).toBe(true);
 expect(ui.root.findByProps({accessibilityLabel:"Secret value"}).props.value).toBe("synthetic-only");
});

it("issues only once for two presses before rerender",async()=>{
 await mount();
 await act(async()=>ui.root.findByProps({accessibilityLabel:"EXAMPLE_KEY · secret"}).props.onPress());
 await act(async()=>ui.root.findByProps({label:"Purpose"}).props.onChangeText("Synthetic duplicate check"));
 const press=button("Open credential").props.onPress;
 await act(async()=>{press();press();});await tick();
 expect(calls.issue).toHaveBeenCalledTimes(1);
});
it("uses compact rows inside a narrow desktop pane",async()=>{
 await mount();
 const root=ui.root.findAllByType("View" as any).find(node=>node.props.onLayout)!;
 await act(async()=>root.props.onLayout({nativeEvent:{layout:{width:500}}}));
 expect(JSON.stringify(ui.toJSON())).not.toContain('"NAME"');
});

it("activates credential kind filters with Space and leaves the vault unopened", async () => {
 await mount();
 const filter=ui.root.findByProps({accessibilityLabel:"SSH"});
 const preventDefault=vi.fn();
 await act(async()=>filter.props.onKeyDown({key:" ",preventDefault}));
 expect(preventDefault).toHaveBeenCalledOnce();
 expect(ui.root.findByProps({accessibilityLabel:"SSH"}).props["aria-selected"]).toBe(true);
 expect(ui.root.findByProps({accessibilityLabel:"All credentials"}).props["aria-selected"]).toBe(false);
 expect(ui.root.findByProps({accessibilityLabel:"SSH"}).props.accessibilityState.selected).toBe(true);
 expect(calls.issue).not.toHaveBeenCalled();
});

it("pages filtered metadata and clamps the last page after a refresh", async () => {
 const entries=Array.from({length:41}, (_,i)=>({name:`SAMPLE_${String(i+1).padStart(2,"0")}`,kind:"secret"}));
 calls.list.mockResolvedValueOnce({available:true,entries});
 await mount();
 expect(button("Previous").props.disabled).toBe(true);
 await act(async()=>button("Next").props.onPress());
 expect(JSON.stringify(ui.toJSON())).toContain("21–40 of 41");
 expect(ui.root.findAllByProps({accessibilityLabel:"SAMPLE_01 · secret"})).toHaveLength(0);
 await act(async()=>button("Next").props.onPress());
 expect(button("Next").props.disabled).toBe(true);
 await act(async () => {
   cache.setQueryData(["daemon-link", "owner-one", "vault-labels"], { available: true, entries: entries.slice(0, 21) });
 });
 await tick();
 expect(JSON.stringify(ui.toJSON())).toContain("Page 2 of 2");
 await act(async()=>button("Search credentials").props.onChangeText("SAMPLE_01"));
 expect(JSON.stringify(ui.toJSON())).toContain("Page 1 of 1");
 expect(calls.issue).not.toHaveBeenCalled();
});
