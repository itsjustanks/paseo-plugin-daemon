import { useEffect, useRef, useState, type ComponentType, type ComponentProps, type ReactNode } from "react";
import { Platform, ScrollView, useWindowDimensions, Pressable, Text, View, TextInput as NativeTextInput } from "react-native";
import * as HostUI from "@getpaseo/plugin/client/ui";
import {Icon} from "@getpaseo/plugin/client/react-native";
import {TYPE} from "./design";
import type { PluginTheme } from "@getpaseo/plugin";
import type { SettingsState } from "@getpaseo/plugin/client";
import { chatFolders, folderNameError, type ChatFolder } from "../shared/chat-folders";
import type { chatDirectory } from "./chat-sidebar-model";
import { Sheet, ReviewActions } from "./feedback";
import { Button } from "./kit";

const TextInput = "TextInput" in HostUI ? (HostUI as {TextInput:typeof NativeTextInput}).TextInput : NativeTextInput;

type Directory = ReturnType<typeof chatDirectory>;
/** Retain genuine ancestors as context, never reparent selected workspaces. */
export function folderDirectory(directory: Directory, folder?: ChatFolder): Directory {
  if (!folder) return directory;
  const included = new Set<string>();
  for (const [key,item] of directory.workspaceItems) if (folder.workspaces.includes(item.workspace.key)) included.add(key);
  for (const [key,item] of directory.items) if (folder.workspaces.includes(item.workspace.key)) included.add(key);
  for (const key of [...included]) {
    let parent = directory.outlineLinks.get(key)?.parent;
    while (parent && !included.has(parent)) { included.add(parent); parent = directory.outlineLinks.get(parent)?.parent; }
  }
  const outlineLinks = new Map([...directory.outlineLinks].filter(([key]) => included.has(key)));
  const items = new Map([...directory.items].filter(([key]) => included.has(key)));
  return {...directory, items, workspaceItems:new Map([...directory.workspaceItems].filter(([key]) => included.has(key))),
    outlineLinks, outlineTree:new Map([...directory.outlineTree].map(([parent,children])=>[parent,children.filter(child=>included.has(child.key))])), attention:new Set([...items.values()].filter(item => item.unread || item.status !== "Idle").map(item => item.workspace.key)).size};
}

type FolderMode = "create" | "manage";
type Draft = { id?: string; name: string; members: readonly string[]; revision?: string };
// Parent adds these public Modal.Content options to the shared Sheet during integration.
const FolderSheet = Sheet as ComponentType<ComponentProps<typeof Sheet> & { scrollable?: boolean; footer?: ReactNode }>;

