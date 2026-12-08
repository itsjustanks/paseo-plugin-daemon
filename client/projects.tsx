import { useState } from "react";
import { FlatList, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useRpc, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import { projectIndex, projectMcp, type BrowserProject } from "../shared/project-browser";
import { mcpMatrix } from "../shared/connectors/contracts";
import { Button, Field, Meta, SPACE } from "./kit";
import { ProjectFiles } from "./project-files";
import { ProjectRow as Row, ProjectRetry as Retry } from "./project-row";
import { PageHeading } from "./page-heading";
import { SectionTabs } from "./section-tabs";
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
        ListEmptyComponent={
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
      paddingHorizontal: layout.compact ? SPACE.md : SPACE.section,
      paddingTop: layout.compact ? SPACE.md : SPACE.section, paddingBottom: SPACE.md, gap: SPACE.row }}>
      <PageHeading
        title={project?.name || "Projects"}
        caption={host.label}
        compact={layout.compact}
        colors={{ fg: c.foreground, muted: c.foregroundMuted, border: c.border }}
        action={
          project ? (
            <Button
              theme={theme}
              label="Projects"
              accessibilityLabel="Back to projects"
              icon="ArrowLeft"
              onPress={() => chooseProject()}
            />
          ) : undefined
        }
      />
      {project ? (
        <>
          <SectionTabs<(typeof tabs)[number]["id"]>
            tabs={tabs}
            name="Project sections"
            active={activeTab}
            onSelect={(value) => (props.navigateProject ? props.navigateProject(project.id, value) : setTab(value))}
            compact={layout.compact}
            colors={{ fg: c.foreground, muted: c.foregroundMuted, accent: c.accent, surface2: c.surface2 }}
          />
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
          <Field theme={theme} placeholder="Search projects or paths" value={query} onChangeText={search} />
          {index.isError && (
            <Retry theme={theme} label="Couldn’t load this host’s projects." retry={() => void index.refetch()} />
          )}
          <FlatList
            data={visible}
            keyExtractor={(p) => p.id}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              <Meta theme={theme}>
                {index.isPending ? "Loading projects…" : query ? "No matching projects." : "No registered projects."}
              </Meta>
            }
            renderItem={({ item }) => (
              <Row
                theme={theme}
                title={item.name}
                detail={item.root}
                icon="Folder"
                press={() => chooseProject(item.id)}
              />
            )}
          />
        </>
      )}
    </View>
  );
}
