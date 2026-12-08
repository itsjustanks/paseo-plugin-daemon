import { TYPE } from "./design";
import { tabActivation } from "./tab-activation";
import { useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useRpc, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { projectIndex, projectMcp, type BrowserProject } from "../shared/project-browser";
import { mcpMatrix } from "../shared/connectors/contracts";
import { Button, Field, HostIcon, Meta, SPACE } from "./kit";
import { ProjectIndexRow } from "./project-index-row";
import { NewProject } from "./new-project";
import { ProjectFiles } from "./project-files";
import { ProjectRow as Row, ProjectRetry as Retry } from "./project-row";
import { PageHeading } from "./page-heading";
import { useSkillsInventory } from "./memories/skills-data";
import { projectConnectors, projectSkills } from "./project-resources";

type Props = PluginSurfaceProps & {
  openPanel?(workspaceId:string,panelId:string,path?:string):void;
  params?: Record<string, string>;
  navigateProject?(id?: string, section?: string): void;
  open(id: string, params?: Record<string, string>): void;
};

function ProjectSkills({ theme, host, open, project }: Props & { project: BrowserProject }) {
  const inventory = useSkillsInventory(host.id);
  if (inventory.isError)
    return <Retry theme={theme} label="Couldn’t load project skills." retry={() => void inventory.refetch()} />;
  const rows = projectSkills(project.root, inventory.data?.skills ?? []);
  return (
    <FlatList
      data={rows}
      keyExtractor={(item) => item.id}
      ListEmptyComponent={
        <Meta theme={theme}>{inventory.isPending ? "Loading skills…" : "No project skills found."}</Meta>
      }
      renderItem={({ item }) => (
        <Row
          title={item.name}
          detail={item.description}
          icon="Sparkles"
          theme={theme}
          press={() => open("skills", { tab: "skills", skill: item.id })}
        />
      )}
    />
  );
}
function ProjectConnectors({ theme, host, open, project }: Props & { project: BrowserProject }) {
  const readLocal = useRpc(projectMcp),
    readMatrix = useRpc(mcpMatrix);
  const [expanded, expand] = useState<string | null>(null);
  const matrix = useQuery({
    queryKey: ["plugin-directory", host.id, "connectors"],
    queryFn: () => readMatrix({}),
    select: (data) => data.servers,
    staleTime: 15000,
  });
  const auth = useQuery({
    queryKey: ["project-connectors", host.id, project.id],
    queryFn: () => readLocal({ projectId: project.id }),
    staleTime: 15000,
  });
  const rows = projectConnectors(project.root, auth.data?.servers ?? [], matrix.data ?? []);
  return (
    <View style={{ flex: 1 }}>
      {(auth.isError || matrix.isError) && (
        <Retry
          theme={theme}
          label="Some connector sources are unavailable."
          retry={() => {
            void auth.refetch();
            void matrix.refetch();
          }}
        />
      )}
      {!!auth.data?.unavailable.length && <Meta theme={theme}>Couldn’t read {auth.data.unavailable.join(", ")}.</Meta>}
      <FlatList
        data={rows}
        keyExtractor={(item) => item.name}
        ListEmptyComponent={auth.isError || matrix.isError || auth.data?.unavailable.length ? null :
          <Meta theme={theme}>
            {auth.isPending || matrix.isPending ? "Loading connectors…" : "No connectors found."}
          </Meta>
        }
        renderItem={({ item }) => (
          <View>
            <Row
              title={item.name}
              detail={item.sources.join(" · ")}
              icon="Plug"
              theme={theme}
              press={() => expand(expanded === item.name ? null : item.name)}
            />
            {expanded === item.name && (
              <View style={{ gap: SPACE.xs, padding: SPACE.sm }}>
                {item.sources.map((source) => (
                  <Meta key={source} theme={theme} selectable>
                    {source.includes(".") ? project.root + "/" + source : source}
                  </Meta>
                ))}
                {matrix.data?.some((s) => s.name === item.name) && (
                  <Button
                    theme={theme}
                    label="Open connector"
                    onPress={() => open("mcp", { tab: "servers", connector: item.name })}
                  />
                )}
              </View>
            )}
          </View>
        )}
      />
    </View>
  );
}
const tabs = [
  { id: "Files", label: "Files", icon: "Folder" },
  { id: "Skills", label: "Skills", icon: "Sparkles" },
  { id: "Connectors", label: "MCP & connectors", icon: "Plug" },
] as const;
export function Projects(props: Props) {
  const { theme, host, layout } = props,
    c = theme.colors;
  const [creating, setCreating] = useState(false);
  const [query, search] = useState(""),
    [id, select] = useState<string | null>(null),
    [tab, setTab] = useState<(typeof tabs)[number]["id"]>("Files");
  const call = useRpc(projectIndex);
  const index = useQuery({ queryKey: ["superpowers-projects", host.id], queryFn: () => call({}), staleTime: 15000 });
  const all = index.data?.projects ?? [];
  const selected = props.navigateProject ? props.params?.project : id;
  const project = all.find((p) => p.id === selected);
  const activeTab = props.navigateProject ? tabs.find((t) => t.id === props.params?.section)?.id ?? "Files" : tab;
  function chooseProject(value?: string) {
    if (props.navigateProject) props.navigateProject(value);
    else {
      select(value ?? null);
      setTab("Files");
    }
  }
  const terms = query.toLowerCase().trim().split(/\s+/);
  const visible = all
    .filter((p) => terms.every((word) => (p.name + " " + p.root).toLowerCase().includes(word)))
    .sort((a, b) => a.name.localeCompare(b.name) || a.root.localeCompare(b.root));
  return (
    <View style={{ flex: 1, minHeight: 0, minWidth: 0, width: "100%", alignSelf: "stretch",
      paddingHorizontal: project ? 0 : layout.compact ? SPACE.md : SPACE.section,
      paddingTop: project ? 0 : layout.compact ? SPACE.md : SPACE.section, paddingBottom: project ? 0 : SPACE.md, gap: project ? 0 : SPACE.row }}>
      {project ? <View testID="project-explorer-header" style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", borderBottomWidth: 1, borderColor: c.border, backgroundColor: c.surface1 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to projects" onPress={() => chooseProject()}
          style={{ minHeight: layout.compact ? 44 : 36, paddingHorizontal: 8, flexDirection: "row", alignItems: "center", gap: 4 }}>
          {HostIcon && <HostIcon name="ChevronLeft" size={15} color={c.foregroundMuted} />}
          <Text style={{ color: c.foregroundMuted, fontSize: 12 }}>Projects</Text>
        </Pressable>
        <Text numberOfLines={1} style={{ flex: 1, minWidth: 60, paddingHorizontal: 4, color: c.foreground, fontSize: 13, fontWeight: "600" }}>{project.name}</Text>
        <View accessibilityRole="tablist" accessibilityLabel="Project sections" style={{ flexDirection: "row" }}>
          {tabs.map(item => {
            const selected = activeTab === item.id;
            return <Pressable key={item.id} accessibilityRole="tab" accessibilityLabel={item.label}
              accessibilityState={{ selected }} aria-selected={selected}
              {...tabActivation(() => props.navigateProject ? props.navigateProject(project.id, item.id) : setTab(item.id))}
              style={({ pressed }) => ({ minHeight: layout.compact ? 44 : 36, paddingHorizontal: SPACE.sm, justifyContent: "center",
                borderBottomWidth: 2, borderBottomColor: selected ? c.accent : "transparent", backgroundColor: pressed ? c.surface2 : "transparent" })}>
              <Text numberOfLines={1} style={{ ...TYPE.control, color: selected ? c.foreground : c.foregroundMuted }}>{item.label}</Text>
            </Pressable>;
          })}
        </View>
      </View> :

      <PageHeading title="Projects" caption={host.label} compact={layout.compact}
        colors={{ fg: c.foreground, muted: c.foregroundMuted, border: c.border }} action={<View style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE.sm }}>
          <Button theme={theme} icon="RefreshCw" label="Refresh projects" busy={index.isFetching} onPress={() => { void index.refetch(); }} />
          <Button theme={theme} primary icon="FolderPlus" label="New project" onPress={() => setCreating(true)} />
        </View>} />}
      {project ? (
        <>
          {activeTab === "Files" ? (
            <ProjectFiles navigateWorkspace={props.navigation?.openWorkspace ? workspaceId => props.navigation!.openWorkspace!({ workspaceId, serverId: host.id }) : undefined} key={project.id} project={project} theme={theme} hostId={host.id} openPanel={props.openPanel && props.navigation?.openWorkspace ? (workspaceId,panelId,path)=>{ props.openPanel!(workspaceId,panelId,path); props.navigation!.openWorkspace({workspaceId,serverId:host.id}); } : undefined} />
          ) : activeTab === "Skills" ? (
            <ProjectSkills {...props} project={project} />
          ) : (
            <ProjectConnectors {...props} project={project} />
          )}
        </>
      ) : (
        <>
          {creating && <NewProject theme={theme} hostId={host.id} close={() => setCreating(false)} opened={async directory => {
            const result = await index.refetch();
            const exact = result.data?.projects.find(p => p.root === directory);
            if (result.isError || !exact) throw Error("Project index has not confirmed the exact directory yet.");
            search(""); chooseProject(exact.id); setCreating(false);
          }} />}
          <Field theme={theme} fullWidth clearLabel="Clear project search" label="Search projects" placeholder="Search projects or paths" value={query} onChangeText={search} />
          {index.isError && (
            <Retry theme={theme} label="Couldn’t load this host’s projects." retry={() => void index.refetch()} />
          )}
          <FlatList
            data={visible}
            keyExtractor={(p) => p.id}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={index.isError ? null :
              <Meta theme={theme}>
                {index.isPending ? "Loading projects…" : query ? "No matching projects." : "No registered projects."}
              </Meta>
            }
            renderItem={({ item }) => (
              <ProjectIndexRow theme={theme} project={item} refresh={() => index.refetch()}
                open={section => { if (section && props.navigateProject) props.navigateProject(item.id, section); else { chooseProject(item.id); if (section) setTab(section as "Skills" | "Connectors"); } }} />
            )}
          />
        </>
      )}
    </View>
  );
}
