import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { getPaseoClient, usePaseo, type PluginClientContext, type PluginButtonContentProps } from "@getpaseo/plugin/client";
import { providerChildren, renameChat, type ProviderChild, providerChildPresentation, sessionIdentity, sessionDetails, paseoCommands, type SessionIdentity } from "../shared/provider-subagents";
import { recommendedPlugins } from "../shared/recommendations";
import type { ChatItem } from "./chat-sidebar-model";
import { indexTree } from "./workspace-tree-model";
import { Icon } from "@getpaseo/plugin/client/react-native";
import { ChatContextMenu, type FocusTarget, type MenuAnchor } from "./chat-context-menu";
import { copyToClipboard, Sheet } from "./feedback";
import { chatIndent } from "./design";
import type { ViewProps } from "./sidebar-sdk";

type HostClient = Pick<PluginClientContext, "rpc"> & {
  workspaceLayout?(id: string): { open(target: { panelId: string; params: Record<string,string> }): unknown };
};
const clientsKey = Symbol.for("daemon-link.sidebar.host-clients");
const scope = globalThis as typeof globalThis & { [clientsKey]?: { clients: Map<string, HostClient>; listeners: Set<() => void> } };
const { clients, listeners } = scope[clientsKey] ??= { clients: new Map(), listeners: new Set() };
const announce = () => { for (const listener of listeners) listener(); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export function registerProviderNavigation(client: PluginClientContext) {
  const api = client as unknown as HostClient & { paseo?: { hosts?: { list(): Promise<{ self: { serverId: string } }> } } };
  let disposed = false, id: string | undefined;
  if (typeof api.rpc === "function" && api.paseo?.hosts) {
    void api.paseo.hosts.list().then(({ self }) => {
      if (!disposed && self.serverId) { id = self.serverId; clients.set(id, api); announce(); }
    }).catch(() => {});
  }
  return () => { disposed = true; if (id && clients.get(id) === api) { clients.delete(id); announce(); } };
}

export async function renameNativeChat(item: ChatItem, title: string) {
  const client = clients.get(item.ref.hostId);
  if (!client || item.workspace.hostId !== item.ref.hostId) throw Error("This chat’s host is unavailable.");
  await client.rpc(renameChat, {hostId:item.ref.hostId, workspaceId:item.workspace.id, agentId:item.ref.id, title});
}

export function sidebarHostClient(hostId: string) {
  return clients.get(hostId);
}

export function useSidebarHostClient(hostId: string) {
  return useSyncExternalStore(subscribe, () => sidebarHostClient(hostId), () => undefined);
}

export function useProviderNavigation(host: string) {
  return typeof useSidebarHostClient(host)?.workspaceLayout === "function";
}


export type SidebarDisplay = {showProvider?: boolean; showModel?: boolean};
export function useNativeSession(item: ChatItem | undefined, refreshKey: boolean) {
  const [state,setState]=useState<{key:string;info?:SessionIdentity;error?:string}>();
  useEffect(() => {
    if (!item) return;
    let active=true, unsubscribe: (()=>void) | undefined;
    const accept=(agent: Parameters<typeof sessionIdentity>[0] & {workspaceId?:string;archivedAt?:string|null}) => {
      if (active && agent.id === item.ref.id && agent.workspaceId === item.workspace.id && !agent.archivedAt) setState({key:item.key,info:sessionIdentity(agent)});
    };
    try {
      const handle=getPaseoClient(item.ref.hostId).agents.ref(item.ref.id);
      const current=handle.current(); if(current) accept(current);
      unsubscribe=handle.subscribe(update=>{if(update.kind === "upsert") accept(update.agent);});
      if (refreshKey || !current) void handle.refresh().then(result=>{if(result?.agent) accept(result.agent);}).catch(()=>{if(active)setState(previous=>({...previous,key:item.key,error:"Session details are unavailable on this host."}));});
    } catch { setState({key:item.key,error:"Session details are unavailable on this host."}); }
    return ()=>{active=false;unsubscribe?.();};
  },[item?.key,item?.workspace.id,refreshKey]);
  return state?.key === item?.key ? state : undefined;
}

export function SessionFields({info,colors,copy,error}: {info:SessionIdentity; colors:ViewProps["theme"]["colors"];copy(value:string):void;error?:string}) {
  const command=paseoCommands(info);
  const fields: [string,string|null][]=[["Paseo ID",info.paseoId],["Provider",info.provider],["Model",info.model],["Provider session ID",info.sessionId],
    ["Raw session ID",info.rawSessionId !== info.sessionId ? info.rawSessionId : null],["Native handle",info.nativeHandle],["Working directory",info.cwd],
    ["Provider resume command",info.resumeCommand],["Paseo attach command (on owning host)",command.attach],["Paseo import command (on owning host)",command.import]];
  return <View style={{gap:6}}>{fields.map(([label,value])=><View key={label}>
    <Text style={{color:colors.foregroundMuted,fontSize:12}}>{label}</Text>
    <Text selectable style={{color:colors.foreground,fontSize:13}}>{value ?? "Not supplied"}</Text>
    {value && <Pressable accessibilityRole="button" accessibilityLabel={"Copy "+label} onPress={()=>copy(value)} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:colors.accent}}>Copy</Text></Pressable>}
  </View>)}<Text style={{color:colors.foregroundMuted,fontSize:12}}>Run CLI commands on the owning host with the same Paseo daemon selected.</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="Copy all session details" onPress={()=>copy(sessionDetails(info))} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:colors.accent}}>Copy all session details</Text></Pressable>
    {!!error && <Text accessibilityRole="alert" style={{color:colors.statusDanger}}>{error}</Text>}
  </View>;
}
function CurrentSessionDetails(props: PluginButtonContentProps) {
  const paseo=usePaseo(), id=props.context === "agent" ? props.agentId : undefined;
  const [info,setInfo]=useState<SessionIdentity>(),[error,setError]=useState("");
  useEffect(()=>{
    if(!id) return;
    let active=true; const handle=paseo.agents.ref(id);
    const accept=(agent:Parameters<typeof sessionIdentity>[0])=>{if(active && agent.id===id)setInfo(sessionIdentity(agent));};
    const current=handle.current();if(current)accept(current);
    const unsubscribe=handle.subscribe(update=>{if(update.kind === "upsert")accept(update.agent);});
    void handle.refresh().then(result=>{if(result?.agent)accept(result.agent);}).catch(()=>{if(active)setError("Could not load session details.");});
    return ()=>{active=false;unsubscribe();};
  },[paseo,id]);
  return info ? <ScrollView style={{maxHeight:420}}><SessionFields info={info} colors={props.theme.colors} error={error} copy={value=>{void copyToClipboard(value).then(ok=>setError(ok ? "" : "Could not copy session details."));}} /></ScrollView>
    : <Text style={{color:props.theme.colors.foregroundMuted}}>{error || "Loading session details…"}</Text>;
}
/** Counterparts to the installed Session IDs pill, /session-ids, and Command Center action. */
export function registerSessionActions(client: PluginClientContext) {
  const cleanup: (()=>void)[]=[], pills=new Map<string,{remove():void}>(), lifetime=new AbortController();
  const copyAll=async ({agent,paseo}: {agent:{id:string};paseo:ReturnType<typeof usePaseo>})=>{
    const handle=paseo.agents.ref(agent.id),current=(await handle.refresh())?.agent ?? handle.current();
    if(!current || current.id!==agent.id)throw Error("Session details are unavailable.");
    if(!await copyToClipboard(sessionDetails(sessionIdentity(current))))throw Error("Could not copy session details.");
  };
  if(typeof client.addCommandCenterItem === "function") cleanup.push(client.addCommandCenterItem({id:"session-details",title:"Copy current session details",icon:"Fingerprint",context:"agent",onSelect:copyAll}));
  if(typeof client.addSlashCommand === "function") {
    const register=(name:string)=>cleanup.push(client.addSlashCommand({name,argumentHint:"",description:"Copy current Paseo and provider session details",context:"agent",onSubmit:copyAll}));
    register("session-ids");
    // One host-scoped inventory read at activation. The normalized catalog also
    // recognizes registry installations using a custom runtime ID. Fail closed.
    if(typeof client.rpc === "function") void client.rpc(recommendedPlugins,{}).then(rows=>{
      const standalone=rows.find(row=>row.id === "session-ids");
      if(!lifetime.signal.aborted && standalone && (standalone.state === "available" || standalone.state === "disabled")) register("ids");
    }).catch(()=>{});
  }
  if(typeof client.addComposerPill === "function") {
    const clear=()=>{for(const pill of pills.values())pill.remove();pills.clear();};
    const register=(agent:{id:string;workspaceId?:string|null})=>{
      if(lifetime.signal.aborted || !agent.workspaceId)return;
      pills.get(agent.id)?.remove();pills.set(agent.id,client.addComposerPill({id:"session-details",workspaceId:agent.workspaceId,agentId:agent.id,
        button:{title:"Session details",icon:"Fingerprint",label:"IDs",behavior:{kind:"popover",Content:CurrentSessionDetails}}}));
    };
    void client.paseo.agents.list({subscribe:{},signal:lifetime.signal}).then(({subscription})=>{
      if(lifetime.signal.aborted)return;
      subscription?.subscribe({snapshot:({entries})=>{clear();for(const {agent} of entries)register(agent);},update:message=>{
        if(message.type!=="agent_update")return;
        const update=message.payload;if(update.kind==="upsert")register(update.agent);else {pills.get(update.agentId)?.remove();pills.delete(update.agentId);}
      }});
    }).catch(()=>{});
    cleanup.push(clear);
  }
  return ()=>{lifetime.abort();for(const remove of cleanup)remove();};
}

