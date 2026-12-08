import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

// Provider sessions have their own identifiers and are not Paseo agent refs.
const child = z.object({ id: z.string(), parent: z.string().nullable(), title: z.string(), status: z.string() });
export type ProviderChild = z.infer<typeof child>;
export const providerChildren = defineRpc({
  name: "daemon-link.sidebar.provider-children",
  input: z.object({ agentId: z.string().min(1), workspaceId: z.string().min(1), hostId: z.string().min(1) }),
  output: z.object({ children: z.array(child) }),
});

export const renameChat = defineRpc({
  name: "daemon-link.sidebar.rename-chat",
  input: z.object({ agentId: z.string().min(1), workspaceId: z.string().min(1), hostId: z.string().min(1), title: z.string().trim().min(1) }),
  output: z.object({ title: z.string() }),
});
