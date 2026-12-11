import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { comparePairSchema, compareImageRpc } from "./visual-compare";

const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const reviewCapture = defineRpc({
  name: "daemon-link.reviews.capture",
  input: compareImageRpc.input,
  output: compareImageRpc.output.extend({ hash: digest }),
});
const scope = z.object({ agentId: compareImageRpc.input.shape.agentId });
const target = scope.extend({ id: digest });
export const decisionSchema = z.object({
  verdict: z.enum(["approved", "changes-requested"]),
  reason: z.string().trim().min(1).max(1200),
});
export const reviewSchema = z.object({
  id: digest,
  pair: comparePairSchema,
  savedAt: z.string(),
  revision: z.number().int().nonnegative(),
  decision: decisionSchema.nullable(),
});
export type Review = z.infer<typeof reviewSchema>;
export const reviewQueryKey = (host: string, agent: string) =>
  ["daemon-link", host, agent, "design-reviews"] as const;
export const saveReview = defineRpc({
  name: "daemon-link.reviews.save",
  input: scope.extend({
    pair: comparePairSchema,
    beforeHash: digest,
    afterHash: digest,
  }),
  output: z.object({ id: digest }),
});
export const listReviews = defineRpc({
  name: "daemon-link.reviews.list",
  input: scope.extend({ offset: z.number().int().nonnegative().default(0) }),
  output: z.object({ items: z.array(reviewSchema), hasMore: z.boolean() }),
});
export const reviewImage = defineRpc({
  name: "daemon-link.reviews.image",
  input: target.extend({ side: z.enum(["before", "after"]) }),
  output: compareImageRpc.output,
});
export const decideReview = defineRpc({
  name: "daemon-link.reviews.decide",
  input: target.extend({
    revision: z.number().int().nonnegative(),
    decision: decisionSchema,
  }),
  output: reviewSchema,
});
export const decisionHistory = defineRpc({
  name: "daemon-link.reviews.history",
  input: target,
  output: z.array(
    decisionSchema.extend({
      at: z.string(),
      revision: z.number().int().positive(),
    }),
  ),
});
