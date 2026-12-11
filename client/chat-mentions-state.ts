import type { HostsAttachmentItem } from "../shared/attachments";

export const CHAT_MENTION_SOURCE = "hosts";
export type MentionComposer = {
  context: string;
  prompt: string;
  attachments: readonly { sourceId: string; item: HostsAttachmentItem }[];
  setPrompt(text: string): void;
  addAttachment(input: { sourceId: string; item: HostsAttachmentItem }): void;
};
export type MentionMarker = { start: number; text: string; query: string };
export function threadMarker(prompt: string): MentionMarker | null {
  const match = /(?:^|\s)(@thread:([^\r\n]*))$/.exec(prompt);
  if (!match || match[2].length > 200) return null;
  return {
    start: prompt.length - match[1].length,
    text: match[1],
    query: match[2].trim(),
  };
}
/** Normal discovery accepts a standalone trailing word, including an empty word.
 * A literal end assertion also rejects a token followed by a final newline.
 */
export function normalChatQuery(prompt: string): string | undefined {
  return /(?:^|\s)@([\p{L}\p{M}\p{N}_-]{0,200})(?![\s\S])/u.exec(prompt)?.[1];
}

export function supportsChatReference(context: string) {
  return context === "agent" || context === "draft" || context === "new-workspace";
}

/** Only attach to the original mounted composer. A creation draft has no focused agent handle. */
export function attachChatReference(
  read: () => MentionComposer | undefined,
  origin: MentionComposer,
  item: HostsAttachmentItem,
  marker: MentionMarker | null
): "attached" | "duplicate" | "stale" {
  if (read() !== origin || !supportsChatReference(origin.context)) return "stale";
  if (
    origin.attachments.some(
      (value) =>
        value.sourceId === CHAT_MENTION_SOURCE && value.item.id === item.id
    )
  )
    return "duplicate";
  if (!item.text.trim()) throw Error("This chat has no excerpt to attach.");
  // Server also bounds excerpts; defend this client boundary without reading more history.
  const prompt = origin.prompt;
  origin.addAttachment({
    sourceId: CHAT_MENTION_SOURCE,
    item: { ...item, text: item.text.slice(0, 16000) },
  });
  // addAttachment may publish a new snapshot. Never write via a stale handle or guess its identity.
  if (
    origin.context === "agent" && marker &&
    read() === origin &&
    origin.prompt === prompt &&
    prompt.slice(marker.start) === marker.text
  )
    origin.setPrompt(prompt.slice(0, marker.start));
  return "attached";
}
