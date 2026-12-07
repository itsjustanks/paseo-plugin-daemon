import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const chatBudgets = defineSettings({
  id: "chat-spend-warnings", version: 1, scope: "host",
  schema: z.object({ limits: z.record(z.string(), z.number().positive().finite()).default({}) }),
});

export function parseBudget(text: string) {
  const trimmed = text.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) return null;
  const amount = Number(trimmed);
  return amount > 0 && Number.isSafeInteger(Math.round(amount * 100)) ? amount : null;
}

export function budgetNotice(limit: number | undefined, dollars: number | null) {
  if (!limit || dollars === null) return null;
  if (dollars >= limit) return "At or above budget";
  if (dollars / limit >= 0.8) return "Approaching budget";
  return null;
}
