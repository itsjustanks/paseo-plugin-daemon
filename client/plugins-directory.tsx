import { useMemo, useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useRpc, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SkillsSurface } from "./memories/skills-surface";
import { McpSurface } from "./connectors/mcp";
import { aiPlugins } from "../shared/project-browser";
import { Button, Field, HostIcon, Chip, Link, SPACE } from "./kit";
import { typeForLayout } from "./design";
import { PageLayout } from "./page-layout";
import { PageHeading } from "./page-heading";
import { DestinationFrame } from "./destination-frame";
import { DestinationNavigation } from "./destination-navigation";
import { directoryItems, filterDirectory, pluginAttention } from "./plugins-entries";

const filters = [
  { id: "Plugin", label: "AI plugins", icon: "Puzzle" },
  { id: "Connector", label: "Connectors", icon: "Plug" }, { id: "Skill", label: "Skills", icon: "Sparkles" },
] as const;


type Area = typeof filters[number]["id"];
type Routes = Record<string,string>;
type DirectoryProps = PluginSurfaceProps & { open(id: string, params?: Routes): void; params?: Routes; navigate?(params: Routes): void };

export function PluginsDirectory(props: DirectoryProps) {
  const { theme, layout } = props;
  const [local, setLocal] = useState<Routes>({});
  const [search, setSearch] = useState("");
  const route = props.navigate ? props.params ?? {} : local;
  const { area: section, ...detail } = route;
  const area = filters.find(tab => tab.id === section)?.id ?? "Plugin";
  const c = theme.colors;
  function select(next: Area, params: Routes = {}) {
    const value = { area: next, ...params };
    if (props.navigate) props.navigate(value);
    else setLocal(value);
  }
  return <DestinationFrame id="plugins" title="Plugins" theme={theme} compact={layout.compact} hostId={props.host.id}
    navigation={rail=><DestinationNavigation title="Plugins" theme={theme} rail={rail} active={area} onSelect={next=>{if(next!==area)select(next);}}
      groups={[{title:"Plugins",items:filters}]} />}>
    {area === "Skill" ? <SkillsSurface {...props} params={detail} onRoute={params=>select("Skill",params)}/> :
      area === "Connector" ? <McpSurface {...props} params={detail} onTabChange={tab=>select("Connector",{tab})}/> :
      <PageLayout compact={layout.compact}><AiPluginsContent {...props} search={search} setSearch={setSearch}/></PageLayout>}
  </DestinationFrame>;
}