export function ChatFolderSheet({theme,prefs,directory,activeWorkspace,selected,show,close,mode="manage"}: {
  theme:PluginTheme; prefs:SettingsState<typeof chatFolders.schema>; directory:Directory; activeWorkspace?:string;
  selected:string; show(id:string):void; close():void; mode?:FolderMode;
}) {
  const c=theme.colors, folders=prefs.status === "ready" ? prefs.values.folders ?? [] : [];
  const {height}=useWindowDimensions();
  const [page,setPage]=useState<FolderMode>(mode);
  const [draft,setDraft]=useState<Draft>(()=>({name:"",members:activeWorkspace?[activeWorkspace]:[],revision:prefs.status === "ready" ? prefs.revision : undefined}));
  const [query,search]=useState("");
  const [error,setError]=useState(""), [pending,setPending]=useState(false); const busy=useRef(false);
  const saving=pending || prefs.saving;
  const ready=prefs.status === "ready";
  const stale=ready && draft.revision !== undefined && draft.revision !== prefs.revision;
  useEffect(()=>{
    if(prefs.status === "ready")setDraft(previous=>previous.revision === undefined ? {...previous,revision:prefs.revision} : previous);
  },[prefs.status,prefs.status === "ready" ? prefs.revision : undefined]);
  function edit(folder?:ChatFolder){
    if(busy.current || saving || prefs.status !== "ready")return;
    setDraft({id:folder?.id,name:folder?.name ?? "",members:folder?.workspaces ?? (activeWorkspace?[activeWorkspace]:[]),revision:prefs.revision});
    search("");setError("");setPage("create");
  }
  function cancel(){if(busy.current || saving)return;setError("");search("");if(mode === "create")close();else setPage("manage");}
  async function save() {
    if (busy.current || prefs.status !== "ready" || prefs.saving) return;
    if(stale){setError("Folders changed on this host. Cancel and reopen this form to use the latest version.");return;}
    const invalid=folderNameError(draft.name,folders,draft.id); if(invalid){setError(invalid);return;}
    if(draft.id && !folders.some(folder=>folder.id === draft.id)){setError("This folder is no longer saved. Cancel and reload folders.");return;}
    busy.current=true;setPending(true);setError("");
    const folder={id:draft.id ?? `folder-${Date.now()}-${Math.random().toString(36).slice(2,8)}`,name:draft.name.trim(),workspaces:[...draft.members]};
    try {
      const next=draft.id ? folders.map(f=>f.id===draft.id ? folder : f) : [...folders,folder];
      if (!await prefs.save({...prefs.values,folders:next},draft.revision ?? prefs.revision)) {setError("Couldn’t save the folder. Reload preferences and try again.");return;}
      show(folder.id);close();
    } catch {setError("Couldn’t save the folder. Your changes are still here.");}
    finally {busy.current=false;setPending(false);}
  }
  const input={minHeight:44,borderWidth:1,borderColor:c.border,borderRadius:8,paddingHorizontal:12,fontSize:13,color:c.foreground,backgroundColor:c.surface0} as const;
  const workspaces=[...directory.workspaceItems.values()];
  const matches=workspaces.filter(item=>`${item.workspaceName} ${item.project.name} ${item.hostLabel ?? ""} ${item.workspace.hostId}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const connected=new Set(workspaces.map(item=>item.workspace.key));
  const offline=draft.members.filter(key=>!connected.has(key)).length;
  const form=page === "create";
  const message=error || (ready ? prefs.saveError : "");
  const footer=ready && form ? <View style={{padding:16,gap:8,backgroundColor:c.surface1}}>
    {!!message && !stale && <Text accessibilityRole="alert" style={{...TYPE.small,color:c.statusDanger}}>{message}</Text>}
    {stale && <Text accessibilityRole="alert" style={{...TYPE.small,color:c.statusWarning}}>Folders changed on this host. Cancel and reopen the form to use the latest version. Your draft is still here.</Text>}
    {!!(message || stale) && <Button theme={theme} label="Reload folders" disabled={saving} onPress={()=>{void prefs.reload();}}/>}
    <ReviewActions theme={theme}><Button theme={theme} label="Cancel" disabled={saving} onPress={cancel}/><Button theme={theme} label={draft.id?"Save folder":"Create folder"} primary busy={pending} disabled={saving || stale || !draft.name.trim()} onPress={()=>{void save();}}/></ReviewActions>
  </View> : undefined;
  return <FolderSheet open title={form ? draft.id ? "Edit folder" : "New folder" : "Chat folders"} busy={saving} onClose={close}
    icon={<Icon name={form ? "Folder" : "Folders"} size={18} color={c.foregroundMuted}/>}
    scrollable={!form} footer={footer} contentContainerStyle={{padding:0,gap:0}}
    colors={{surface:c.surface1,border:c.border,foreground:c.foreground}}>
    {!ready ? <View style={{padding:16,gap:12}}><Text accessibilityRole={prefs.status === "loading" ? undefined : "alert"} style={{...TYPE.secondary,color:c.foregroundMuted}}>{prefs.status === "loading" ? "Loading folders…" : prefs.error}</Text>
      {prefs.status !== "loading" && <Button theme={theme} label="Reload folders" onPress={()=>{void prefs.reload();}} />}</View> : !form ? <View style={{padding:16,gap:12}}>
      <Text style={{...TYPE.secondary,color:c.foregroundMuted}}>Open a saved folder or edit its workspace membership.</Text>
      <View style={{borderWidth:1,borderColor:c.border,borderRadius:10,overflow:"hidden"}}>
        <FolderRow theme={theme} name="All chats" hint="Every workspace" icon="MessagesSquare" selected={!selected} disabled={saving} label="Show all chats" onPress={()=>{show("");close();}}/>
        {folders.map(folder=><View key={folder.id} style={{flexDirection:"row",alignItems:"center",borderTopWidth:1,borderColor:c.border}}>
          <View style={{flex:1,minWidth:0}}><FolderRow theme={theme} name={folder.name} hint={`${folder.workspaces.length} ${folder.workspaces.length === 1 ? "workspace" : "workspaces"}`} icon="Folder" selected={selected === folder.id} disabled={saving} label={`Open folder ${folder.name}`} onPress={()=>{show(folder.id);close();}}/></View>
          <Pressable accessibilityRole="button" accessibilityLabel={`Edit folder ${folder.name}`} disabled={saving} accessibilityState={{disabled:saving}}
            {...spaceKey(()=>edit(folder),saving)} onPress={()=>edit(folder)} style={({pressed})=>({width:44,minHeight:44,alignItems:"center",justifyContent:"center",backgroundColor:pressed?c.surface2:"transparent"})}>
            <Icon name="Pencil" size={16} color={c.foregroundMuted}/>
          </Pressable>
        </View>)}
      </View>
      {!folders.length && <Text style={{...TYPE.secondary,color:c.foregroundMuted}}>No saved folders yet. Create one to keep related workspaces together.</Text>}
      <Button theme={theme} label="Start new folder" icon="FolderPlus" onPress={()=>edit()} disabled={saving}/>
      {!!prefs.saveError && <Text accessibilityRole="alert" style={{...TYPE.small,color:c.statusDanger}}>{prefs.saveError}</Text>}
      <Button theme={theme} label="Reload folders" disabled={saving} onPress={()=>{void prefs.reload();}}/>
    </View> : <View style={{minHeight:0,maxHeight:Math.max(96,Math.min(440,height-320)),flexShrink:1}}>
      <ScrollView keyboardShouldPersistTaps="handled" accessibilityLabel="Folder details and workspaces" style={{minHeight:0,flexShrink:1}} contentContainerStyle={{padding:16,gap:12}}>
        <Text style={{...TYPE.secondary,color:c.foregroundMuted}}>Organize existing workspaces on this host. Parent rows stay visible for context.</Text>
        <View style={{gap:6}}><Text style={{...TYPE.control,color:c.foreground}}>Folder name</Text>
          <TextInput accessibilityLabel="Folder name" placeholder="e.g. Reviews" placeholderTextColor={c.foregroundMuted} value={draft.name} onChangeText={name=>{setDraft(previous=>({...previous,name}));setError("");}} editable={!saving} maxLength={60} style={input} returnKeyType="done" onSubmitEditing={()=>{void save();}}/>
        </View>
        <View style={{gap:6}}><Text style={{...TYPE.control,color:c.foreground}}>Workspaces · {draft.members.length} selected</Text>
          <TextInput accessibilityLabel="Find workspaces for folder" placeholder="Search workspace, project or host" placeholderTextColor={c.foregroundMuted} value={query} onChangeText={search} editable={!saving} style={input}/>
        </View>
        <View style={{borderWidth:1,borderColor:c.border,borderRadius:10,overflow:"hidden"}}>
          {matches.map((item,index)=>{
            const checked=draft.members.includes(item.workspace.key);
            const toggle=()=>setMembers(item.workspace.key);
            return <Pressable key={item.key} accessibilityRole="checkbox" accessibilityLabel={[item.workspaceName,item.project.name,item.hostLabel].filter(Boolean).join(", ")} accessibilityState={{checked,disabled:saving}} disabled={saving} {...spaceKey(toggle,saving)}
              onPress={toggle} style={({pressed})=>({minHeight:48,flexDirection:"row",alignItems:"center",gap:10,paddingHorizontal:12,paddingVertical:8,borderTopWidth:index?1:0,borderColor:c.border,backgroundColor:pressed?c.surface2:"transparent"})}>
              <Icon name={checked?"SquareCheck":"Square"} size={18} color={checked?c.accent:c.foregroundMuted}/>
              <View style={{flex:1,minWidth:0}}><Text numberOfLines={1} style={{...TYPE.control,color:c.foreground}}>{item.workspaceName}</Text>
                <Text numberOfLines={1} style={{...TYPE.small,color:c.foregroundMuted}}>{[item.project.name,item.hostLabel || item.workspace.hostId].filter(Boolean).join(" · ")}</Text>
              </View>
            </Pressable>;
          })}
          {!matches.length && <Text style={{...TYPE.secondary,color:c.foregroundMuted,padding:12}}>{workspaces.length ? "No matching workspaces. Try another name, project or host." : "No connected workspaces. You can save an empty folder."}</Text>}
        </View>
        {!!offline && <Text style={{...TYPE.small,color:c.foregroundMuted}}>{offline} saved {offline === 1 ? "workspace is" : "workspaces are"} currently unavailable. Membership is preserved.</Text>}
      </ScrollView>
    </View>}
  </FolderSheet>;
  function setMembers(key:string){if(saving)return;setDraft(previous=>({...previous,members:previous.members.includes(key)?previous.members.filter(member=>member!==key):[...previous.members,key]}));}
}
function spaceKey(activate:()=>void,disabled:boolean){
  return Platform.OS === "web" ? {onKeyDown:(event:{key:string;repeat?:boolean;preventDefault():void})=>{
    if(event.key === " " || event.key === "Spacebar"){event.preventDefault();if(!disabled&&!event.repeat)activate();}
  }} : {};
}
function FolderRow({theme,name,hint,icon,selected,disabled,label,onPress}:{theme:PluginTheme;name:string;hint:string;icon:string;selected:boolean;disabled:boolean;label:string;onPress():void}){
  const c=theme.colors;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected,disabled}} disabled={disabled} {...spaceKey(onPress,disabled)} onPress={onPress}
    style={({pressed})=>({minHeight:52,paddingHorizontal:12,paddingVertical:8,flexDirection:"row",alignItems:"center",gap:10,backgroundColor:pressed?c.surface2:"transparent"})}>
    <Icon name={icon} size={17} color={c.foregroundMuted}/><View style={{flex:1,minWidth:0}}><Text numberOfLines={1} style={{...TYPE.control,color:c.foreground}}>{name}</Text><Text numberOfLines={1} style={{...TYPE.small,color:c.foregroundMuted}}>{hint}</Text></View>
    <Icon name={selected?"Check":"ChevronRight"} size={16} color={selected?c.accent:c.foregroundMuted}/>
  </Pressable>;
}
