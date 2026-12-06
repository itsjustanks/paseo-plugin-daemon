import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const credentialLabel = z.object({ name: z.string().min(1).max(256), kind: z.enum(["secret", "ssh", "ftp", "login"]) });
export const envCatalogue = defineRpc({ name: "daemon-link.credentials.list", input: z.object({}), output: z.object({ available: z.boolean(), entries: z.array(credentialLabel) }) });