function AiPluginsContent({ host, theme, layout, open, search, setSearch }: DirectoryProps & { search:string; setSearch(value:string):void }) {
  const readPlugins = useRpc(aiPlugins);
  const plugins = useQuery({ queryKey: ["plugin-directory", host.id, "ai-plugins"], queryFn: async () => aiPlugins.output.parse(await readPlugins({})), staleTime: 15000 });
  const [contentWidth, setContentWidth] = useState<number | null>(null);
  const stacked = layout.compact || contentWidth === null || contentWidth < 640;
  const [expanded, setExpanded] = useState<string | null>(null);
  const items = useMemo(() => directoryItems(plugins.data?.plugins ?? [], [], [], []), [plugins.data]);
  const shown = useMemo(() => filterDirectory(items, "Plugin", search), [items, search]);
  const c = theme.colors, type = typeForLayout(layout.compact);
  const attention = items.filter(item => pluginAttention(item.scope) === "Needs attention").length;
  const disabled = items.filter(item => pluginAttention(item.scope) === "Disabled").length;
  const count = `${items.length} ${items.length === 1 ? "plugin" : "plugins"}`;
  const incomplete = Boolean(plugins.data?.unavailable.length);
  const inventory = plugins.isPending ? "Checking accounts…" : plugins.isError
    ? plugins.data ? `${items.length} last reported · refresh unavailable` : "Inventory unavailable"
    : incomplete ? items.length ? `${items.length} reported · incomplete` : "Inventory incomplete" : count;
  return <View testID="ai-plugins-content" onLayout={event => setContentWidth(event.nativeEvent.layout.width)} style={{ flex: 1, minHeight: 0, minWidth: 0, gap: SPACE.row }}>
    <PageHeading title="AI plugins" compact={layout.compact} colors={{fg:c.foreground,muted:c.foregroundMuted,border:c.border}}
      caption={`${host.label} · ${inventory}`} />
    <Field theme={theme} placeholder="Search AI plugins" value={search} onChangeText={setSearch} />
    {(disabled > 0 || attention > 0) && <View style={{ flexDirection:"row", flexWrap:"wrap", gap:SPACE.sm, alignItems:"center" }}>
      {!!disabled && <Chip theme={theme} label={`${disabled} disabled`} />}
      {!!attention && <Chip theme={theme} label={`${attention} ${attention === 1 ? "needs" : "need"} attention`} tone="warning" />}
    </View>}
    {!!plugins.data?.unavailable.length && <Text accessibilityRole="alert" style={{...type.secondary,color:c.statusWarning}}>Couldn’t read plugins for {plugins.data.unavailable.join(", ")}. Inventory may be incomplete.</Text>}
    {plugins.isError && <View style={{ gap:SPACE.sm }}><Text accessibilityRole="alert" style={{...type.secondary,color:c.foregroundMuted}}>Couldn’t load AI plugins.</Text><Button theme={theme} label="Retry AI plugins" onPress={() => {void plugins.refetch();}} /></View>}
    <FlatList keyboardShouldPersistTaps="handled" data={shown} keyExtractor={item => item.key}
      ListHeaderComponent={!stacked && shown.length ? <View style={{flexDirection:"row",alignItems:"center",gap:SPACE.row,paddingVertical:SPACE.sm,backgroundColor:c.surface1,borderBottomWidth:1,borderColor:c.border}}>
        {HostIcon && <View style={{width:18}} />}
        <Text style={{...type.secondary,color:c.foregroundMuted,flex:1}}>Plugin</Text>
        <Text style={{...type.secondary,color:c.foregroundMuted,width:220}}>Provider state</Text>
        {HostIcon && <View style={{width:16}} />}
      </View> : null}
      ListFooterComponent={<View style={{paddingVertical:SPACE.md}}>
        <Link theme={theme} label="Tools → Recommended Paseo plugins" onPress={()=>open("daemon-link",{tab:"recommended"})} />
      </View>}
      ListEmptyComponent={<Text style={{...type.body,color:c.foregroundMuted}}>{plugins.isPending ? "Loading AI plugins…" : plugins.isError ? "Inventory unavailable." : incomplete ? "Some provider accounts could not be read." : search.trim() ? "No matching AI plugins." : "No AI plugins found in this host’s provider accounts."}</Text>}
      renderItem={({item}) => {
        const isOpen = expanded === item.key, badge = pluginAttention(item.scope);
        return <Pressable accessibilityRole="button" accessibilityLabel={item.name + (badge ? ", " + badge : "")}
          accessibilityState={{expanded:isOpen}} onPress={() => setExpanded(isOpen ? null : item.key)}
          style={({pressed}) => ({minHeight:64,flexDirection:"row",alignItems:"center",gap:SPACE.row,paddingVertical:SPACE.row,borderBottomWidth:1,borderColor:c.border,backgroundColor:pressed?c.surface2:c.surface0})}>
          {HostIcon && <HostIcon name="Puzzle" size={18} color={badge ? c.statusWarning : c.foregroundMuted} />}
          <View style={{flex:1,minWidth:0,gap:SPACE.xs}}>
            <View style={{flexDirection:"row",flexWrap:"wrap",alignItems:"center",gap:SPACE.sm}}><Text style={{...type.item,color:c.foreground}}>{item.name}</Text>{badge && <Chip theme={theme} label={badge} tone={badge === "Disabled" ? "neutral" : "warning"} />}</View>
            {stacked && <Text style={{...type.secondary,color:c.foregroundMuted}}>{item.scope}</Text>}
            {!!item.detail && <Text numberOfLines={isOpen ? undefined : 1} style={{...type.secondary,color:c.foregroundMuted}}>{item.detail}</Text>}
            {isOpen && <Text style={{...type.secondary,color:c.foregroundMuted}}>Manage this plugin in its agent provider. Installed and configured states do not confirm runtime health.</Text>}
          </View>
          {!stacked && <Text style={{...type.secondary,color:c.foregroundMuted,width:220}}>{item.scope}</Text>}
          {HostIcon && <HostIcon name={isOpen ? "ChevronUp" : "ChevronDown"} size={16} color={c.foregroundMuted} />}
        </Pressable>;
      }} />
  </View>;
}
