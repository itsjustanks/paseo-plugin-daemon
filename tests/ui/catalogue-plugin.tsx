import React from 'react';
import * as Lucide from 'lucide-react';
export const defineRpc = (value:any) => value;
export const defineSettings = (value:any) => value;
export function useSettings() { const [enabled,setEnabled]=React.useState(true); return {status:"ready", values:{enabled}, revision:0, saving:false, save:async (values:{enabled:boolean})=>{setEnabled(values.enabled);return true;}}; }
export const Icon = ({name,...props}:any) => { const Component=(Lucide as any)[name]; return Component ? <Component {...props}/> : null; };
export const calls: unknown[] = [];
(window as any).__catalogueCalls = calls;
const names = [ ['API_PLATFORM_KEY','secret'], ['BILLING_WEBHOOK_SECRET','secret'], ['DEPLOY_SERVER','ssh'], ['DESIGN_PORTAL','login'], ['PARTNER_FTP','ftp'], ['STATUS_API_KEY','secret'], ['STAGING_SSH','ssh'], ['SUPPORT_PORTAL','login'] ];
export const FixtureHost = React.createContext("fixture-owner");
const reviewExpiresAt = Date.now() + 60 * 60_000;
export function useRpc(contract: {name: string}) {
 const host = React.useContext(FixtureHost);
 const owner = host === "fixture-owner";
 return async (input: any) => {
  calls.push({host,method:contract.name,...(contract.name.endsWith('.issue') ? {name:input.name,purpose:input.purpose} : {})});
  const state = new URLSearchParams(location.search).get('state');
  if (contract.name === 'daemon-link.secrets.readiness') return { enabled: true, ready: state !== 'mcp-offline' };
  if (contract.name === 'daemon-link.secrets.requests') return { requests: owner ? [{
    id: "a".repeat(64), name: "API_PLATFORM_KEY", kind: "secret", field: "value",
    purpose: "Read the synthetic platform key", origin: "Synthetic agent", hostScope: host, expiresAt: reviewExpiresAt,
  }] : [] };
  if (contract.name.endsWith('.list')) {
   if(state==='loading') await new Promise(()=>{});
   if(state==='error') throw Error('Synthetic offline state');
   return {available:true,entries:state==='empty'?[]:(owner ? names : [["SECONDARY_FIXTURE_KEY", "secret"]]).map(([name,kind])=>({name,kind}))};
  }
  if (contract.name.endsWith('.issue')) { const kind=names.find(row=>row[0]===input.name)?.[1]??'secret'; return {name:input.name,kind,value:kind==='secret'?'synthetic-fixture-value':null,access:kind==='secret'?null:{host:'example.test',username:'fixture',password:'synthetic-fixture-password',privateKey:'synthetic-fixture-key',port:22,url:'https://example.test'},createdAt:'fixture',updatedAt:'fixture'}; }
  if (contract.name.endsWith('.history')) return [{at:'2026-12-08T10:00:00Z',action:'issued',purpose:'Synthetic UI review'}];
  if(state==='save-error') throw Error('Synthetic save error');
  return {ok:true};
 };
}
// Synthetic host chrome: production uses Paseo's Modal through the real shared Sheet.
import {Modal as NativeModal, View, Text, Pressable, ScrollView} from 'react-native';
export const Modal = Object.assign(({open,title,onOpenChange,children}:any)=><NativeModal visible={open} transparent animationType="none" onRequestClose={()=>onOpenChange(false)}><View style={{flex:1,backgroundColor:'rgba(0,0,0,.35)',alignItems:'center',justifyContent:'center',padding:12}}><View style={{width:'100%',maxWidth:560,maxHeight:'90%',backgroundColor:'#fff',borderRadius:12,overflow:'hidden'}}><View style={{flexDirection:'row',justifyContent:'space-between',padding:20,borderBottomWidth:1,borderColor:'#e4e4e7'}}><Text style={{fontSize:17,fontWeight:'600'}}>{title}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close sheet" onPress={()=>onOpenChange(false)}><Text>Close</Text></Pressable></View>{children}</View></View></NativeModal>,{Content:({children,contentContainerStyle}:any)=><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={contentContainerStyle}>{children}</ScrollView>});
