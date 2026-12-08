import React from "react";
import {act,create} from "react-test-renderer";
import {expect,it,vi} from "vitest";
vi.mock("react-native",()=>({Platform:{OS:"web"},View:"View",Text:"Text",Pressable:"Pressable"}));
vi.mock("@getpaseo/plugin/client/react-native",()=>({Icon:()=>null}));
vi.mock("@getpaseo/plugin/client/ui",()=>({SettingsCard:"Card",SettingsSection:"Section"}));
vi.mock("../client/feedback",()=>({Sheet:({children}:any)=><>{children}</>}));
vi.mock("../client/kit",()=>({Button:({label,onPress}:any)=><button aria-label={label} onClick={onPress}>{label}</button>}));
import {ChatGroupingSheet} from "../client/chat-grouping";
it("uses compact grouping rows and saves Space activation once; hierarchy navigation remains available",async()=>{
 const save=vi.fn(async(_values:any,_revision:string)=>true),close=vi.fn(),tree=vi.fn();let ui:any;
 const prefs:any={status:"ready",values:{group:"Activity",avatars:{preserve:"🙂"},pinnedOrder:["keep"]},revision:"v3",saving:false,save};
 await act(async()=>{ui=create(<ChatGroupingSheet theme={{colors:{}} as any} prefs={prefs} close={close} openTree={tree}/>);});
 const radio=ui.root.findByProps({accessibilityLabel:"Project"});expect(radio.props.style({pressed:false}).minHeight).toBe(44);
 const event={key:" ",preventDefault:vi.fn()};await act(async()=>radio.props.onKeyDown(event));
 expect(save).toHaveBeenCalledWith({...prefs.values,group:"Project"},"v3");expect(close).toHaveBeenCalledOnce();expect(event.preventDefault).toHaveBeenCalled();
 await act(async()=>ui.root.findByProps({accessibilityLabel:"Browse project hierarchy"}).props.onPress());expect(tree).toHaveBeenCalledOnce();
 await act(async()=>ui.unmount());
});
