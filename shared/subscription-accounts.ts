import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

const quotaWindow = z.object({
  label: z.string(), remainingPct: z.number().min(0).max(100).nullable(), resetsAt: z.string().nullable(),
});

export const subscriptionQuotas = defineRpc({
  name: "daemon-link.subscriptions.quotas",
  input: z.object({}),
  output: z.object({ accounts: z.array(z.object({
    id: z.string(), source: z.string(), label: z.string(), status: z.enum(["available", "unavailable", "error"]),
    windows: z.array(quotaWindow),
  })) }),
});
