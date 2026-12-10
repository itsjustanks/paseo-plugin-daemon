import React from "react";
import { useSettings } from "@getpaseo/plugin/client";
import { agentControlsSettings } from "../../shared/agent-controls";
import { librarySkills, savedSkillSections, skillLocationRows, SKILL_LIBRARY_SCOPES, type SkillLibraryScope } from "../../shared/memories/skills-library";
import { QueryState } from "./data";
import { useSkillsInventory } from "./skills-data";
import type { SkillsPlace } from "./skills-nav";
import { openSkillCategorySettings, screenParamsOn } from "./screens";
import { Button, Card, Disclosure, Field, Meta, Pills, Row, SectionTitle } from "./ui";

/** Read only: topic assignments come from this host's existing agent-controls settings. */
export function SkillsSections({ hostId, scope, search, onGo }: { hostId: string; scope: SkillLibraryScope; search: string; onGo: (place: SkillsPlace) => void }) {
  const inventory = useSkillsInventory(hostId);
  const settings = useSettings(agentControlsSettings);
  const categories = settings.status === "ready" ? settings.values.categories : undefined;
  const shown = librarySkills(inventory.data?.skills ?? [], scope, search);
  const sections = savedSkillSections(shown, categories);
  const context = { scope, search };
  return <>
    <SectionTitle icon="Layers">Sections</SectionTitle>
    <Meta>Saved topics on this host. Skills without a saved assignment appear under Unclassified.</Meta>
    {settings.status !== "ready" || !categories ? <Meta>{settings.status === "loading"
      ? "Loading saved sections. Installed skills remain browsable under Unclassified."
      : "Saved sections are unavailable on this host. Installed skills remain browsable under Unclassified."}</Meta> : null}
    <Pills label="Section scope" options={SKILL_LIBRARY_SCOPES} value={scope} onChange={scope => onGo({ tab: "sections", search, scope })} />
    <Field label="Find a skill in sections" clearLabel="Clear section search" value={search} placeholder="Search installed skills"
      onChangeText={search => onGo({ tab: "sections", scope, search: search.slice(0, 500) })} />
    {screenParamsOn() ? <Button label="Open category classifier" onPress={openSkillCategorySettings} /> : null}
    <Meta>Manage saved categories and classifier suggestions in Tools → Settings → Agent controls → Skill categories.</Meta>
    <QueryState query={inventory} what="skill sections" />
    {inventory.data && !shown.length ? <Meta>No installed skills match this scope and search.</Meta> : null}
    {sections.map(section => <Disclosure key={`${section.unclassified}:${section.name}`} title={`${section.name} (${section.subsections.reduce((n, child) => n + child.skills.length, 0)})`}>
      {section.subsections.map(subsection => <Disclosure key={subsection.name} title={`${subsection.name} (${subsection.skills.length})`} open>
        <Card padded={false}>
          {subsection.skills.flatMap(skill => skillLocationRows(skill).map((location, index) => <Row key={`${skill.id}:${index}`}
            title={skill.name} subtitle={location.path}
            meta={<Meta>{[skill.scope, location.root, location.accountId ? `Account: ${location.accountId}` : "", location.link ? `Links to ${skill.path}` : ""].filter(Boolean).join(" · ")}</Meta>}
            onPress={() => onGo({ tab: "skills", skillId: skill.id, from: "sections", ...context })} />))}
        </Card>
      </Disclosure>)}
    </Disclosure>)}
  </>;
}
