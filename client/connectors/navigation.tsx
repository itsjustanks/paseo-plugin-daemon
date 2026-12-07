import React from "react";
import { SectionTabs } from "../section-tabs";
import { MCP_NAME, TABS_META, TAB_ORDER, type TabId } from "../../shared/connectors/guide";
import { useTokens } from "./ui";

/**
 * Four tabs, one job each, in one row: Overview, Connectors, Projects and Help
 * (0.19.0). Icons are Lucide names drawn by the Paseo app; the words live in
 * shared/guide.ts. No intro block under the bar: the user found the stacked
 * headers messy, so each tab starts with its own content.
 */
export const TABS = TAB_ORDER.map((id) => ({ id, ...TABS_META[id] }));

/** The tab that stays lit for a section that isn't in the bar (adding with a link lives under Connectors). */
const TAB_FOR: Partial<Record<TabId, TabId>> = { transfer: "servers" };

export type SectionId = TabId;

export function TabBar({ active, onSelect }: { active: SectionId; onSelect(id: SectionId): void }) {
  const t = useTokens();
  return <SectionTabs tabs={TABS} active={TAB_FOR[active] ?? active} onSelect={onSelect}
    name={`${MCP_NAME} sections`} colors={t.color} compact={t.compact} />;
}