export function providerRows(children: readonly ProviderChild[]) {
  const entries = new Map(children.map(child => [child.id, { ...child, key: child.id }]));
  const tree = indexTree(entries);
  const rows: { child: ProviderChild; depth: number }[] = [];
  const stack = (tree.get(null) ?? []).map(child => ({ child, depth: 0 })).reverse();
  while (stack.length) {
    const next = stack.pop()!;
    rows.push(next);
    const descendants = tree.get(next.child.id) ?? [];
    for (let i = descendants.length - 1; i >= 0; i--) stack.push({ child: descendants[i], depth: next.depth + 1 });
  }
  return rows;
}

export function ProviderChildren({ item, view, depth, onCount, display }: { display?: SidebarDisplay; item: ChatItem; view: ViewProps; depth: number; onCount?(direct: number): void }) {
  const api = clients.get(item.ref.hostId);
  const [menu, setMenu] = useState<{child: ProviderChild; point: MenuAnchor; source?: FocusTarget}>();
  const [details,setDetails]=useState<ProviderChild>();
  const triggers = useRef(new Map<string, FocusTarget>());
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  const [problem, setProblem] = useState("");
  const result = useQuery({ queryKey: ["superpowers-provider-subagents", item.ref.hostId, item.workspace.id, item.ref.id],
    queryFn: async () => {
      if (!api) throw new Error("Host unavailable.");
      return (await api.rpc(providerChildren, { hostId: item.ref.hostId, agentId: item.ref.id, workspaceId: item.workspace.id })).children;
    }, staleTime: 30_000, retry: false });
  const rows = useMemo(() => result.data ? providerRows(result.data) : undefined, [result.data]);
  useEffect(() => {
    if (rows) onCount?.(rows.filter(row => row.depth === 0).length);
  }, [rows, onCount]);
  const { colors } = view.theme;
  if (result.isError) return <Pressable accessibilityRole="button" onPress={() => void result.refetch()} style={{ padding: 12 }}>
    <Text style={{ color: colors.foregroundMuted }}>Retry loading subagents</Text></Pressable>;
  if (!rows?.length) return <Text style={{ fontSize: 12, color: colors.foregroundMuted, padding: 8 }}>
    {result.isPending ? "Loading subagents…" : "No provider subagents"}</Text>;
  const childCounts = new Map<string, number>();
  for (const {child, depth: level} of rows) {
    if (level && child.parent) childCounts.set(child.parent, (childCounts.get(child.parent) ?? 0) + 1);
  }
  function showActions(child: ProviderChild, point?: MenuAnchor, suffix = "row") {
    const source = triggers.current.get(child.id + ":" + suffix);
    const show = (anchor: MenuAnchor) => { setProblem(""); setMenu({child, point: anchor, source}); };
    if (point) show(point);
    else if (source?.measureInWindow) source.measureInWindow((x, y, width, height) => show({x, y, width, height}));
    else show({x: 12, y: 12});
  }
  function closeActions() {
    const source = menu?.source;
    setMenu(undefined);
    setTimeout(() => source?.focus?.(), 0);
  }
  function openChild(child: ProviderChild) {
    try {
      if (!api?.workspaceLayout) throw new Error();
      view.navigation.openWorkspace(item.workspace);
      api.workspaceLayout(item.workspace.id).open({panelId: "paseo/subagent", params: {parentAgentId: item.ref.id, subagentId: child.id}});
      setProblem("");
    } catch { setProblem("Could not open the subagent on this host."); }
  }
  function remember(key: string, target: FocusTarget | null) {
    if (target) triggers.current.set(key, target);
    else triggers.current.delete(key);
  }
  let foldedAt = Infinity;
  return <View>{rows.map(({child, depth: level}) => {
    if (level > foldedAt) return null;
    const presentation=providerChildPresentation(child);
    const collapsed = folded.has(child.id);
    foldedAt = collapsed ? level : Infinity;
    const count = childCounts.get(child.id) ?? 0;
    return <View key={child.id} {...(Platform.OS === "web" ? {onContextMenu: (e: {clientX: number; clientY: number; preventDefault(): void}) => {
      e.preventDefault(); showActions(child, {x: e.clientX, y: e.clientY});
    }} : {})} style={{ flexDirection: "row", alignItems: "center", borderLeftWidth: 1,
      borderColor: colors.border, marginLeft: chatIndent(depth + level + 1) - chatIndent(depth) }}>
      <Pressable ref={node => remember(child.id + ":row", node)} accessibilityRole="button" accessibilityLabel={[presentation.label, "subagent", child.status, child.provider, child.model, presentation.subtitle].filter(Boolean).join(", ")}
        {...(Platform.OS === "web" ? {onKeyDown: (e: {key: string; shiftKey?: boolean; preventDefault(): void}) => {
          if (e.key === "ContextMenu" || e.key === "F10" && e.shiftKey) { e.preventDefault(); showActions(child); }
        }} : {})}
        onPress={() => openChild(child)}
        onLongPress={e => showActions(child, {x: e.nativeEvent.pageX, y: e.nativeEvent.pageY})}
        style={({pressed}) => ({flex: 1, minWidth: 0, minHeight: 44, flexDirection: "row", alignItems: "center",
          paddingHorizontal: 8, paddingVertical: 6, gap: 6, backgroundColor: pressed ? colors.surface2 : "transparent"})}>
        <Text numberOfLines={1} ellipsizeMode="tail" style={{flex: 1, minWidth: 0, color: colors.foreground, fontSize: 13, lineHeight: 20, fontWeight: "500"}}>{presentation.label}</Text>
        {(display?.showProvider !== false || display?.showModel !== false) && <Text numberOfLines={1} ellipsizeMode="tail" style={{maxWidth:"25%",fontSize:11,color:colors.foregroundMuted}}>{[display?.showProvider !== false && child.provider,display?.showModel !== false && child.model].filter(Boolean).join(" · ")}</Text>}
        {!!presentation.subtitle && <Text accessibilityLabel={"Subtitle: "+presentation.subtitle} numberOfLines={1} ellipsizeMode="tail" style={{maxWidth:"20%",fontSize:11,color:colors.foregroundMuted}}>{presentation.subtitle}</Text>}
        <Text numberOfLines={1} ellipsizeMode="tail" style={{maxWidth: "25%", color: colors.foregroundMuted, fontSize: 11, lineHeight: 17}}>{child.status === "completed" ? "Done" : child.status}</Text>
      </Pressable>
      {count > 0 ? <Pressable accessibilityRole="button" accessibilityState={{expanded: !collapsed}}
        accessibilityLabel={(collapsed ? "Expand " : "Collapse ") + presentation.label + " subagents"}
        onPress={() => setFolded(previous => {
          const next = new Set(previous);
          if (next.has(child.id)) next.delete(child.id); else next.add(child.id);
          return next;
        })}
        style={{width: 44, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 2}}>
        <Icon name={collapsed ? "ChevronRight" : "ChevronDown"} size={12} color={colors.foregroundMuted} />
        <Text style={{fontSize: 10, color: colors.foregroundMuted}}>{count}</Text>
      </Pressable> : null}
      <Pressable ref={node => remember(child.id + ":actions", node)} accessibilityRole="button"
        accessibilityLabel={"Actions for subagent " + presentation.label}
        accessibilityState={{expanded: menu?.child.id === child.id}}
        onPress={() => showActions(child, undefined, "actions")}
        style={{width: 44, minHeight: 44, alignItems: "center", justifyContent: "center"}}>
        <Icon name="Ellipsis" size={17} color={colors.foregroundMuted} />
      </Pressable>
    </View>;
  })}
    {menu && <ChatContextMenu title={providerChildPresentation(menu.child).label} anchor={menu.point} colors={colors} error={problem} close={closeActions}
      actions={[
        {label:"Subagent details",icon:"Fingerprint",run:()=>{setDetails(menu.child);setMenu(undefined);}},
        {label: "Open subagent", icon: "MessageSquare", run: () => { setMenu(undefined); openChild(menu.child); }},
        {label: "Copy subagent details", icon: "Copy", run: async () => {
          const child=menu.child;
          const text=[providerChildPresentation(child).label,`Provider title: ${child.title || "Not supplied"}`,`Description: ${child.description ?? "Not supplied"}`,`Subagent ID: ${child.id}`,`Parent Paseo ID: ${item.ref.id}`,`Host: ${item.ref.hostId}`,`Workspace ID: ${item.workspace.id}`,
            `Provider: ${child.provider ?? "Not supplied"}`,`Model: ${child.model ?? "Not supplied"}`,`Subtitle: ${child.subtitle ?? "Not supplied"}`,`Status: ${child.status}`,...(child.cwd ? [`Working directory: ${child.cwd}`] : [])].join("\n");
          if(await copyToClipboard(text))closeActions();else setProblem("Could not copy subagent details.");
        }},
        {label: "Copy subagent ID", icon: "Copy", run: async () => {
          if (await copyToClipboard(menu.child.id)) closeActions();
          else setProblem("Could not copy the subagent ID.");
        }},
      ]} />}
    {details && <Sheet open title="Subagent details" onClose={()=>setDetails(undefined)} colors={{surface:colors.surface1,border:colors.border,foreground:colors.foreground}}>
      {[providerChildPresentation(details).label,`Provider title: ${details.title || "Not supplied"}`,`Description: ${details.description ?? "Not supplied"}`,`Subagent ID: ${details.id}`,`Provider: ${details.provider ?? "Not supplied"}`,`Model: ${details.model ?? "Not supplied"}`,
        `Subtitle: ${details.subtitle ?? "Not supplied"}`,`Status: ${details.status}`,`Host: ${item.ref.hostId}`,`Parent Paseo ID: ${item.ref.id}`,`Workspace ID: ${item.workspace.id}`,
        ...(details.cwd ? [`Working directory: ${details.cwd}`] : [])].map((text,index)=><Text key={index} selectable style={{color:colors.foreground}}>{text}</Text>)}
      <Text style={{color:colors.foregroundMuted}}>The provider supplies no separate resumable session ID for this subagent.</Text>
    </Sheet>}
    {!!problem && !menu && <Text accessibilityRole="alert" style={{ color: colors.statusDanger }}>{problem}</Text>}
  </View>;
}
