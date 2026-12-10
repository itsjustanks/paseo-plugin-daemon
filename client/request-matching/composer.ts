import { byteLength, references, type MatchingSettings, type SkillMetadata } from "../../shared/request-matching";
export type Draft = { context: string; prompt: string; setPrompt(text: string): void };
export type Access = (selector: { agentId: string } | { focused: true }) => readonly Draft[];
/** Synchronous fresh reads; no focus, cross-chat writes, sends, or attachment changes. */
export function applyMatches(access: Access | undefined, agentId: string, baseline: string, prompt: string, skills: SkillMetadata[], settings: MatchingSettings): boolean {
  if (!access || !settings.enabled || !skills.length || skills.length > settings.maxMatches) return false;
  const text = references(skills);
  if (byteLength(text) > settings.maxBytes) return false;
  const [mine] = access({ agentId });
  const [focused] = access({ focused: true });
  if (!mine || mine !== focused || mine.context !== "agent" || mine.prompt !== baseline) return false;
  // Slash arguments may seed an empty draft. Never replace existing human text.
  if (baseline !== prompt && baseline !== "") return false;
  mine.setPrompt(prompt + text);
  return true;
}
