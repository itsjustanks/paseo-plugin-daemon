import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { projectActionInspect } from "../../shared/project-file-actions";
import { hiddenPath, navigationPath } from "./path-navigation-state";
import { ExplorerAction } from "./chrome";

export function PathNavigation({ theme, projectId, root, projectName, selected, active, compact, showHidden, setShowHidden, navigate }: {
  theme: PluginTheme; projectId: string; root: string; projectName: string; selected: string; active: string | null; compact: boolean;
  showHidden: boolean; setShowHidden(value: boolean): void; navigate(path: string, kind: "file" | "folder", revealOnly?: boolean): void;
}) {
  const inspect = useRpc(projectActionInspect);
  const [editing,setEditing]=useState(false), [draft,setDraft]=useState(""), [error,setError]=useState(""), [busy,setBusy]=useState(false);
  const inFlight=useRef(false), alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
  async function go(raw: string, revealOnly = false) {
    if(inFlight.current)return;
    setError("");
    let path: string;
    try { path=navigationPath(raw); } catch(e) {setError((e as Error).message);return;}
    inFlight.current=true;setBusy(true);
    try {
      const kind=path ? (await inspect({projectId,root,path})).kind : "folder";
      if (!alive.current)return;
      if(hiddenPath(path))setShowHidden(true);
      navigate(path,kind,revealOnly);setEditing(false);
    } catch {if(alive.current)setError("Couldn’t open that path. Check that it exists inside this project and is not a link.");}
    finally {inFlight.current=false;if(alive.current)setBusy(false);}
  }
  const crumbs=[{path:"",name:projectName},...selected.split("/").filter(Boolean).map((name,i,parts)=>({name,path:parts.slice(0,i+1).join("/")}))];
  return <View style={{borderBottomWidth:1,borderColor:theme.colors.border,paddingHorizontal:8,gap:4}}>
    {editing ? <>
      <TextInput autoFocus accessibilityLabel="Project-relative path" placeholder="src/example.ts" value={draft} onChangeText={setDraft} editable={!busy} onSubmitEditing={()=>void go(draft)}
        autoCorrect={false} autoCapitalize="none" maxLength={4096} style={{minHeight:44,color:theme.colors.foreground,borderWidth:1,borderColor:theme.colors.border,paddingHorizontal:8}}
        {...{onKeyPress:(e:any)=>{if(e.nativeEvent.key==="Escape"&&!busy){setEditing(false);setError("");}}}} />
      <View style={{flexDirection:"row"}}><ExplorerAction theme={theme} compact={compact} label="Go to path" busy={busy} onPress={()=>void go(draft)}/><ExplorerAction theme={theme} compact={compact} label="Cancel path" disabled={busy} onPress={()=>{setEditing(false);setError("");}}/></View>
    </> : <>
      <ScrollView horizontal accessibilityLabel="Project breadcrumbs" contentContainerStyle={{alignItems:"center"}}>
        {crumbs.map((crumb,i)=><View key={crumb.path} style={{flexDirection:"row",alignItems:"center"}}>{i>0&&<Text style={{color:theme.colors.foregroundMuted}}>/</Text>}<Pressable accessibilityRole="button" accessibilityLabel={`Go to ${crumb.path || "project root"}`} onPress={()=>void go(crumb.path)} {...{onKeyDown:(e:any)=>{if(e.key===" "){e.preventDefault();void go(crumb.path);}}}} style={{minHeight:compact?44:28,paddingHorizontal:8,justifyContent:"center"}}><Text style={{color:theme.colors.foreground,fontSize:12}}>{crumb.name}</Text></Pressable></View>)}
      </ScrollView>
      <View style={{flexDirection:"row",flexWrap:"wrap"}}>
        <ExplorerAction theme={theme} compact={compact} label="Edit path" icon="FolderInput" onPress={()=>{setDraft(selected);setError("");setEditing(true);}}/>
        <ExplorerAction theme={theme} compact={compact} label="Reveal active file" icon="LocateFixed" disabled={!active||busy} onPress={()=>active&&void go(active,true)}/>
        <Pressable accessibilityRole="switch" accessibilityLabel="Show hidden files" accessibilityState={{checked:showHidden}} aria-checked={showHidden}
          onPress={()=>setShowHidden(!showHidden)} {...{onKeyDown:(e:any)=>{if(e.key===" "){e.preventDefault();setShowHidden(!showHidden);}}}}
          style={{minHeight:44,paddingHorizontal:8,justifyContent:"center"}}><Text style={{color:theme.colors.foregroundMuted,fontSize:12}}>{showHidden ? "Hide hidden" : "Show hidden"}</Text></Pressable>
      </View>
    </>}
    {!!error&&<Text accessibilityRole="alert" style={{color:theme.colors.statusDanger,fontSize:12}}>{error}</Text>}
  </View>;
}
