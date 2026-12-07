import React, { useState } from "react";
import { useSettings } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { budgetNotice, chatBudgets, parseBudget } from "../shared/chat-budget";
import { formatUsd } from "../shared/chat-burn";
import { Button, Disclosure, Field, Meta, Note, Row } from "./kit";

export function ChatBudget({ theme, agentId, dollars }: { theme: PluginTheme; agentId: string; dollars: number | null }) {
  const settings = useSettings(chatBudgets);
  const [draft, setDraft] = useState<string | null>(null);
  if (settings.status === "loading") return <Meta theme={theme}>Loading budget…</Meta>;
  if (settings.status !== "ready") return <Button theme={theme} label="Reload budget" onPress={settings.reload} />;
  const { limits } = settings.values;
  const current = limits[agentId];
  const text = draft ?? (current === undefined ? "" : String(current));
  const amount = parseBudget(text);
  const notice = budgetNotice(current, dollars);
  const save = async (limit: number | null) => {
    const next = { ...limits };
    if (limit === null) delete next[agentId];
    else next[agentId] = limit;
    if (await settings.save({ limits: next }, settings.revision)) setDraft(null);
  };
  return <>
    {notice && <Note theme={theme} tone="warning">{notice} · {formatUsd(dollars!)} of {formatUsd(current!)} reported.</Note>}
    <Disclosure theme={theme} label={current ? "Chat budget · " + formatUsd(current) : "Set a chat budget"}>
      <Field theme={theme} label="Budget in USD" value={text} onChangeText={setDraft} placeholder="e.g. 10.00" />
      <Meta theme={theme}>Tools flags this chat at 80% and 100% of its budget when the provider reports a numeric session cost.</Meta>
      {text && amount === null ? <Meta theme={theme}>Enter a positive dollar amount with up to two decimal places.</Meta> : null}
      <Row>
        <Button theme={theme} label="Save budget" disabled={settings.saving || !amount || amount === current} onPress={() => { if (amount) void save(amount); }} />
        {current !== undefined && <Button theme={theme} label="Remove budget" disabled={settings.saving} onPress={() => { void save(null); }} />}
      </Row>
      {settings.saveError && <><Note theme={theme} tone="warning">{settings.saveError}</Note><Button theme={theme} label="Reload budget" onPress={settings.reload} /></>}
    </Disclosure>
  </>;
}
