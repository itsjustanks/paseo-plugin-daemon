import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const approvalSettings = defineSettings({
  id: "bot-approvals",
  scope: "host",
  version: 1,
  schema: z.object({
    approveSkillChanges: z.boolean().default(false),
    approveTaskChanges: z.boolean().default(true),
    approveMcpChanges: z.boolean().default(true),
    autoExtractMemories: z.boolean().default(true),
  }),
});
