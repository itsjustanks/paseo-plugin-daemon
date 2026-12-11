import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const subscriptionOwner = defineRpc({
  name: "daemon-link.subscriptions.owner",
  input: z.object({}),
  output: z.object({
    mode: z.enum(["off", "standalone", "embedded", "pending", "unavailable"]),
    requested: z.boolean(),
  }),
});

export const setSubscriptionOwner = defineRpc({
  name: "daemon-link.subscriptions.configure",
  input: z.object({ enabled: z.boolean() }),
  output: subscriptionOwner.output,
});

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
