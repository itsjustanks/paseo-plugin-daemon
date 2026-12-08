import { defineRpc, PluginAttachmentSearchPayloadSchema } from "@getpaseo/plugin";
import { z } from "zod";

export const DELEGATION_BOT_KEY = "personal-assistants.delegated-bot-id";
export const DELEGATION_TASK_KEY = "personal-assistants.delegation-task-id";

export const DELEGATION_SELECTION_KEY = "personal-assistants.delegation-selection";
export const delegationSelection = z.object({ id: z.string(), name: z.string() });

export const DELEGATION_STARTED_KIND = "bot-delegation-started";
export const delegationStarted = z.object({ name: z.string(), agentId: z.string() });

export const BOT_DELEGATION_ATTACHMENT = "bot-delegation";
export const botDelegationSearch = defineRpc({
  name: "bot-delegation-targets",
  input: z.object({ query: z.string().max(256) }),
  output: PluginAttachmentSearchPayloadSchema,
});

// Some providers append plain-text attachments to the user message.
export const DELEGATION_ATTACHMENT_LABEL = "Paseo Bots delegation target:";
