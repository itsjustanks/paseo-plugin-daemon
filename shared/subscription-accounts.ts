import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

const quotaWindow = z.object({
  label: z.string(), remainingPct: z.number().min(0).max(100).nullable(), resetsAt: z.string().nullable(),
});

export const subscriptionQuotas = defineRpc({
  name: "daemon-link.subscriptions.quotas",
  input: z.object({ refresh: z.boolean().optional() }),
  output: z.object({ accounts: z.array(z.object({
    id: z.string(), source: z.string(), label: z.string(), status: z.enum(["available", "unavailable", "error"]),
    observedAt: z.string().nullable().optional(), windows: z.array(quotaWindow),
  })) }),
});
