import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

/** Host owners choose whether to add the shared-computer workflow at launch. */
export const resourceGuidanceSettings = defineSettings({
  id: "resource-guidance",
  scope: "host",
  version: 1,
  schema: z.object({ enabled: z.boolean().default(false) }),
});
