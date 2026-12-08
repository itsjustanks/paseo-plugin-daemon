import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
export const predictionDiagnostics = defineRpc({
  name: "predictions.diagnostics", input: z.object({}),
  output: z.object({ generator: z.enum(["running", "disabled", "unavailable", "unknown"]), claudeInstalled: z.boolean() }),
});
