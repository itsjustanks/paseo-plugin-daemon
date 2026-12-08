import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const secretsSettings = defineSettings({
  id: "secrets-mcp", scope: "host", version: 1,
  schema: z.object({ enabled: z.boolean().default(false) }),
});
