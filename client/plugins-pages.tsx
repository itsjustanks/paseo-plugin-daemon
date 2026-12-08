import { ScrollView, Text, View, Pressable } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useRpc, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { aiPlugins } from "../shared/project-browser";
import { mcpMatrix } from "../shared/connectors/contracts";
import { useSkillsInventory } from "./memories/skills-data";
import { PageLayout } from "./page-layout";
import { PageHeading } from "./page-heading";
import { Button, HostIcon, SPACE, TYPE } from "./kit";
import { pluginAttention } from "./plugins-entries";
import { inventorySummary, type PluginArea } from "./plugins-model";
export function useAiPlugins(hostId:string) {
  const read=useRpc(aiPlugins);
  return useQuery({queryKey:["plugin-directory",hostId,"ai-plugins"],queryFn:async()=>aiPlugins.output.parse(await read({})),staleTime:15000});
}
export function PluginsOverview({host,theme,layout,select}:PluginSurfaceProps & {select(area:PluginArea):void}) {
  const plugins=useAiPlugins(host.id), skills=useSkillsInventory(host.id), matrix=useRpc(mcpMatrix);
  const connectors=useQuery({queryKey:["plugin-directory",host.id,"connectors"],queryFn:()=>matrix({}),staleTime:15000});
  const failed=plugins.data?.plugins.filter(item=>pluginAttention(item.status)==="Needs attention").length ?? 0;
  const disabled=plugins.data?.plugins.filter(item=>pluginAttention(item.status)==="Disabled").length ?? 0;
  const warnings=skills.data?.findings?.filter(item=>item.severity==="warn").length ?? 0;
  const rows=[
    {id:"Plugin",title:"AI plugins",icon:"Puzzle",summary:inventorySummary(plugins.isPending,plugins.isError,plugins.data?.plugins.length,"plugin",Boolean(plugins.data?.unavailable.length)),detail:"Extensions in your AI provider accounts.",attention:plugins.isError?"": [failed?`${failed} ${failed===1?"needs":"need"} attention`:"",disabled?`${disabled} disabled`:""].filter(Boolean).join(" · "),query:plugins},
    {id:"Connector",title:"Connectors",icon:"Plug",summary:inventorySummary(connectors.isPending,connectors.isError,connectors.data?.servers.length,"detected connector"),detail:"Detected in AI app settings, including project-local entries. Open to review configuration and health.",attention:"",query:connectors},
    {id:"Skill",title:"Skills",icon:"Sparkles",summary:inventorySummary(skills.isPending,skills.isError,skills.data?.skills.length,"skill"),detail:"Instructions available to your agents, with usage and review tools.",attention:!skills.isError&&warnings?`${warnings} review ${warnings===1?"finding":"findings"}`:"",query:skills},
  ] as const;
  const c=theme.colors;
  return <PageLayout compact={layout.compact}>
    <PageHeading title="Plugins" compact={layout.compact} caption={host.label} colors={{fg:c.foreground,muted:c.foregroundMuted,border:c.border}} />
    <ScrollView contentContainerStyle={{gap:SPACE.md,paddingBottom:SPACE.section}}>
      {rows.map(row=><View key={row.id} style={{borderWidth:1,borderColor:c.border,borderRadius:12,backgroundColor:c.surface1}}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Open ${row.title}`} onPress={()=>select(row.id)} style={({pressed})=>({padding:SPACE.md,minHeight:100,gap:SPACE.sm,backgroundColor:pressed?c.surface2:"transparent"})}>
          <View style={{flexDirection:"row",alignItems:"center",gap:SPACE.row}}>
            {HostIcon && <HostIcon name={row.icon} size={20} color={c.foregroundMuted} />}
            <Text style={{...TYPE.section,color:c.foreground,flex:1}}>{row.title}</Text>
            {HostIcon && <HostIcon name="ChevronRight" size={16} color={c.foregroundMuted} />}
          </View>
          <Text style={{...TYPE.body,color:c.foreground}}>{row.summary}</Text>
          {!!row.attention && <Text style={{...TYPE.secondary,color:c.statusWarning}}>{row.attention}</Text>}
          <Text style={{...TYPE.secondary,color:c.foregroundMuted}}>{row.detail}</Text>
        </Pressable>
        {row.query.isError && <View style={{padding:SPACE.sm}}><Button theme={theme} label={`Retry ${row.title}`} onPress={()=>{void row.query.refetch();}} /></View>}
      </View>)}
    </ScrollView>
  </PageLayout>;
}
export function AiPluginDetail({host,theme,layout,id,back}:PluginSurfaceProps & {id:string;back():void}) {
  const query=useAiPlugins(host.id), plugin=query.data?.plugins.find(item=>item.id===id), c=theme.colors;
  const status=plugin?.status.split(" · ") ?? [];
  return <PageLayout compact={layout.compact}>
    <PageHeading title={plugin?.name ?? "AI plugin"} caption={host.label} compact={layout.compact} colors={{fg:c.foreground,muted:c.foregroundMuted,border:c.border}}
      action={<Button theme={theme} label="AI plugins" accessibilityLabel="Back to AI plugins" icon="ArrowLeft" onPress={back} />} />
    <ScrollView contentContainerStyle={{gap:SPACE.md,paddingBottom:SPACE.section}}>
      {plugin ? <>
        {[['Provider',status.length>1?status[0]:"Not reported"],['Reported state',plugin.status],['Account / source',plugin.description||"Not reported"],['Inventory ID',plugin.id]].map(([label,value])=><View key={label} style={{gap:SPACE.xs}}><Text style={{...TYPE.item,color:c.foreground}}>{label}</Text><Text selectable style={{...TYPE.body,color:c.foregroundMuted}}>{value}</Text></View>)}
        <Text style={{...TYPE.body,color:c.foregroundMuted}}>Reported configuration only. Manage this extension in its AI provider; runtime health is not reported.</Text>
      </> : <Text accessibilityRole={query.isError?"alert":undefined} style={{...TYPE.body,color:c.foregroundMuted}}>{query.isPending?"Loading plugin…":query.isError?"Couldn’t load this host’s plugin inventory.":"This plugin is not in this host’s current inventory."}</Text>}
      {query.isError && plugin && <Text accessibilityRole="alert" style={{...TYPE.secondary,color:c.statusWarning}}>Couldn’t refresh inventory; showing last reported metadata.</Text>}
      {!!query.data?.unavailable.length && <Text accessibilityRole="alert" style={{...TYPE.secondary,color:c.statusWarning}}>Inventory incomplete: {query.data.unavailable.join(", ")}.</Text>}
      <Button theme={theme} label="Refresh inventory" busy={query.isFetching} onPress={()=>{void query.refetch();}} />
    </ScrollView>
  </PageLayout>;
}
