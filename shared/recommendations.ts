import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const recommendations = [
  { id: "genui", source: "anh-chu/genui", name: "Generative UI", detail: "Show interactive cards inside chats." },
  { id: "tree-sidebar", source: "nightwatcher314/tree-sidebar", name: "Tree Sidebar", detail: "Follow agents and their children across projects and worktrees." },
  { id: "paseo-plugin-later", source: "anh-chu/later", name: "Later", detail: "Schedule a message in the current chat with /later." },
  { id: "zerosub", source: "kapybara-org/zerosub", name: "ZeroSub", detail: "Manage multiple provider accounts." },
  { id: "personal-assistants", source: "zwmmm/personal-assistants", name: "Paseo Bots", detail: "Run personal assistants on this host." },
  { id: "beautiful-chat", source: "aborakati/beautiful-chat", name: "Beautiful Chat", detail: "Customize how conversations look." },
  { id: "remote-browser", source: "sbhas2k/remote-browser", name: "Remote Browser", detail: "Use a browser on a connected machine." },
  { id: "computer-use", source: "kevinle128/computer-use", name: "Computer Use", detail: "Interact with the host desktop." },
  { id: "design-canvas", source: "961853266hyt/design-canvas", name: "Design canvas", detail: "View designs on a canvas." },
  { id: "folder", source: "jjayjackie/folder", name: "Folder", detail: "Organize projects into folders." },
  { id: "paseo-doc-viewer", source: "nkwib/doc-viewer", name: "PDF and Office viewer", detail: "Preview documents in a workspace." },
  { id: "paseo-sidechat", source: "moyf/sidechat", name: "Side Chat", detail: "Open a conversation alongside your work." },
  { id: "progress", source: "stevecastaneda/progress", name: "Progress", detail: "Track work across sessions." },
  { id: "prompt-suggestions", source: "961853266hyt/prompt-suggestions", name: "Prompt suggestions", detail: "See suggested prompts while composing." },
  { id: "usage-auto-resume", source: "babo-jeonguk/usage-auto-resume", name: "Usage Auto Resume", detail: "Resume work when provider limits reset." },
  { id: "session-ids", source: "xrsec/session-ids", name: "Session IDs", detail: "Look up the IDs for your sessions." },
] as const;

const recommendationId = z.enum(recommendations.map(item => item.id));
export type RecommendationId = z.infer<typeof recommendationId>;
const state = z.enum(["available", "running", "disabled", "installed"]);
export const installedPlugins = defineRpc({
  name: "daemon-link.plugins.installed", input: z.object({}),
  output: z.array(z.object({ id: z.string(), name: z.string(), description: z.string(), status: z.string() })),
});
export const recommendedPlugins = defineRpc({
  name: "daemon-link.recommendations.list", input: z.object({ includeLater: z.boolean().optional() }),
  output: z.array(z.object({ id: recommendationId, state, installedId: z.string().optional() })),
});
export const installRecommendation = defineRpc({
  name: "daemon-link.recommendations.install", input: z.object({ id: recommendationId }),
  output: z.object({ id: recommendationId, state }),
});
