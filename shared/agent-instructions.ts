import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const agentInstructions = defineSettings({
  id: "agent-instructions",
  scope: "host",
  version: 1,
  schema: z.object({ defaultPrompt: z.string().max(64000).default("") }),
});
