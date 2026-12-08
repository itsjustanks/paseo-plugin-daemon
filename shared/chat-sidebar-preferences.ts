import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const groupModes = ["Activity", "Recent", "Project", "Workspace", "Status"] as const;
export type GroupMode = (typeof groupModes)[number];
export const chatPreferences = defineSettings({
  id: "chats-sidebar-display", scope: "host", version: 1,
  schema: z.object({
    group: z.enum(groupModes).default("Activity"),
    // Full row keys include host IDs, so equal workspace IDs never collide.
    pinnedOrder: z.array(z.string()).default([]),
    avatars: z.record(z.string(), z.string().max(2048).refine(validAvatar)).default({}),
  }),
});

export function validAvatar(text: string) {
  if (!text) return true;
  if (text.startsWith("https://")) {
    try { const url = new URL(text); return !!url.hostname && !url.username && !url.password; } catch { return false; }
  }
  return Array.from(text).length <= 6 && !/[\s/:]/u.test(text);
}
