import { PathNavigation } from "./explorer/path-navigation";
import { hiddenPath } from "./explorer/path-navigation-state";
import { TYPE } from "./design";
import { tabActivation } from "./tab-activation";
import { useDefaultReadme } from "./explorer/default-readme";
import {FileActionDialog,useProjectFileActions} from "./explorer/file-actions";
import {actionBlocked,relocateExplorer,relocatePath} from "./explorer/file-actions-state";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRpc } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { projectSearch, type BrowserProject } from "../shared/project-browser";
import { HostIcon, Meta, SPACE } from "./kit";
import { ProjectRetry } from "./project-row";
import { ProjectFolderForm } from "./project-folder-form";
import { useOptionalPaseo } from "./ask";
import { listConnectorWorkspaces } from "./workspace-tree";
import { ExplorerAction as Button } from "./explorer/chrome";
import { Sheet } from "./feedback";
import { DirectoryTools } from "./explorer/directory-tools";
import type { DirectoryEntry, DirectorySort } from "../shared/project-directory";
import { ExplorerBranch, moveTreeFocus } from "./explorer/tree";
import { NativeProjectFiles } from "./explorer/native-files";
import { ExplorerEditor } from "./explorer/editor";
import { closeFile, fileIcon, fileName, filesKey, openFile, recall, remember, ancestors, parentPath } from "./explorer/state";

