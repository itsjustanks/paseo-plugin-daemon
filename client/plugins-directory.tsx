import { useMemo, useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useRpc, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { mcpAuth, mcpMatrix } from "../shared/connectors/contracts";
import { addServerParams } from "../shared/connectors/screen-params";
import { aiPlugins } from "../shared/project-browser";
import { useSkillsInventory } from "./memories/skills-data";
import { Button, Field, HostIcon, PAGE_CONTENT_WIDTH, SPACE } from "./kit";
import { typeForLayout } from "./design";
import { PageHeading } from "./page-heading";
import { SectionTabs } from "./section-tabs";
import { directoryItems, filterDirectory, type DirectoryKind } from "./plugins-entries";

const filters = [
  { id: "All", label: "All", icon: "LayoutGrid" }, { id: "Plugin", label: "AI plugins", icon: "Puzzle" },
  { id: "Connector", label: "Connectors", icon: "Plug" }, { id: "Skill", label: "Skills", icon: "Sparkles" },
] as const;
const icons = { Plugin: "Puzzle", Connector: "Plug", Skill: "Sparkles" };

export function PluginsDirectory({ host, theme, layout, open }: PluginSurfaceProps & { open(id: string, params?: Record<string, string>): void }) {
  const readPlugins = useRpc(aiPlugins), readMatrix = useRpc(mcpMatrix), readProjects = useRpc(mcpAuth);
  const plugins = useQuery({ queryKey: ["plugin-directory", host.id, "ai-plugins"], queryFn: async () => aiPlugins.output.parse(await readPlugins({})), staleTime: 15000 });
  const connectors = useQuery({ queryKey: ["plugin-directory", host.id, "connectors"], queryFn: () => readMatrix({}), select: data => data.servers, staleTime: 15000 });
  const projects = useQuery({ queryKey: ["plugin-directory", host.id, "projects"], queryFn: () => readProjects({}), select: data => data.projectServers, staleTime: 15000 });
  const skills = useSkillsInventory(host.id);
  const [kind, setKind] = useState<DirectoryKind | "All">("All");
  const [search, setSearch] = useState("");
  const [discover, setDiscover] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const items = useMemo(() => directoryItems(plugins.data?.plugins ?? [], skills.data?.skills ?? [], connectors.data ?? [], projects.data ?? []),
    [plugins.data, skills.data?.skills, connectors.data, projects.data]);
  const shown = useMemo(() => filterDirectory(items, kind, search), [items, kind, search]);
  const sources = [
    { label: "Plugins", kind: "Plugin", query: plugins }, { label: "Skills", kind: "Skill", query: skills },
    { label: "User connectors", kind: "Connector", query: connectors }, { label: "Project connectors", kind: "Connector", query: projects },
  ].filter(source => kind === "All" || source.kind === kind);
  const loading = sources.some(source => source.query.isPending);
  const failed = sources.filter(source => source.query.isError);
  const c = theme.colors, type = typeForLayout(layout.compact);
  const colors = { fg: c.foreground, muted: c.foregroundMuted, border: c.border, accent: c.accent, surface2: c.surface2 };
  return <View style={{ flex: 1, minHeight: 0, width: "100%", alignSelf: "center", maxWidth: PAGE_CONTENT_WIDTH,
    paddingHorizontal: layout.compact ? SPACE.md : SPACE.section, paddingTop: SPACE.md, gap: SPACE.sm }}>
    <PageHeading title="Plugins" compact={layout.compact} colors={colors} caption={"AI plugins, connectors and skills · " + host.label}
      action={<Button theme={theme} label={discover ? "Your library" : "Discover"} onPress={() => setDiscover(!discover)} />} />
    {discover ? <View style={{ gap: SPACE.row }}>
      <Text accessibilityRole="header" style={{ ...type.section, color: c.foreground }}>Discover</Text>
      <Button theme={theme} label="Browse connectors" icon="Plug" onPress={() => open("mcp", addServerParams())} />
      <Button theme={theme} label="Browse skills" icon="Sparkles" onPress={() => open("skills", { tab: "add", add: "catalog" })} />
    </View> : <>
      <Field theme={theme} placeholder="Search your library" value={search} onChangeText={setSearch} />
      <SectionTabs<DirectoryKind | "All"> tabs={filters} name="Filter your library" active={kind} onSelect={setKind} compact={layout.compact} colors={colors} />
      {kind !== "Skill" && kind !== "Connector" && !!plugins.data?.unavailable.length &&
        <Text accessibilityRole="alert" style={{...type.secondary,color:c.foregroundMuted}}>Couldn’t read plugins for {plugins.data.unavailable.join(", ")}.</Text>}
      {failed.map(source => <View key={source.label} style={{ flexDirection: "row", alignItems: "center", gap: SPACE.sm }}>
        <Text accessibilityRole="alert" style={{ ...type.secondary, color: c.foregroundMuted, flex: 1 }}>Couldn’t load {source.label.toLowerCase()}.</Text>
        <Button theme={theme} label="Retry" accessibilityLabel={"Retry " + source.label.toLowerCase()} onPress={() => { void source.query.refetch(); }} />
      </View>)}
      <FlatList keyboardShouldPersistTaps="handled" data={shown} keyExtractor={item => item.key}
        ListHeaderComponent={<Text accessibilityRole="header" style={{ ...type.section, color: c.foreground, paddingVertical: SPACE.sm }}>Your library</Text>}
        ListEmptyComponent={<Text style={{ ...type.body, color: c.foregroundMuted }}>{loading ? "Loading library…" : failed.length ? "Some sources are unavailable." : search.trim() ? "No matches." : "No installed items in this view."}</Text>}
        renderItem={({ item }) => {
          const isOpen = expanded === item.key;
          return <Pressable accessibilityRole="button" accessibilityLabel={item.name + ", " + item.kind}
            accessibilityState={item.screen ? undefined : { expanded: isOpen }}
            onPress={() => item.screen ? open(item.screen, item.params) : setExpanded(isOpen ? null : item.key)}
            style={({ pressed }) => ({ minHeight: 56, flexDirection: "row", alignItems: "center", gap: SPACE.row, paddingVertical: SPACE.row,
              borderBottomWidth: 1, borderColor: c.border, backgroundColor: pressed ? c.surface2 : c.surface0 })}>
            {HostIcon && <HostIcon name={icons[item.kind]} size={18} color={c.foregroundMuted} />}
            <View style={{ flex: 1, minWidth: 0, gap: SPACE.xs }}>
              <Text style={{ ...type.item, color: c.foreground }}>{item.name}</Text>
              <Text style={{ ...type.secondary, color: c.foregroundMuted }}>{[item.kind, item.scope].filter(Boolean).join(" · ")}</Text>
              {!!item.detail && <Text numberOfLines={isOpen ? undefined : 1} style={{ ...type.secondary, color: c.foregroundMuted }}>{item.detail}</Text>}
              {isOpen && <Text style={{ ...type.secondary, color: c.foregroundMuted }}>Manage this plugin in its agent provider.</Text>}
            </View>
            {HostIcon && <HostIcon name={isOpen ? "ChevronUp" : item.screen ? "ChevronRight" : "ChevronDown"} size={16} color={c.foregroundMuted} />}
          </Pressable>;
        }} />
    </>}
  </View>;
}
