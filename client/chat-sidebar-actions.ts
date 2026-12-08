import { getPaseoClient } from "@getpaseo/plugin/client";
import type { ChatItem, WorkspaceItem } from "./chat-sidebar-model";

export const unreadField = "daemon-link.chats.unread";
export type ChatAction = "pin" | "unpin" | "read" | "unread" | "archive";

// These handle methods are public in 0.20. Older hosts can still supply the view.
export async function applyChatAction(item: ChatItem | WorkspaceItem, action: ChatAction) {
  const api = getPaseoClient(item.workspace.hostId);
  if (action === "read" || action === "unread") {
    if (!item.ref) throw Error("This workspace has no selected chat.");
    const agent = api.agents.ref(item.ref.id) as { setMetadata?(patch: Record<string, boolean | null>): Promise<void> };
    if (!agent.setMetadata) throw Error("This host needs a newer Paseo version to save unread marks.");
    await agent.setMetadata({ [unreadField]: action === "unread" || null });
    return;
  }
  const workspace = api.workspaces.ref(item.workspace.id);
  if (action === "archive") {
    const result = await workspace.archive();
    if (result.error) throw Error(result.error);
    return;
  }
  const handle = workspace as typeof workspace & { setPinned?(pin: boolean): Promise<unknown> };
  if (!handle.setPinned) throw Error("This host needs a newer Paseo version to pin workspaces.");
  await handle.setPinned(action === "pin");
}

export const horizontalSwipe = (dx: number, dy: number) => Math.abs(dx) >= 32 && Math.abs(dx) > Math.abs(dy) * 1.6;

export async function renameWorkspace(item: WorkspaceItem, title: string) {
  await getPaseoClient(item.workspace.hostId).workspaces.ref(item.workspace.id).setTitle(title);
}
