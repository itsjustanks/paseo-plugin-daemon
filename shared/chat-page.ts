import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

const scope = z.object({ agentId: z.string().min(1).max(256) });
export const PAGE_BYTES = 512 * 1024;
export const readChatPage = defineRpc({
  name: "daemon-link.pages.read",
  input: scope,
  output: z.object({ path: z.string(), html: z.string().nullable(), revision: z.string().nullable() }),
});
export const prepareChatPage = defineRpc({
  name: "daemon-link.pages.prepare",
  input: scope,
  output: z.object({ path: z.string() }),
});

export function pageAuthorPrompt(path: string) {
  return [
    "Create or update this chat’s persistent Tools page using our conversation.",
    "Use tools_chat_page to read and save against its current revision when available. Otherwise read any existing page first. Save one self-contained HTML document to " + JSON.stringify(path) + " (512 KiB maximum).",
    "Keep the result, evidence and open decisions readable on a phone. Embed assets and keep interactions local.",
    "Use the Generative UI extension for the inline companion: call render_ui if available or return a fenced ui block. Use measured data for comparisons and decisions. For an interactive HTML copy on supported clients use a fenced app block.",
    "Keep the chat response short. Use the page when there is an artifact worth revisiting.",
  ].join(" ");
}
