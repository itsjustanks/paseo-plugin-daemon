import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const connectorSummary = defineRpc({
  name: "daemon-link.connectors.summary",
  input: z.object({}),
  output: z.object({
    report: z.object({
      checkedAt: z.string(),
      total: z.number().int().nonnegative(),
      healthy: z.number().int().nonnegative(),
      signIn: z.number().int().nonnegative(),
    }).nullable(),
  }),
});
