import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const botOwnership = defineRpc({
  name: "daemon-link.bots.owner",
  input: z.object({}),
  output: z.object({ owner: z.enum(["superpowers", "standalone", "unsupported", "unavailable"]) }),
});
