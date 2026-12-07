import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { skillsWorkspace } from "../shared/memories/skill-contracts";
import { KEY } from "./memories/freshness";
import { canOpenScreen } from "./memories/screens";
import { openSkills } from "./memories/skills-nav";
import { Button, Meta, RADIUS, SPACE, TYPE } from "./kit";
import { ResourceToolbar } from "./resource-table";

export function WorkspaceSkillFinder({ theme, hostId, workspaceId }: { theme: PluginTheme; hostId: string; workspaceId: string }) {
  const read = useRpc(skillsWorkspace);
  const { data, isError } = useQuery({ queryKey: [KEY, hostId, "skills", "workspace", workspaceId], queryFn: () => read({ workspaceId }), retry: 1 });
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(5);
  if (!data) return <Meta theme={theme}>{isError ? "Could not read skills for this workspace." : "Reading workspace skills…"}</Meta>;
  const words = query.trim().toLowerCase().split(/\s+/);
  const recent = new Set(data.used.map(row => row.skillId));
  const folder = data.directory.toLowerCase().split(/[/\\]/).pop() ?? "";
  const enabled = data.agents.flatMap(({ agent, skills }) => skills.filter(s => s.state !== "off" && !s.shadows.some(shadow => shadow.agent === agent && shadow.state === "skipped")));
  const unique = new Map(enabled.map(s => [s.skillId, s]));
  const rank = (skill: (typeof enabled)[number]) => {
    if (skill.scope === "project") return 0;
    if (recent.has(skill.skillId)) return 1;
    if (skill.name.toLowerCase().split(/[^a-z0-9]+/).some(word => word.length >= 3 && folder.split(/[^a-z0-9]+/).includes(word))) return 2;
    return 3;
  };
  const matches = [...unique.values()].filter(s => words.every(word => (s.name + " " + s.description).toLowerCase().includes(word)))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  return <View style={{ gap: SPACE.sm }}>
    <ResourceToolbar theme={theme} label="Search skills for this workspace" search={query} onSearch={value => { setQuery(value); setLimit(5); }} />
    <Meta theme={theme}>{matches.length ? `Showing ${Math.min(limit, matches.length)} of ${matches.length} available skills` : "No matching skills in this workspace."}</Meta>
    {matches.slice(0, limit).map(skill => <Pressable key={skill.skillId} accessibilityRole="button" accessibilityLabel={skill.name}
      disabled={!canOpenScreen()} accessibilityState={{ disabled: !canOpenScreen() }} onPress={() => openSkills({ tab: "skills", skillId: skill.skillId })}
      style={({ pressed }) => ({ minHeight: 44, gap: SPACE.hair, borderRadius: RADIUS.control, padding: SPACE.sm, backgroundColor: pressed ? theme.colors.surface2 : theme.colors.surface1 })}>
      <Text style={{ ...TYPE.item, color: theme.colors.foreground }}>{skill.name}</Text>
      {skill.description ? <Text style={{ ...TYPE.secondary, color: theme.colors.foreground }}>{skill.description}</Text> : null}
      <Meta theme={theme}>{skill.scope === "project" ? "This project" : recent.has(skill.skillId) ? "Recently used here" : "All projects"}</Meta>
    </Pressable>)}
    {matches.length > limit && <Button theme={theme} label="Show more skills" onPress={() => setLimit(limit + 5)} />}
  </View>;
}
