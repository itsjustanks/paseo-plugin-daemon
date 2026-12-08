import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const groupModes = ["Activity", "Recent", "Project", "Workspace", "Status"] as const;
export type GroupMode = (typeof groupModes)[number];
/** Additive defaults keep version-1 host documents readable without a migration. */
export const sidebarDisplaySchema = z.object({
  showWorkspace: z.boolean().default(false),
  showBranch: z.boolean().default(false),
  showProject: z.boolean().default(true),
  showHost: z.boolean().default(true),
  showTime: z.boolean().default(true),
  showAvatar: z.boolean().default(true),
  showProvider: z.boolean().default(false),
  showModel: z.boolean().default(false),
  density: z.enum(["compact", "comfortable"]).default("compact"),
  showFolders: z.boolean().default(true),
  showSectionCounts: z.boolean().default(true),
  stickySections: z.boolean().default(true),
});
export type SidebarDisplay = z.output<typeof sidebarDisplaySchema>;
export const defaultSidebarDisplay: SidebarDisplay = sidebarDisplaySchema.parse({});
/** Only this nested document resets. Grouping, pins, avatars and other documents survive. */
export function resetSidebarDisplay<T extends { display?: SidebarDisplay }>(values: T): T & { display: SidebarDisplay } {
  return { ...values, display: { ...defaultSidebarDisplay } };
}

export const chatPreferences = defineSettings({
  id: "chats-sidebar-display", scope: "host", version: 1,
  schema: z.object({
    display: sidebarDisplaySchema.default(defaultSidebarDisplay),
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
