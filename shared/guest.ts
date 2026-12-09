import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
const scope = z.object({ agentId: z.string().min(1).max(256) });
const ok = z.object({ ok: z.literal(true) });
export const GuestTarget = z.discriminatedUnion("kind",[
  z.object({kind:z.literal("native"),id:z.string().min(1).max(256)}),
  z.object({kind:z.literal("workspace-chat"),id:z.string().min(1).max(256)}),
  z.object({kind:z.literal("provider"),id:z.string().min(1).max(256),parentAgentId:z.string().min(1).max(256)}),
]);
export type GuestTarget = z.infer<typeof GuestTarget>;

export const GUEST_LIFETIMES = ["1h", "4h", "24h", "until-revoked"] as const;
export type GuestLifetime = (typeof GUEST_LIFETIMES)[number];
export const GUEST_LIFETIME_DEFAULT = "4h" satisfies GuestLifetime;

export const guestStatus = defineRpc({ name: "daemon-link.guest.status", input: scope, output: z.object({
  active: z.boolean(), directAvailable: z.boolean().optional(), direct: z.boolean().optional(), live:z.boolean().default(false), expires: z.number().optional(), url: z.string().nullable(), state: z.string(),
  viewerCount: z.number().int().nonnegative().optional(),
  prompts: z.array(z.object({ id: z.string(), text: z.string(), state: z.enum(["pending", "sending", "sent", "unknown"]).default("pending") })),
}) });
export const guestCreate = defineRpc({ name: "daemon-link.guest.create", input: scope.extend({
  direct: z.boolean().default(false), pin: z.string().regex(/^\d{6,12}$/), live: z.boolean().default(false), targets: z.array(GuestTarget).max(4).default([]),
  lifetime: z.enum(GUEST_LIFETIMES).default(GUEST_LIFETIME_DEFAULT),
}), output: ok });
export const guestStop = defineRpc({ name: "daemon-link.guest.stop", input: scope, output: ok });
export const guestDismiss = defineRpc({ name: "daemon-link.guest.dismiss", input: scope.extend({ id: z.string().uuid() }), output: ok });
export const guestPublish = defineRpc({ name: "daemon-link.guest.publish", input: scope.extend({ text: z.string().trim().min(1).max(4000) }), output: ok });

export const guestApprove = defineRpc({ name: "daemon-link.guest.approve", input: scope.extend({ id: z.string().uuid() }), output: ok });

export const guestTargets = defineRpc({name:"daemon-link.guest.targets",input:scope,output:z.object({targets:z.array(z.object({target:GuestTarget,title:z.string()})).max(40)})});
