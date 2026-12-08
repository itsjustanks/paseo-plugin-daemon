import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

/** Counts only: never return instruction text, provider environment or credentials. */
export const instructionDiagnostics = defineRpc({
  name: "instructions.diagnostics",
  input: z.object({}),
  output: z.object({ defaultChars: z.number(), appendedChars: z.number(), profiles: z.number(), profilesWithPrompts: z.number() }),
});
