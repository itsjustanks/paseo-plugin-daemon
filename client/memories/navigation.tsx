import React from "react";
import { SectionTabs, type SectionTab } from "../section-tabs";
import { PLAIN } from "../../shared/memories/plain";
import { usePlain } from "./mode";
import { TABS, type SectionId } from "./tabs";
import { useTokens } from "./ui";

export { TABS, type SectionId };

export type TabDef<Id extends string> = SectionTab<Id>;

export function TabBarOf<Id extends string>({ tabs, active, onSelect, name }: { tabs: readonly TabDef<Id>[]; active: Id; onSelect(id: Id): void; name: string }) {
  const t = useTokens();
  return <SectionTabs tabs={tabs} active={active} onSelect={onSelect} name={name} colors={t.color} compact={t.compact} />;
}

export function TabBar({ active, onSelect }: { active: SectionId; onSelect: (id: SectionId) => void }) {
  const plain = usePlain();
  const tabs = TABS.map((tab) => ({ id: tab.id, icon: tab.icon, label: plain ? PLAIN.tabLabels[tab.id] : tab.label }));
  return <TabBarOf tabs={tabs} active={active} onSelect={onSelect} name="Memories sections" />;
}
