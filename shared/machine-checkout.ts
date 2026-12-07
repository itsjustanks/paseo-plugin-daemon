import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

const workspaceId = z.string().min(1).max(200);
export const checkoutSchema = z.object({
  directory: z.string(), state: z.enum(["git", "folder", "unknown"]),
  branch: z.string().nullable(), commit: z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/).nullable(),
  setupFiles: z.array(z.string()).nullable(),
  tracked: z.number().int().nonnegative(), untracked: z.number().int().nonnegative(),
});
export type Checkout = z.infer<typeof checkoutSchema>;

export const chatCheckout = defineRpc({ name: "daemon-link.chat-checkout",
  input: z.object({ agentId: workspaceId }), output: checkoutSchema });
export const workspaceCheckout = defineRpc({ name: "daemon-link.workspace-checkout",
  input: z.object({ workspaceId }), output: checkoutSchema });
export const peerCheckout = defineRpc({ name: "daemon-link.peer-checkout",
  input: z.object({ serverId: workspaceId, workspaceId }), output: checkoutSchema });

export function compareCheckouts(source: Checkout, target: Checkout): string {
  if (!source.commit || !target.commit) return "A commit comparison is unavailable.";
  if (source.commit !== target.commit) return "Different commits. Commands will use the destination revision.";
  if (source.tracked || source.untracked || target.tracked || target.untracked)
    return "Same commit. Working changes may differ between these folders.";
  return "Same commit. Git reports both working trees clean.";
}
