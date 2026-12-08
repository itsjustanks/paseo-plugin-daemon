import { useEffect, useRef, useState, type ComponentType } from "react";
import { Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { Sheet } from "./feedback";
import * as sdk from "@getpaseo/plugin/client";
import * as ui from "@getpaseo/plugin/client/ui";
import { listPeers } from "../shared/cross-daemon/cross-daemon.shared";
import { useCrossDaemonHosts } from "./cross-daemon/hosts.client";
import { modalChoices } from "../shared/modal-setup";
import { machineKey, machineWorkspaces, readMachine, type MachineTarget, type ModalTarget } from "../shared/thread-machine";

// These native composer controls postdate Tools' minimum SDK. Paseo supplies the desktop
// badge, mobile sheet, keyboard navigation, pending state and errors.
export type MachineOption = { id: string; label: string; description?: string; icon?: string; canonicalLabel?:string };
type Option = MachineOption;
type Control = ComponentType<{ title: string; icon: string; value: Option | null;
  search(event: { query: string }): Promise<Option[]>;
  onSelect(event: { item: Option }): Promise<void> }>;
type Composer = { context: string; agent: { metadata: Record<string, unknown> };
  setMetadata(patch: Record<string, MachineTarget | ModalTarget | null>): Promise<void> };
const { useComposer } = sdk as unknown as { useComposer?: () => Composer };
const { Combobox } = ui as unknown as { Combobox?: Control };
const Action = "Action" in ui ? (ui as unknown as {Action:ComponentType<{title:string;icon:string;onPress():void}>}).Action : undefined;
const modal = { icon:"Cloud", id: "@modal", label: "Modal worker", description: "Cloud worker · Billed Linux compute; created when needed" };
const useDefault = { icon:"Settings2", id: "@default", label: "Host default" };
const review = { icon:"GitCompareArrows", id: "@review", label: "Review chat checkout…", description: "Compare native working folders and revisions with /machine-setup" };
const add = { icon:"Plus", id: "@add", label: "Add machine…", description: "Setup · Connect a computer or configure Modal workers" };
const local = { icon:"Monitor", id: "@local", label: "This machine", description: "Local host · This chat’s files and local edits" };
const copy = { icon:"Copy", id: "@copy", label: "Copy a project…", description: "Share committed files with a paired computer" };
const matching = (rows: Option[], query: string) => rows.filter(row =>
  (row.label + " " + (row.description ?? "")).toLowerCase().includes(query.trim().toLowerCase()));

/** Combobox has text-only results. Conservative monochrome glyphs decorate
 * labels on older hosts; the full name/description remains searchable and usable
 * if a font has no glyph. Never write the decorated label to chat metadata. */
export function fallbackMachineOption(row:Option):Option {
  const glyphs:Record<string,string>={Monitor:"▣",Server:"▤",ServerOff:"⊘",Loader:"◌",Cloud:"☁",Plus:"＋",Copy:"⧉",GitCompareArrows:"⇄"};
  return {...row,canonicalLabel:row.label,label:(glyphs[row.icon??""]??"◇")+"  "+row.label};
}

export function remoteMachineOption(id:string,label:string,status?:string,registered=true):Option {
  const state=status==="online"?"Connected":status==="connecting"?"Connecting":status==="offline"?"Unavailable":status==="error"?"Connection error":"Connection not reported";
  return {id:registered?id:"@register/"+id,label,icon:status==="offline"||status==="error"?"ServerOff":status==="connecting"?"Loader":"Server",
    description:state+" · "+(registered?"Remote machine · Choose an existing checkout":"Setup required · Register agent access in Machines")};
}

/** Action stays beside the composer (and in its compact overflow). The public
 * popover/menu API belongs to pills; an owned Sheet keeps draft access intact. */
export function MachineChoiceSheet({open,close,theme,value,search,select}:{open:boolean;close():void;theme:PluginTheme;value:Option;search(query:string):Promise<Option[]>;select(item:Option):Promise<void>}) {
  const [query,setQuery]=useState(""),[rows,setRows]=useState<Option[]>([]),[error,setError]=useState(""),[loading,setLoading]=useState(false),[saving,setSaving]=useState(false);
  const callbacks=useRef({search,select});callbacks.current={search,select};
  const refs=useRef(new Map<string,{focus?():void}>()),busy=useRef(false);
  useEffect(()=>{if(!open)return;let active=true;setLoading(true);setError("");
    void callbacks.current.search(query).then(result=>{if(active)setRows(result);}).catch(()=>{if(active){setRows([]);setError("Could not load machines. Close and reopen to retry.");}}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[open,query]);
  const c=theme.colors;
  return <Sheet open={open} title="Machine" onClose={close} busy={saving} colors={{surface:c.surface1,border:c.border,foreground:c.foreground}}>
    <TextInput accessibilityLabel="Search machines" value={query} onChangeText={setQuery} autoFocus autoCorrect={false} autoCapitalize="none" placeholder="Search machines and actions" placeholderTextColor={c.foregroundMuted}
      style={{width:"100%",minHeight:44,color:c.foreground,borderWidth:1,borderColor:c.border,borderRadius:8,paddingHorizontal:12}}/>
    {loading && <Text accessibilityLiveRegion="polite" style={{color:c.foregroundMuted}}>Loading machines…</Text>}
    {!!error && <Text accessibilityRole="alert" style={{color:c.statusDanger}}>{error}</Text>}
    {!loading&&!error&&!rows.length && <Text style={{color:c.foregroundMuted}}>No matching machines.</Text>}
    <ScrollView style={{maxHeight:420}} keyboardShouldPersistTaps="handled">
      {rows.map((row,index)=><Pressable key={row.id} ref={node=>{if(node)refs.current.set(row.id,node);else refs.current.delete(row.id);}}
        accessibilityRole="button" accessibilityLabel={[row.label,row.description,row.id===value.id?"Selected":""].filter(Boolean).join(", ")} accessibilityState={{selected:row.id===value.id,disabled:saving}} disabled={saving}
        {...(Platform.OS==="web"?{onKeyDown:(event:{key:string;preventDefault():void})=>{const offset=event.key==="ArrowDown"?1:event.key==="ArrowUp"?-1:0;if(offset){event.preventDefault();refs.current.get(rows[(index+offset+rows.length)%rows.length].id)?.focus?.();}if(event.key==="Escape"){event.preventDefault();close();}}}:{})}
        onPress={()=>{if(busy.current)return;busy.current=true;setSaving(true);setError("");void callbacks.current.select(row).then(close).catch(()=>setError("Could not confirm the machine change. Check the selected machine and retry.")).finally(()=>{busy.current=false;setSaving(false);});}}
        style={({pressed})=>({flexDirection:"row",gap:12,alignItems:"center",minHeight:60,paddingHorizontal:10,paddingVertical:10,borderBottomWidth:1,borderColor:c.border,backgroundColor:pressed||row.id===value.id?c.surface2:"transparent"})}>
        <Icon name={row.icon??"Server"} size={18} color={c.foregroundMuted}/>
        <View style={{flex:1,minWidth:0,gap:3}}><Text numberOfLines={1} ellipsizeMode="tail" style={{color:c.foreground,fontSize:13,fontWeight:"600"}}>{row.label}</Text>
          {!!row.description&&<Text style={{color:c.foregroundMuted,fontSize:11,lineHeight:16}}>{row.description}</Text>}</View>
        {row.id===value.id&&<Icon name="Check" size={16} color={c.accent}/>}
      </Pressable>)}
    </ScrollView>
  </Sheet>;
}

function MachinePicker({ openSetup, openCopy, openCheckout, theme }: { theme?:PluginTheme; openSetup(): void; openCopy?: () => void; openCheckout?: () => void }) {
  const hosts = useCrossDaemonHosts();
  const [choosing,setChoosing]=useState(false);
  const composer = useComposer!();
  const setup = sdk.useRpc(modalChoices);
  const peers = sdk.useRpc(listPeers);
  const workspaces = sdk.useRpc(machineWorkspaces);
  let selected: MachineTarget | ModalTarget | null = null;
  let value: Option = local;
  try {
    selected = readMachine(composer.agent.metadata);
    if (selected) { const machine=selected; value = "kind" in machine ? modal : remoteMachineOption(machine.serverId,machine.name,hosts?.find(host=>host.serverId===machine.serverId)?.status); }
  } catch { value = { id: "invalid", label: "Choose machine again",icon:"CircleHelp" }; }
  const Picker = Combobox!;
  const save = (target: MachineTarget | ModalTarget | null) => composer.setMetadata({ [machineKey]: target });
  const cloud = selected && "kind" in selected ? selected : null;
  const target = selected && "serverId" in selected ? selected : null;
  const searchMachines=async ({ query }:{query:string}) => {
        // A failed registry read is actionable; do not silently present a local-only list.
        const registered = (await peers({})).peers;
        const ids = new Set(registered.map(peer => peer.serverId));
        const known = (hosts ?? []).filter(host => !ids.has(host.serverId)).map(host => remoteMachineOption(host.serverId,host.label,host.status,false));
        return matching([local, ...registered.map(peer => remoteMachineOption(peer.serverId,peer.name,hosts?.find(host=>host.serverId===peer.serverId)?.status)), ...known, modal,
          ...(openCheckout ? [review] : []), add, ...(openCopy ? [copy] : [])], query);
      };
  const selectMachine=async ({ item }:{item:Option}) => {
        if (item.id === review.id) return openCheckout?.();
        if (item.id.startsWith("@register/")) return openSetup();
        if (item.id === copy.id) return openCopy?.();
        if (item.id === add.id) return openSetup();
        if (item.id === local.id) return save(null);
        if (item.id === modal.id) return save(cloud ?? { kind: "modal", size: null, image: null });
        if (target?.serverId === item.id) return;
        // An unreachable machine stays selected, so a failed lookup cannot route work locally.
        await save({ serverId: item.id, name: item.canonicalLabel??item.label, workspace: null });
      };
  return <>
    {Action && theme ? <><Action title={"Machine · "+value.label} icon={value.icon??"Monitor"} onPress={()=>setChoosing(true)}/>
      {choosing&&<MachineChoiceSheet open close={()=>setChoosing(false)} theme={theme} value={value} search={query=>searchMachines({query})} select={item=>selectMachine({item})}/>}</>
      : <Picker title="Machine" icon={value.icon??"Monitor"} value={value} search={async event=>(await searchMachines(event)).map(fallbackMachineOption)} onSelect={selectMachine}/>}
    {cloud && (["size", "image"] as const).map(key => <Picker key={key} title={key === "size" ? "Worker size" : "Worker image"} icon={key === "size" ? "Cpu" : "Box"}
      value={cloud[key] ? { id: "preset/" + cloud[key], label: cloud[key] } : useDefault}
      search={async ({ query }) => {
        const prefs = await setup({});
        return matching([useDefault, ...(key === "size" ? prefs.sizes.map(s => s.name) : prefs.images).map(name => ({ id: "preset/" + name, label: name }))], query);
      }} onSelect={({ item }) => save({ ...cloud, [key]: item.id === useDefault.id ? null : item.label })} />)}
    {target && <Picker title="Chat checkout" icon="Folder" value={target.workspace
      ? { id: target.workspace.id, label: target.workspace.name } : null}
      search={async ({ query }) => matching((await workspaces({ serverId: target.serverId })).map(row =>
        ({ id: row.id, label: row.name, description: row.directory === "[redacted]" ? row.id : row.directory + " · " + row.id })), query)}
      onSelect={({ item }) => save({ ...target, workspace: { id: item.id, name: item.label } })} />}
  </>;
}

export function registerMachinePicker(client: sdk.PluginClientContext, openSetup: () => void, openCopy?: () => void, openCheckout?: () => void) {
  const modern = client as unknown as { addComposerItem?(item: { id: string; Component: ComponentType }): () => void };
  if (useComposer && Combobox) return modern.addComposerItem?.({ id: "thread-machine", Component: (props:{theme?:PluginTheme}) => <MachinePicker theme={props?.theme} openSetup={openSetup} openCopy={openCopy} openCheckout={openCheckout} /> });
}
