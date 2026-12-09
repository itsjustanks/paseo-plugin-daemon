import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const syncWorkerProfiles = defineRpc({
  name: "profiles.sync-workers",
  input: z.object({ enableSpecialists: z.boolean().optional() }),
  output: z.object({ added: z.number(), upgraded: z.number(), available: z.number() }),
});
