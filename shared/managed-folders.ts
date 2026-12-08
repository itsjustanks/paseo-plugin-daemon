import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const folderName = z.string().trim().min(1).max(80)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/, "Use letters, numbers, dots, hyphens or underscores.");
export const managedFolderSettings = defineSettings({ id: "managed-folders", scope: "host", version: 1,
  schema: z.object({ projectsRoot: z.string().trim().max(4096).default("") }) });
export const managedFolderStatus = defineRpc({ name: "machines.managed-folders.status", input: z.object({}),
  output: z.object({ root: z.string(), configured: z.boolean() }) });
export const createManagedFolder = defineRpc({ name: "machines.managed-folders.create",
  input: z.object({ name: folderName, expectedRoot: z.string().min(1) }),
  output: z.object({ directory: z.string(), workspaceId: z.string().nullable() }) });
export const attachManagedFolder = defineRpc({ name: "machines.managed-folders.attach",
  input: createManagedFolder.input, output: createManagedFolder.output });
