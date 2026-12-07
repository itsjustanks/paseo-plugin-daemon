import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

import { launchSpec, presetName } from "./modal-setup";

export const sandboxName = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/);
export const sandboxRecord = z.object({
  name: sandboxName, chatId: z.string().optional(), size: presetName, spec: launchSpec.optional(), environmentId: z.string().min(1).optional(), generation: z.number().int().nonnegative(),
  phase: z.enum(["creating", "running", "pausing", "paused", "saving-exit", "snapshot-failed", "removing"]),
  lastSandboxId: z.string().optional(), exitImage: z.boolean().optional(),
  previousImages: z.array(z.string()).default([]), id: z.string().nullable(), image: z.string().nullable(),
});
export type SandboxRecord = z.infer<typeof sandboxRecord>;
export const sandboxList = defineRpc({ name: "daemon-link.sandboxes.list", input: z.object({}), output: z.array(sandboxRecord.extend({ syncUnavailable: z.boolean().optional() })) });
export const sandboxAccount = defineRpc({ name: "daemon-link.sandboxes.account", input: z.object({}), output: z.object({ connected: z.boolean() }) });
export const sandboxChange = defineRpc({ name: "daemon-link.sandboxes.change", input: z.object({ name: sandboxName, action: z.enum(["create", "pause", "resume", "remove"]), size: presetName.optional(), image: presetName.optional() }), output: z.object({ ok: z.literal(true) }) });
