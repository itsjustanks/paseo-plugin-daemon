import { useEffect, useLayoutEffect, useRef, useState, type ComponentType } from "react";
import { Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { z } from "zod";
import { Sheet } from "./feedback";
import { Button } from "./kit";
import { normalChatQuery } from "./chat-mentions-state";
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
type Composer = { context: string; prompt: string; agent: { metadata: Record<string, unknown> };
  setMetadata(patch: Record<string, MachineTarget | ModalTarget | null>): Promise<void> };
type ComposerAccess = (selector: { focused: true } | { agentId: string }) => readonly Composer[];
type PickerActions = { openSetup(): void; openCopy?: () => void; openCheckout?: () => void };
type DiscoveryProps = {
  theme: PluginTheme;
  agentId: string;
  openPopover(Content: ComponentType<{ theme: PluginTheme; close(): void }>): void;
};
const { useComposer, useComposers } = sdk as unknown as {
  useComposer?: () => Composer;
  useComposers?: ComposerAccess;
};
const { ComposerPill } = ui as unknown as {
  ComposerPill?: ComponentType<{ title: string; label: string; icon: string; onPress(): void }>;
};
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

export function machineMentionQuery(prompt: string): string | undefined {
  const explicit = /(?:^|\s)@machine:([^\r\n]{0,200})(?![\s\S])/.exec(prompt);
  return explicit ? explicit[1].trim() : normalChatQuery(prompt);
}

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
export function MachineChoiceSheet({open,close,theme,value,search,select,initialQuery = "", embedded = false, dismissLabel}:{open:boolean;close():void;theme:PluginTheme;value:Option;search(query:string):Promise<Option[]>;select(item:Option):Promise<void>;initialQuery?:string;embedded?:boolean;dismissLabel?:string}) {
  const [query,setQuery]=useState(initialQuery),[rows,setRows]=useState<Option[]>([]),[error,setError]=useState(""),[loading,setLoading]=useState(false),[saving,setSaving]=useState(false);
  const callbacks=useRef({search,select});callbacks.current={search,select};
  const refs=useRef(new Map<string,{focus?():void}>()),busy=useRef(false);
  useEffect(()=>{if(!open)return;let active=true;setLoading(true);setRows([]);setError("");
    void callbacks.current.search(query).then(result=>{if(active)setRows(result);}).catch(()=>{if(active){setRows([]);setError("Could not load machines. Close and reopen to retry.");}}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[open,query]);
  const c=theme.colors;
  const content = <>
    <TextInput accessibilityLabel="Search machines" value={query} onChangeText={next => { setRows([]); setQuery(next); }} autoFocus autoCorrect={false} autoCapitalize="none" placeholder="Search machines and actions" placeholderTextColor={c.foregroundMuted}
      style={{width:"100%",minHeight:44,color:c.foreground,borderWidth:1,borderColor:c.border,borderRadius:8,paddingHorizontal:12}}/>
    {loading && <Text accessibilityLiveRegion="polite" style={{color:c.foregroundMuted}}>Loading machines…</Text>}
    {!!error && <Text accessibilityRole="alert" style={{color:c.statusDanger}}>{error}</Text>}
    {!loading&&!error&&!rows.length && <Text style={{color:c.foregroundMuted}}>No matching machines.</Text>}
    <ScrollView style={{maxHeight:embedded ? 280 : 420}} keyboardShouldPersistTaps="handled">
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
    {dismissLabel && <Button theme={theme} label={dismissLabel} disabled={saving} onPress={close}/>}
  </>;
  return embedded
    ? <View style={{ padding: 12, gap: 8 }}>{content}</View>
    : <Sheet open={open} title="Machine" onClose={close} busy={saving} colors={{surface:c.surface1,border:c.border,foreground:c.foreground}}>{content}</Sheet>;
}

function MachinePicker({
  openSetup, openCopy, openCheckout, theme, composer, readFocused, active, discovery,
}: PickerActions & {
  theme?: PluginTheme;
  composer: Composer;
  readFocused?: () => Composer | undefined;
  active(): boolean;
  discovery?: { query: string; prompt: string; close(): void; dismissLabel?: string };
}) {
  const hosts = useCrossDaemonHosts();
  const [choosing, setChoosing] = useState<{ composer: Composer; prompt: string; query: string } | null>(null);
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
  function requireCurrent(origin: Composer, prompt: string) {
    if (!active() || origin.prompt !== prompt ||
        (origin.context === "agent" && readFocused && readFocused() !== origin)) {
      throw Error("The composer changed. Reopen Machines in the intended chat.");
    }
  }
  const prompt = discovery?.prompt ?? composer.prompt;
  const save = (target: MachineTarget | ModalTarget | null) => {
    requireCurrent(composer, prompt);
    return composer.setMetadata({ [machineKey]: target });
  };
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
        requireCurrent(composer, prompt);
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
  if (discovery && theme) {
    return <MachineChoiceSheet open embedded close={discovery.close} theme={theme} value={value}
      initialQuery={discovery.query} dismissLabel={discovery.dismissLabel} search={query=>searchMachines({query})} select={item=>selectMachine({item})}/>;
  }
  return <>
    {Action && theme ? <><Action title={"Machine · "+value.label} icon={value.icon??"Monitor"} onPress={() => setChoosing({ composer, prompt, query: machineMentionQuery(prompt ?? "") ?? "" })}/>
      {choosing&&<MachineChoiceSheet open close={()=>setChoosing(null)} theme={theme} value={value}
        initialQuery={choosing.query} search={query=>searchMachines({query})} select={async item => {
          requireCurrent(choosing.composer, choosing.prompt);
          if (composer.context === "agent" && choosing.composer !== composer) {
            throw Error("The composer changed. Reopen Machines in the intended chat.");
          }
          await selectMachine({ item });
        }}/>}</>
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

function MachineDiscovery({
  agentId, openPopover, actions, readFocused, active,
}: DiscoveryProps & { actions: PickerActions; readFocused(): Composer | undefined; active(): boolean }) {
  const [composer] = useComposers!({ agentId });
  const [focused] = useComposers!({ focused: true });
  if (!ComposerPill || !composer || composer !== focused || composer.context !== "agent") return null;
  const prompt = composer.prompt;
  const query = machineMentionQuery(prompt);
  if (query === undefined) return null;
  return <ComposerPill title="Machines" label="Machines" icon="Monitor" onPress={() => {
    if (!active() || readFocused() !== composer || composer.prompt !== prompt) return;
    openPopover(function MachineSearch({ theme, close }) {
      return <MachinePicker {...actions} composer={composer} theme={theme}
        readFocused={readFocused} active={active} discovery={{ query, prompt, close }}/>;
    });
  }}/>;
}

const slashPanelId = "thread-machine-picker";
const slashPanelParams = z.object({ invocation: z.number().int().positive().optional() });

type MachineSlashLayout = {
  workspaceId: string;
  open(target: { panelId: string; params: { agentId: string; invocation: number } }): { tabId: string };
  get(): { focusedTabId: string | null };
  close(tabId: string): void;
  focus(tabId: string): void;
};
type MachineSlashPanelProps = {
  host: { id: string };
  workspaceId: string;
  theme: PluginTheme;
  tab: { id: string };
  params: { agentId: string; invocation?: number };
};
type MachineSlashContext = {
  args: string;
  workspace: { id: string; hostId: string };
  agent: { id: string; hostId: string; workspaceId: string };
  workspaceLayout: MachineSlashLayout;
  composers: ComposerAccess;
};
type SlashClient = {
  addAgentPanel?(item: { id: string; title: string; icon: string; params: typeof slashPanelParams; identity(params: MachineSlashPanelProps["params"]): string;
    Component: ComponentType<MachineSlashPanelProps> }): () => void;
  addSlashCommand?(item: { name: string; description: string; argumentHint: string; context: "agent";
    onSubmit(context: MachineSlashContext): void }): () => void;
};
type SlashInvocation = {
  id: number;
  agentId: string;
  hostId: string;
  query: string;
  layout: MachineSlashLayout;
  tabId?: string;
  originTabId: string | null;
};

function dismissMachineSlash(request: SlashInvocation, restoreFocus: boolean) {
  // Navigation is best-effort after a selection or when retiring an older picker.
  // The workspace or either tab may already have disappeared.
  if (request.tabId) {
    try { request.layout.close(request.tabId); } catch { /* workspace is no longer available */ }
  }
  if (restoreFocus && request.originTabId) {
    try { request.layout.focus(request.originTabId); } catch { /* origin is no longer available */ }
  }
}

function SlashMachineChoice({ request, composer, theme, actions, readCurrent, active, close }: {
  request: SlashInvocation;
  composer: Composer;
  theme: PluginTheme;
  actions: PickerActions;
  readCurrent(): Composer | undefined;
  active(): boolean;
  close(): void;
}) {
  // Sample after Paseo clears the submitted command. The picker has no prompt writes.
  const [origin] = useState(() => ({ composer, prompt: composer.prompt }));
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  return <MachinePicker {...actions} theme={theme} composer={origin.composer}
    readFocused={readCurrent} active={() => mounted.current && active()}
    discovery={{ query: request.query, prompt: origin.prompt, close, dismissLabel: "Cancel" }}/>;
}

function registerMachineSlash(
  client: SlashClient, access: ComposerAccess, actions: PickerActions, active: () => boolean
) {
  if (!useComposers || !client.addAgentPanel || !client.addSlashCommand) return;
  let sequence = 0;
  let latest: SlashInvocation | undefined;
  const removePanel = client.addAgentPanel({
    id: slashPanelId,
    title: "Choose machine",
    icon: "Monitor",
    params: slashPanelParams,
    identity: ({ agentId }) => agentId,
    Component: function MachineSlashPanel({ host, workspaceId, theme, params, tab }) {
      const [composer] = useComposers!({ agentId: params.agentId });
      const request = latest;
      if (!request || !composer || composer.context !== "agent" || params.invocation !== request.id ||
          request.hostId !== host.id || request.agentId !== params.agentId ||
          request.layout.workspaceId !== workspaceId || request.tabId !== tab.id) {
        return <Text style={{ color: theme.colors.foreground, padding: 12 }}>Run /machine in the chat to choose its machine.</Text>;
      }
      const isCurrent = () => active() && latest === request && request.layout.get().focusedTabId === tab.id;
      return <SlashMachineChoice key={request.id} request={request} composer={composer} theme={theme}
        actions={actions} active={isCurrent}
        readCurrent={() => {
          const [named] = access({ agentId: request.agentId });
          const [focused] = access({ focused: true });
          // A focused agent, when present, must still be the invoking chat.
          return isCurrent() && (!focused || focused === named) ? named : undefined;
        }}
        close={() => {
          if (!isCurrent()) return;
          latest = undefined;
          dismissMachineSlash(request, true);
        }}/>;
    },
  });
  const removeCommand = client.addSlashCommand({
    name: "machine",
    description: "Choose the machine for this chat",
    argumentHint: "[machine name]",
    context: "agent",
    onSubmit({ args, agent, workspace, workspaceLayout, composers }) {
      if (!active() || agent.hostId !== workspace.hostId || agent.workspaceId !== workspace.id ||
          workspaceLayout.workspaceId !== workspace.id) return;
      const [origin] = composers({ agentId: agent.id });
      if (!origin || origin.context !== "agent" || composers({ focused: true })[0] !== origin) return;

      const previous = latest;
      const request: SlashInvocation = {
        id: ++sequence,
        agentId: agent.id,
        hostId: agent.hostId,
        query: args.trim(),
        layout: workspaceLayout,
        originTabId: workspaceLayout.get().focusedTabId,
      };
      latest = request;
      try {
        // The tab stores an opaque invocation ID. The query stays in the client session.
        request.tabId = workspaceLayout.open({
          panelId: slashPanelId, params: { agentId: agent.id, invocation: request.id },
        }).tabId;
      } catch (error) {
        if (latest === request) latest = previous;
        throw error;
      }
      if (previous?.tabId && (previous.layout !== workspaceLayout || previous.tabId !== request.tabId)) {
        dismissMachineSlash(previous, false);
      }
    },
  });
  return () => { latest = undefined; removeCommand(); removePanel(); };
}

export function registerMachinePicker(client: sdk.PluginClientContext, openSetup: () => void, openCopy?: () => void, openCheckout?: () => void) {
  const modern = client as unknown as SlashClient & {
    addComposerItem?(item: { id: string; Component: ComponentType<{ theme?: PluginTheme }> }): () => void;
    addComposerPillItem?(item: { id: string; title: string; Component: ComponentType<DiscoveryProps> }): () => void;
    composers?: ComposerAccess;
  };
  if (!useComposer || !Combobox || !modern.addComposerItem) return;
  const actions = { openSetup, openCopy, openCheckout };
  let disposed = false;
  const active = () => !disposed;
  const readFocused = modern.composers && (() => modern.composers!({ focused: true })[0]);
  const removeControl = modern.addComposerItem({
    id: "thread-machine",
    Component: function MachineControl(props) {
      const composer = useComposer!();
      return <MachinePicker {...props} {...actions} composer={composer} readFocused={readFocused} active={active}/>;
    },
  });
  const removeDiscovery = ComposerPill && useComposers && readFocused && modern.addComposerPillItem?.({
    id: "thread-machine-discovery",
    title: "Machines",
    Component: props => <MachineDiscovery {...props} actions={actions} readFocused={readFocused} active={active}/>,
  });
  const removeSlash = modern.composers && registerMachineSlash(modern, modern.composers.bind(modern), actions, active);
  return () => {
    if (disposed) return;
    disposed = true;
    removeSlash?.();
    removeDiscovery?.();
    removeControl();
  };
}
