import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const COMPARE_MAX_IMAGE_BYTES = 512 * 1024;
export const COMPARE_MAX_DIMENSION = 8192;
export const COMPARE_MAX_PIXELS = 8_000_000;

const reviewPath = z.string().min(1).max(512).refine((value) => {
  if (/[\p{Cc}\p{Cf}\\%:#?]/u.test(value)) return false;
  const parts = value.split("/");
  return parts[0] === "reviews" && parts.length >= 2 &&
    parts.every((part) => part !== "" && part !== "." && part !== "..") && /\.(png|jpe?g)$/i.test(value);
}, "Expected a relative reviews PNG or JPEG path.");

export const comparePairSchema = z.object({
  title: z.string().trim().min(1).max(200).default("Before and after"),
  before: reviewPath,
  after: reviewPath,
  review: z.object({
    asIs: z.string().trim().min(1).max(600),
    toBe: z.string().trim().min(1).max(600),
    evidence: z.array(z.string().trim().min(1).max(400)).min(1).max(8),
  }).strict().optional(),
}).strict().refine(({ before, after }) => before !== after, "Comparison paths must differ.");

export const compareImageRpc = defineRpc({
  name: "daemon-link.visual-compare.image",
  input: z.object({
    // GenUI replaces unsafe ID characters with underscores. Reject instead to avoid collisions.
    agentId: z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i),
    path: reviewPath,
  }).strict(),
  output: z.object({ uri: z.string().max(4 * Math.ceil(COMPARE_MAX_IMAGE_BYTES / 3) + 32)
    .regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/) }).strict(),
});
