import { defineRpc, defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const secretsSettings = defineSettings({
  id: "secrets-mcp", scope: "host", version: 1,
  schema: z.object({ enabled: z.boolean().default(false) }),
});

export const secretsReadiness = defineRpc({
  name: "daemon-link.secrets.readiness",
  input: z.object({}),
  output: z.object({enabled: z.boolean(), ready: z.boolean()}),
});
