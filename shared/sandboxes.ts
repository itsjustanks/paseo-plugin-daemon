import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const sandboxName = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/);
export const sizes = { Light: { cpu: 2, memoryMiB: 4096 }, Typecheck: { cpu: 4, memoryMiB: 16384 }, Build: { cpu: 4, memoryMiB: 32768 } } as const;
export const sandboxSize = z.enum(["Light", "Typecheck", "Build"]);
export const sandboxRecord = z.object({
  name: sandboxName, chatId: z.string().optional(), size: sandboxSize, generation: z.number().int().nonnegative(),
  phase: z.enum(["creating", "running", "pausing", "paused", "removing"]),
  previousImages: z.array(z.string()).default([]), id: z.string().nullable(), image: z.string().nullable(),
});
export type SandboxRecord = z.infer<typeof sandboxRecord>;
export const sandboxList = defineRpc({ name: "daemon-link.sandboxes.list", input: z.object({}), output: z.array(sandboxRecord) });
export const sandboxAccount = defineRpc({ name: "daemon-link.sandboxes.account", input: z.object({}), output: z.object({ connected: z.boolean() }) });
export const sandboxChange = defineRpc({ name: "daemon-link.sandboxes.change", input: z.object({ name: sandboxName, action: z.enum(["create", "pause", "resume", "remove"]), size: sandboxSize.optional() }), output: z.object({ ok: z.literal(true) }) });
