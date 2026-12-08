import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

// Separate from display settings so folder edits cannot overwrite a concurrent sort save.
export const chatFolders = defineSettings({
  id: "chats-sidebar-folders", scope: "host", version: 1,
  schema: z.object({ folders: z.array(z.object({
    id: z.string().min(1).max(100), name: z.string().trim().min(1).max(60),
    workspaces: z.array(z.string()).default([]),
  })).default([]) }),
});
export type ChatFolder = z.infer<typeof chatFolders.schema>["folders"][number];
export function folderNameError(name: string, folders: readonly ChatFolder[], editing?: string) {
  if (!name.trim()) return "Enter a folder name.";
  if (name.trim().length > 60) return "Use 60 characters or fewer.";
  return folders.some(f => f.id !== editing && f.name.toLocaleLowerCase() === name.trim().toLocaleLowerCase()) ? "A folder with this name already exists." : "";
}
