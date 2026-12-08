import { diffLines } from "diff";
import { isMap, isScalar, parseDocument } from "yaml";
import type { BotAgentConfig } from "../shared/bots";
import { skillFrontMatter } from "../shared/skill-markdown.ts";

export function skillMarkdownPreview(markdown: string): { body: string; metadata?: [string, string][] | string } {
  const header = skillFrontMatter.exec(markdown);
  if (!header) return { body: markdown };
  const body = markdown.slice(header[0].length);
  const { contents, errors } = parseDocument(header[1]);
  if (errors.length || !isMap(contents)) return { body, metadata: header[1] };
  const fields: [string, string][] = [];
  for (const { key, value } of contents.items) {
    if (!isScalar(key) || typeof key.value !== "string") return { body, metadata: header[1] };
    fields.push([key.value, String((isScalar(value) ? value.value : value) ?? "")]);
  }
  return { body, metadata: fields };
}

const agentErrorFields = {
  botAgentUnavailable: "provider",
  botProviderUnavailable: "provider",
  botModelUnavailable: "model",
  botThinkingUnavailable: "thinking",
  botModeUnavailable: "mode",
  botOptionsUnavailable: "options",
} as const;

export type AgentConfigError = keyof typeof agentErrorFields;

export function agentConfigErrorField(error: string) {
  return Object.hasOwn(agentErrorFields, error) ? agentErrorFields[error as AgentConfigError] : undefined;
}

export function changedAgentConfigError(error: string, before: BotAgentConfig | null | undefined,
  after: BotAgentConfig | null | undefined) {
  const field = agentConfigErrorField(error);
  if (!field) return false;
  if (before?.provider !== after?.provider) return true;
  switch (field) {
    case "provider": return false;
    case "model": return before?.model !== after?.model;
    case "thinking": return before?.model !== after?.model || before?.thinkingOptionId !== after?.thinkingOptionId;
    case "mode": return before?.modeId !== after?.modeId;
    case "options": return before?.model !== after?.model || before?.thinkingOptionId !== after?.thinkingOptionId ||
      before?.modeId !== after?.modeId || JSON.stringify(before?.options) !== JSON.stringify(after?.options);
  }
}

type DiffRow = {
  kind: "context" | "add" | "remove";
  text: string;
} | { kind: "gap" };

const contextLines = 3;

export function textDiff(before: string, after: string): DiffRow[] {
  if (before === after) return [];
  const changes = diffLines(before, after, { timeout: 100 }) ?? [
    { removed: true, added: false, value: before },
    { removed: false, added: true, value: after },
  ];
  const rows: DiffRow[] = [];
  for (const [index, { value, added, removed }] of changes.entries()) {
    if (!value) continue;
    const lines = value.replace(/\r?\n$/, "").split(/\r?\n/);
    if (added || removed) {
      for (const text of lines) rows.push({ kind: added ? "add" : "remove", text });
      continue;
    }
    const head = index > 0 ? Math.min(contextLines, lines.length) : 0;
    const tail = index < changes.length - 1 ? Math.max(head, lines.length - contextLines) : lines.length;
    function appendContext(start: number, end: number) {
      for (const text of lines.slice(start, end)) rows.push({ kind: "context", text });
    }
    appendContext(0, head);
    if (tail > head) rows.push({ kind: "gap" });
    appendContext(tail, lines.length);
  }
  return rows;
}
