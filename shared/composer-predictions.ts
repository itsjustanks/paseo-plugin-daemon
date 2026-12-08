import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const composerPredictionsSettings = defineSettings({
  id: "composer-predictions",
  scope: "host",
  version: 1,
  schema: z.object({ mode: z.enum(["automatic", "manual", "off"]).default("automatic") }),
});