type Props = { theme: PluginTheme; project: BrowserProject; hostId: string; navigateWorkspace?(workspaceId: string): void; openPanel?(workspaceId: string, panelId: string, path?: string): void };
// Remount on host/project/root changes. No old file, folder or draft crosses project scope.
export function ProjectFiles(props: Props) {
  return <ProjectExplorer key={JSON.stringify([props.hostId, props.project.id, props.project.root])} {...props} />;
}
function ProjectExplorer({ theme, project, hostId, openPanel, navigateWorkspace }: Props) {
  const base = filesKey(hostId, project.id, project.root), scope = JSON.stringify(base);
  const [state, setState] = useState(() => recall(scope));
  const editorKeys = useRef(new Map<string, number>());
  const nextEditorKey = useRef(0);
  const editorKey = (path: string) => {
    const existing = editorKeys.current.get(path);
    if (existing !== undefined) return existing;
    const key = nextEditorKey.current++;
    editorKeys.current.set(path, key);
    return key;
  };
  useEffect(() => {
    for (const path of editorKeys.current.keys()) {
      if (!state.tabs.includes(path)) editorKeys.current.delete(path);
    }
  }, [state.tabs]);
  const [properties,setProperties]=useState<{path:string;entry:DirectoryEntry}|null>(null);
  const [showHidden,setShowHidden]=useState(true);
  const [status, setStatus] = useState<Record<string, { dirty: boolean; busy: boolean }>>({});
  const [closing, setClosing] = useState<string | null>(null);
  const [sort,setSort]=useState<DirectorySort>("name"),[descending,setDescending]=useState(false),[sorting,setSorting]=useState(false);
  const [newFile, setNewFile] = useState<string | null>(null);
  const onStatus = useCallback((path: string, dirty: boolean, busy: boolean) => {
    setStatus(previous => previous[path]?.dirty === dirty && previous[path]?.busy === busy ? previous : { ...previous, [path]: { dirty, busy } });
  }, []);
  const [input, setInput] = useState(""), [query, setQuery] = useState(""), [notice, setNotice] = useState("");
  const [wide, setWide] = useState(false), [showEditor, setShowEditor] = useState(false);
  const [creating, setCreating] = useState<{ path: string; kind: "file" | "folder" } | null>(null), [reveal, setReveal] = useState<string | null>(state.active);
  const search = useRpc(projectSearch), cache = useQueryClient(), api = useOptionalPaseo();
  useEffect(() => { remember(scope, state); }, [scope, state]);
  useEffect(() => { const timer = setTimeout(() => setQuery(input.trim()), 220); return () => clearTimeout(timer); }, [input]);
  const matches = useQuery({ queryKey: [...base, "search", query], queryFn: () => search({ projectId: project.id, query }), enabled: !!query });
  const workspaces = useQuery({ queryKey: ["daemon-link", hostId, "connector-workspaces"], queryFn: () => listConnectorWorkspaces(api!), enabled: !!api && (!!openPanel || !!navigateWorkspace) });
  const workspace = workspaces.data?.find(row => row.projectId === project.id && row.directory === project.root);
  function open(path: string) {
    setState(previous => openFile(previous, path)); setReveal(path); setShowEditor(true); setInput(""); setQuery("");
  }
  function launch(path: string) {
    if (!workspace || !openPanel) return;
    try { openPanel(workspace.id, "paseo/file", `${project.root.replace(/\/$/, "")}/${path}`); }
    catch (e) { setNotice(e instanceof Error ? e.message : "This panel is unavailable on the current host."); }
  }
  useDefaultReadme(wide, project.id, base, state, setState);
  const actions=useProjectFileActions({projectId:project.id,root:project.root,hostId,
    blocked:path=>actionBlocked(Object.fromEntries(Object.entries(status).filter(([file])=>state.tabs.includes(file))),path),changed:(source,destination)=>{
      editorKeys.current=new Map([...editorKeys.current].map(([path,key])=>[relocatePath(path,source,destination),key]));
      setState(previous=>relocateExplorer(previous,source,destination));setReveal(destination);setNotice(`Moved ${source} to ${destination}`);
      setStatus(previous=>Object.fromEntries(Object.entries(previous).filter(([path])=>path!==source&&!path.startsWith(source+"/"))));
      void cache.invalidateQueries({queryKey:base});
    }});
  const editorVisible = wide || (showEditor && !!state.active);
  return <View onLayout={event => setWide(event.nativeEvent.layout.width >= 760)} testID="project-files" style={{ flex: 1, minHeight: 0, gap: 0 }}>
    {!!notice && <Text selectable accessibilityLiveRegion="polite" style={{ fontSize: 12, color: theme.colors.foreground }}>{notice}</Text>}
    <View style={{ flex: 1, minHeight: 0, flexDirection: wide ? "row" : "column" }}>
      <View style={{ display: !wide && editorVisible ? "none" : "flex", width: wide ? 280 : "100%", flex: wide ? undefined : 1, minHeight: 0,
        borderRightWidth: wide ? 1 : 0, borderColor: theme.colors.border, backgroundColor: theme.colors.surface1, paddingRight: 0, gap: 0 }}>
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 8 }}>
          <Text style={{ flex: 1, fontSize: 11, fontWeight: "600", letterSpacing: 1, color: theme.colors.foregroundMuted }}>EXPLORER</Text>
          <View style={{ flexDirection: "row", gap: 4 }}>
          <Button theme={theme} compact={!wide} iconOnly label="New file" icon="FilePlus" onPress={() => setCreating({ path: state.selected, kind: "file" })} />
          <Button theme={theme} compact={!wide} iconOnly label="New folder" icon="FolderPlus" onPress={() => setCreating({ path: state.selected, kind: "folder" })} />
          <Button theme={theme} compact={!wide} iconOnly label="Sort and folder sizes" icon="ArrowDownWideNarrow" onPress={()=>setSorting(!sorting)} />
          <Button theme={theme} compact={!wide} iconOnly label="Refresh files" icon="RefreshCw" onPress={()=>void cache.invalidateQueries({queryKey:[...base,"tree"]})} />
          </View>
          {workspace && navigateWorkspace && <NativeProjectFiles theme={theme} workspaceId={workspace.id}
            reveal={state.active ?? state.selected} navigate={() => navigateWorkspace(workspace.id)} report={setNotice} />}
        </View>
        <PathNavigation theme={theme} projectId={project.id} root={project.root} projectName={project.name} selected={state.selected} active={state.active} compact={!wide}
          showHidden={showHidden} setShowHidden={setShowHidden} navigate={(path,kind,revealOnly)=>{
            setInput("");setQuery("");setReveal(path);
            if(kind==="file"&&!revealOnly)open(path);
            else if(kind==="file"){setShowEditor(false);setState(previous=>({...previous,selected:parentPath(path),expanded:[...new Set([...previous.expanded,...ancestors(path)])]}));}
            else {setShowEditor(false);setState(previous=>({...previous,selected:path,expanded:[...new Set([...previous.expanded,...ancestors(path),path])]}));}
          }} />
        {sorting && <DirectoryTools key={state.selected} theme={theme} compact={!wide} projectId={project.id} path={state.selected} base={base} sort={sort} descending={descending} change={(value,direction)=>{setSort(value);setDescending(direction);}} />}
        <TextInput value={input} onChangeText={setInput} accessibilityLabel="Search project files" placeholder="Search files…"
          autoCapitalize="none" autoCorrect={false} maxLength={256} placeholderTextColor={theme.colors.foregroundMuted}
          style={{ minHeight: wide ? 28 : 36, color: theme.colors.foreground, borderBottomWidth: 1, borderColor: theme.colors.border, paddingHorizontal: 8, fontSize: 12 }} />
        {creating !== null && <View style={{ gap: SPACE.sm }}>
          <Meta theme={theme}>New {creating.kind} in {creating.path || project.name}</Meta>
          <ProjectFolderForm key={`${creating.kind}:${creating.path}`} kind={creating.kind} theme={theme} projectId={project.id} parent={creating.path} close={() => setCreating(null)} created={path => {
            setCreating(null); setNotice("Created " + path); setReveal(path);
            if (creating.kind === "file") { setNewFile(path); open(path); void cache.invalidateQueries({ queryKey: base }); return; }
            setState(previous => ({ ...previous, selected: path, expanded: [...new Set([...previous.expanded, ...ancestors(path), path])] }));
            void cache.invalidateQueries({ queryKey: base });
          }} />
        </View>}
        <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }}>
          {input.trim() ? <View>
            {matches.isError ? <ProjectRetry theme={theme} label="File search failed." retry={() => void matches.refetch()} /> :
              input.trim() !== query || matches.isPending ? <Meta theme={theme}>Searching…</Meta> : <>
                {matches.data?.paths.filter(path=>showHidden||!hiddenPath(path)).map(path => <Pressable key={path} accessibilityRole="button" accessibilityLabel={`Open ${path}`} onPress={() => open(path)} style={{ paddingVertical: 10 }}>
                  <Text style={{ color: theme.colors.foreground, fontSize: 13 }}>{path}</Text>
                </Pressable>)}
                {!matches.data?.paths.filter(path=>showHidden||!hiddenPath(path)).length && <Meta theme={theme}>No matching files</Meta>}
                {matches.data?.partial && <Meta theme={theme}>Partial results. Refine the file name or path.</Meta>}
              </>}
          </View> : <View role="tree" accessibilityLabel={`${project.name} files`}>
            <Pressable {...{ onKeyDown: (event: any) => {
              moveTreeFocus(event);
              if ([" ", "Enter", "ArrowLeft", "ArrowRight"].includes(event.key)) {
                event.preventDefault(); setReveal(null);
                setState(previous => ({ ...previous, selected: "", expanded: event.key === "ArrowRight" ? [...new Set(["", ...previous.expanded])] : event.key === "ArrowLeft" || previous.expanded.includes("") ? previous.expanded.filter(path => path !== "") : ["", ...previous.expanded] }));
              }
            } }} role="treeitem" accessibilityLabel={`Project root ${project.name}`} accessibilityState={{ selected: state.selected === "", expanded: state.expanded.includes("") }}
              onPress={() => { setReveal(null); setState(previous => ({ ...previous, selected: "", expanded: previous.expanded.includes("") ? previous.expanded.filter(path => path !== "") : ["", ...previous.expanded] })); }}
              style={{ minHeight: wide ? 26 : 36, paddingHorizontal: 8, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: state.selected === "" ? theme.colors.surface2 : "transparent" }}>
              {HostIcon && <HostIcon name={state.expanded.includes("") ? "ChevronDown" : "ChevronRight"} size={14} color={theme.colors.foregroundMuted} />}
              <Text numberOfLines={1} style={{ color: theme.colors.foreground, fontSize: 13, fontWeight: "600" }}>{project.name}</Text>
            </Pressable>
            {state.expanded.includes("") && <ExplorerBranch properties={(path,entry)=>setProperties({path,entry})} showHidden={showHidden} actions={actions.controls} theme={theme} projectId={project.id} base={base} sort={sort} descending={descending} path="" depth={0} compact={!wide}
              expanded={state.expanded} selected={state.selected} active={state.active} reveal={reveal} open={open}
              select={path => setState(previous => ({ ...previous, selected: path }))}
              toggle={path => { setReveal(null); setState(previous => ({ ...previous, expanded: previous.expanded.includes(path) ? previous.expanded.filter(item => item !== path) : [...previous.expanded, path] })); }} />}
          </View>}
        </ScrollView>
      </View>
      <View pointerEvents={actions.controls.pending ? "none" : "auto"} accessibilityElementsHidden={actions.controls.pending} style={{ display: editorVisible ? "flex" : "none", flex: 1, minWidth: 0, minHeight: 0, paddingLeft: 0, gap: 0 }}>
        {!wide && <Button theme={theme} compact label="Back to Explorer" icon="ArrowLeft" onPress={() => setShowEditor(false)} />}
        {state.tabs.length > 0 && <ScrollView horizontal role="tablist" accessibilityLabel="Open files" style={{ flexGrow: 0, borderBottomWidth: 1, borderColor: theme.colors.border }} contentContainerStyle={{ alignItems: "center" }}>
          {state.tabs.map(path => <View key={path} style={{ flexDirection: "row", alignItems: "center", borderBottomWidth: 2, borderColor: state.active === path ? theme.colors.accent : "transparent", backgroundColor: state.active === path ? theme.colors.surface1 : "transparent" }}>
            <Pressable accessibilityRole="tab" accessibilityLabel={path}
              accessibilityHint={status[path]?.dirty ? "Unsaved changes" : undefined}
              accessibilityState={{ selected: state.active === path }} aria-selected={state.active === path}
              {...tabActivation(() => open(path), event => {
                if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                event.preventDefault();
                const index = state.tabs.indexOf(path), last = state.tabs.length - 1;
                const next = event.key === "Home" ? 0 : event.key === "End" ? last : (index + (event.key === "ArrowRight" ? 1 : last)) % state.tabs.length;
                open(state.tabs[next]);
                event.currentTarget?.closest?.('[role="tablist"]')?.querySelectorAll('[role="tab"]')[next]?.focus();
              })}
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: SPACE.xs, maxWidth: 210, minHeight: wide ? 32 : 44,
                paddingHorizontal: SPACE.sm, backgroundColor: pressed ? theme.colors.surface2 : "transparent" })}>
              {HostIcon && <HostIcon name={fileIcon(path)} size={14} color={theme.colors.foregroundMuted} />}
              <Text numberOfLines={1} ellipsizeMode="middle" style={{ ...TYPE.body, flexShrink: 1, color: theme.colors.foreground }}>{fileName(path)}</Text>
              {status[path]?.dirty && <Text style={{ ...TYPE.body, color: theme.colors.accent }}>•</Text>}
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Close ${path}`} disabled={status[path]?.busy} onPress={() => { if (status[path]?.dirty) setClosing(path); else setState(previous => closeFile(previous, path)); }} style={{ padding: 8, minHeight: wide ? 32 : 44, minWidth: wide ? 28 : 44, justifyContent: "center" }}>
              {HostIcon ? <HostIcon name="X" size={14} color={theme.colors.foregroundMuted} /> : <Text style={{ color: theme.colors.foreground }}>×</Text>}
            </Pressable>
          </View>)}
        </ScrollView>}
        {state.tabs.map(path => <ExplorerEditor disabled={actions.controls.pending} key={editorKey(path)} theme={theme} projectId={project.id} path={path} base={base}
          compact={!wide} active={state.active === path} autoEdit={newFile === path} onStatus={onStatus} openNative={workspace && openPanel ? () => launch(path) : undefined}
          changed={(removed, backup) => { setNotice(removed ? `Removed ${path}${backup ? `. Recoverable copy: ${backup}` : ""}` : `Saved ${path}`); if (removed) setState(previous => closeFile(previous, path)); }} />)}
        {!state.active && <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: SPACE.sm }}>
          {HostIcon && <HostIcon name="Files" size={32} color={theme.colors.foregroundMuted} />}
          <Meta theme={theme}>Select a file to open it</Meta>
        </View>}
      </View>
    </View>
    {properties && <Sheet open title="Properties" onClose={()=>setProperties(null)} colors={{surface:theme.colors.surface1,border:theme.colors.border,foreground:theme.colors.foreground}}>
      <View style={{padding:SPACE.md,gap:SPACE.sm}}>
        <Text style={{color:theme.colors.foregroundMuted}}>Metadata from the directory listing. Refresh files to update.</Text>
        {[`Path: ${properties.path}`,`Type: ${properties.entry.kind}`,properties.entry.bytes!==undefined?`Size: ${properties.entry.bytes} bytes`:null,properties.entry.modified!==undefined?`Modified: ${new Date(properties.entry.modified).toLocaleString()}`:null,properties.entry.allocated!==undefined?`Allocated: ${properties.entry.allocated} bytes${properties.entry.sizePartial?" (partial lower bound)":""}`:null,properties.entry.measuredAt?`Measured: ${properties.entry.measuredAt}`:null].filter(Boolean).map(text=><Text key={text} selectable style={{color:theme.colors.foreground}}>{text}</Text>)}
        <Button theme={theme} label="Close properties" onPress={()=>setProperties(null)}/>
      </View>
    </Sheet>}
    <FileActionDialog theme={theme} actions={actions} />
    {closing && <Sheet open title="Discard unsaved changes?" onClose={() => setClosing(null)}
      colors={{ surface: theme.colors.surface0, border: theme.colors.border, foreground: theme.colors.foreground }}>
      <View style={{ padding: SPACE.md, gap: SPACE.sm }}>
        <Text style={{ color: theme.colors.foreground }}>{closing}</Text>
        <Button theme={theme} label="Keep editing" onPress={() => setClosing(null)} />
        <Button theme={theme} label="Discard and close" danger onPress={() => { setState(previous => closeFile(previous, closing)); setClosing(null); }} />
      </View>
    </Sheet>}
  </View>;
}
