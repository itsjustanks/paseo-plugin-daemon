import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
const calls = vi.hoisted(() => ({ list: vi.fn(async () => ({available:true,entries:[{name:"EXAMPLE_KEY",kind:"secret"}]})), issue: vi.fn(async () => ({name:"EXAMPLE_KEY",kind:"secret",value:"synthetic-value",access:null,createdAt:"test",updatedAt:"test"})), save:vi.fn() }));
vi.mock("@getpaseo/plugin/client", () => ({useRpc:(contract:{name:string}) => contract.name.endsWith(".list") ? calls.list : contract.name.endsWith(".issue") ? calls.issue : calls.save}));
vi.mock("react-native", () => ({View:"View",Text:"Text",TextInput:"TextInput"}));
vi.mock("../client/connectors/ui", () => ({ useTokens:()=>({space:{sm:8,xs:4},text:{body:{},caption:{},label:{}},color:{border:"gray"},radius:{sm:4}}),
 Button:(props:object)=>React.createElement("Button",props), Field:(props:object)=>React.createElement("Field",props) }));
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
 await act(async()=>button("EXAMPLE_KEY · secret").props.onPress());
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
