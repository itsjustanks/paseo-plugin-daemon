import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
export const renameProject = defineRpc({
  name: "daemon-link.projects.rename",
  input: z.object({
    projectId: z.string().min(1),
    expectedRoot: z.string(),
    name: z.string().trim().min(1).max(200),
  }),
  output: z.object({ name: z.string() }),
});
