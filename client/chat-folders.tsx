import { useRef, useState } from "react";
import { Pressable, Text, View, TextInput as NativeTextInput } from "react-native";
import * as HostUI from "@getpaseo/plugin/client/ui";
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

export function ChatFolderSheet({theme,prefs,directory,activeWorkspace,selected,show,close}: {
  theme:PluginTheme; prefs:SettingsState<typeof chatFolders.schema>; directory:Directory; activeWorkspace?:string;
  selected:string; show(id:string):void; close():void;
}) {
  const c=theme.colors, folders=prefs.status === "ready" ? prefs.values.folders ?? [] : [];
  const initial=folders.find(f=>f.id===selected);
  const [editing,edit]=useState(initial?.id), [name,setName]=useState(initial?.name ?? ""), [query,search]=useState("");
  const [members,setMembers]=useState<readonly string[]>(initial?.workspaces ?? (activeWorkspace ? [activeWorkspace] : []));
  const [error,setError]=useState(""), [pending,setPending]=useState(false); const busy=useRef(false);
  const saving=pending || prefs.saving;
  async function save() {
    if (busy.current || prefs.status !== "ready" || prefs.saving) return;
    const invalid=folderNameError(name,folders,editing); if(invalid){setError(invalid);return;}
    busy.current=true;setPending(true);setError("");
    const folder={id:editing ?? `folder-${Date.now()}-${Math.random().toString(36).slice(2,8)}`,name:name.trim(),workspaces:[...members]};
    try {
      const next=editing ? folders.map(f=>f.id===editing ? folder : f) : [...folders,folder];
      if (!await prefs.save({folders:next},prefs.revision)) {setError("Couldn’t save the folder. Reload preferences and try again.");return;}
      show(folder.id);close();
    } catch {setError("Couldn’t save the folder. Your changes are still here.");}
    finally {busy.current=false;setPending(false);}
  }
  const input={minHeight:44,borderWidth:1,borderColor:c.border,borderRadius:10,paddingHorizontal:12,fontSize:14,color:c.foreground,backgroundColor:c.surface0} as const;
  return <Sheet open title="Chat folders" busy={saving} onClose={close} colors={{surface:c.surface1,border:c.border,foreground:c.foreground}}>
    <Text style={{color:c.foregroundMuted,fontSize:13,lineHeight:19}}>Organize existing workspaces on this host. Parent rows stay visible for context.</Text>
    {prefs.status !== "ready" ? <><Text accessibilityRole="alert" style={{color:c.foregroundMuted}}>{prefs.status === "loading" ? "Loading folders…" : prefs.error}</Text>
      {prefs.status !== "loading" && <Button theme={theme} label="Reload folders" onPress={()=>{void prefs.reload();}} />}</> : <>
      <Button theme={theme} label="Show all chats" onPress={()=>{show("");close();}} disabled={saving}/>
      {folders.map(folder=><View key={folder.id} style={{flexDirection:"row",alignItems:"center",gap:8}}>
        <View style={{flex:1,minWidth:0}}><Button theme={theme} label={`Open folder ${folder.name}`} onPress={()=>{show(folder.id);close();}} disabled={saving}/></View>
        <Button theme={theme} label={`Edit folder ${folder.name}`} icon="Pencil" onPress={()=>{edit(folder.id);setName(folder.name);setMembers(folder.workspaces);setError("");}} disabled={saving}/>
      </View>)}
      <Button theme={theme} label="Start new folder" icon="FolderPlus" onPress={()=>{edit(undefined);setName("");setMembers(activeWorkspace?[activeWorkspace]:[]);setError("");}} disabled={saving}/>
      <Text style={{color:c.foreground,fontWeight:"600"}}>{editing ? "Edit folder" : "Create folder"}</Text>
      <TextInput accessibilityLabel="Folder name" placeholder="Folder name" placeholderTextColor={c.foregroundMuted} value={name} onChangeText={setName} editable={!saving} maxLength={60} style={input} returnKeyType="done" onSubmitEditing={()=>{void save();}}/>
      <Text style={{color:c.foregroundMuted,fontSize:12}}>Choose workspaces ({members.length} selected)</Text>
      <TextInput accessibilityLabel="Find workspaces for folder" placeholder="Find a workspace" placeholderTextColor={c.foregroundMuted} value={query} onChangeText={search} style={input}/>
      {[...directory.workspaceItems.values()].filter(item=>`${item.workspaceName} ${item.project.name} ${item.hostLabel ?? ""} ${item.workspace.hostId}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(item=>{
        const checked=members.includes(item.workspace.key);
        return <Pressable key={item.key} accessibilityRole="checkbox" accessibilityLabel={[item.workspaceName, item.project.name, item.hostLabel].filter(Boolean).join(", ")} accessibilityState={{checked,disabled:saving}} disabled={saving}
          onPress={()=>setMembers(previous=>checked?previous.filter(key=>key!==item.workspace.key):[...previous,item.workspace.key])}
          style={{minHeight:44,flexDirection:"row",alignItems:"center",gap:10,paddingVertical:6}}>
          <Text style={{color:checked?c.accent:c.foregroundMuted,fontSize:18}}>{checked?"☑":"☐"}</Text><Text numberOfLines={1} style={{flex:1,color:c.foreground,fontSize:13}}>{[item.workspaceName, item.hostLabel].filter(Boolean).join(" · ")}</Text>
        </Pressable>;
      })}
      {!directory.workspaceItems.size && <Text style={{color:c.foregroundMuted}}>No connected workspaces. You can create an empty folder now.</Text>}
      {!!(error || (prefs.status === "ready" && prefs.saveError)) && <Text accessibilityRole="alert" style={{color:c.statusDanger}}>{error || (prefs.status === "ready" && prefs.saveError)}</Text>}
      {!!(error || prefs.saveError) && <Button theme={theme} label="Reload folders" disabled={saving} onPress={()=>{void prefs.reload();}}/>}
      <ReviewActions theme={theme}><Button theme={theme} label="Cancel" disabled={saving} onPress={close}/><Button theme={theme} label={editing?"Save folder":"Create folder"} primary disabled={saving || !name.trim()} onPress={()=>{void save();}}/></ReviewActions>
    </>}
  </Sheet>;
}
