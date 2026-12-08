import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { directoryEntry, directorySort } from "./project-directory";
import { DiskBrowserJob } from "./disk-browser";

const project = z.object({
  id: z.string(),
  name: z.string(),
  root: z.string(),
});
export type BrowserProject = z.infer<typeof project>;
export const projectIndex = defineRpc({
  name: "daemon-link.projects.index",
  input: z.object({}),
  output: z.object({ projects: z.array(project) }),
});
const target = z.object({
  projectId: z.string().min(1),
  path: z.string().max(4096),
});
export const projectCreateFolder = defineRpc({
  name: "daemon-link.projects.create-folder",
  input: target.extend({ name: z.string().trim().min(1).max(255) }),
  output: z.object({ path: z.string() }),
});
export const projectCreateFile = defineRpc({
  name: "daemon-link.projects.create-file",
  input: projectCreateFolder.input,
  output: z.object({ path: z.string() }),
});
export const projectDirectory = defineRpc({
  name: "daemon-link.projects.directory",
  input: target.extend({ offset: z.number().int().nonnegative().default(0), sort: directorySort.optional(), descending: z.boolean().optional(), snapshot: z.string().optional() }),
  output: z.object({
    entries: z.array(directoryEntry),
    snapshot: z.string().optional(), partial: z.boolean().optional(),
    total: z.number(),
    next: z.number().nullable(),
  }),
});
export const projectFile = defineRpc({
  name: "daemon-link.projects.file",
  input: target,
  output: z.object({
    text: z.string().nullable(),
    truncated: z.boolean(),
    revision: z.string().optional(),
    bytes: z.number(),
    image: z.string().optional(),
    message: z.string().optional(),
  }),
});
export const aiPlugins = defineRpc({
  name: "daemon-link.ai-plugins.list",
  input: z.object({}),
  output: z.object({
    plugins: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        description: z.string(),
        status: z.string(),
      })
    ),
    unavailable: z.array(z.string()),
  }),
});

export const projectMcp = defineRpc({
  name: "daemon-link.projects.mcp",
  input: z.object({ projectId: z.string().min(1) }),
  output: z.object({
    servers: z.array(z.object({ name: z.string(), source: z.string() })),
    unavailable: z.array(z.string()),
  }),
});

export const projectSearch = defineRpc({
  name: "daemon-link.projects.search",
  input: z.object({
    projectId: z.string().min(1),
    query: z.string().trim().min(1).max(256),
  }),
  output: z.object({ paths: z.array(z.string()), partial: z.boolean() }),
});
export const projectChange = defineRpc({
  name: "daemon-link.projects.change",
  input: target.extend({
    expected: z.string().regex(/^[a-f0-9]{64}$/),
    change: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("save"), text: z.string().max(65536) }),
      z.object({ kind: z.literal("remove"), confirmedPath: z.string().min(1) }),
    ]),
  }),
  output: z.object({ backup: z.string().optional() }),
});

export const projectMeasure = defineRpc({ name: "daemon-link.projects.measure-directory", input: target.extend({
  action: z.enum(["start", "status", "cancel"]), id: z.string().optional(),
}), output: DiskBrowserJob });
