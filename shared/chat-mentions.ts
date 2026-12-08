import {defineRpc} from "@getpaseo/plugin";
import {z} from "zod";
import {HostsAttachmentItemSchema} from "./attachments";
const localId=z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
export const chatMentionSearch=defineRpc({name:"daemon-link.chat-mentions.search",
 input:z.object({query:z.string().max(200),excludeAgentId:localId.optional()}).strict(),
 output:z.object({items:z.array(z.object({id:localId,title:z.string(),workspace:z.string().optional()})),incomplete:z.boolean().optional()})});
export const chatMentionResolve=defineRpc({name:"daemon-link.chat-mentions.resolve",
 input:z.object({id:localId,excludeAgentId:localId.optional()}).strict(),output:z.object({item:HostsAttachmentItemSchema})});
