import { expect, it, vi } from "vitest";
const host = vi.hoisted(() => ({ api: vi.fn(), agent: vi.fn(), workspace: vi.fn(), setMetadata: vi.fn(), setPinned: vi.fn(), archive: vi.fn() }));
vi.mock("@getpaseo/plugin/client", () => ({ getPaseoClient: host.api }));
import { applyChatAction, renameWorkspace, horizontalSwipe, unreadField } from "../client/chat-sidebar-actions";
import type { ChatItem } from "../client/chat-sidebar-model";

it("writes the selected host and entity only, and surfaces rejected archive results", async () => {
  host.api.mockReturnValue({ agents:{ref:host.agent}, workspaces:{ref:host.workspace} });
  host.agent.mockReturnValue({setMetadata:host.setMetadata});
  host.workspace.mockReturnValue({setPinned:host.setPinned,archive:host.archive});
  const item = {ref:{id:"chat",hostId:"peer"},workspace:{id:"checkout",hostId:"peer"}} as ChatItem;
  await applyChatAction(item,"unread"); await applyChatAction(item,"read");
  expect(host.setMetadata.mock.calls).toEqual([[{[unreadField]:true}],[{[unreadField]:null}]]);
  await applyChatAction(item,"pin"); await applyChatAction(item,"unpin");
  expect(host.setPinned.mock.calls).toEqual([[true],[false]]);
  host.archive.mockResolvedValue({error:"Workspace busy"});
  await expect(applyChatAction(item,"archive")).rejects.toThrow("Workspace busy");
  expect(host.api.mock.calls.every(([id])=>id==="peer")).toBe(true);
  expect(host.agent).toHaveBeenCalledWith("chat"); expect(host.workspace).toHaveBeenCalledWith("checkout");
});
it("only captures deliberate horizontal swipes", () => {
  expect([[-60,4],[60,4],[8,1],[35,50]].map(([x,y])=>horizontalSwipe(x,y))).toEqual([true,true,false,false]);
});
it("pins and archives an empty genuine workspace using its own host without fabricating a chat", async () => {
  const item = {workspace:{id:"empty",hostId:"peer"}} as import("../client/chat-sidebar-model").WorkspaceItem;
  host.archive.mockResolvedValue({error:null});
  await applyChatAction(item,"pin"); await applyChatAction(item,"archive");
  expect(host.workspace).toHaveBeenLastCalledWith("empty");
  await expect(applyChatAction(item,"unread")).rejects.toThrow("no selected chat");
});

it("persists the selected workspace name using its own host", async () => {
  const setTitle = vi.fn().mockResolvedValue({title:"New name"});
  host.api.mockReturnValue({workspaces:{ref:host.workspace}});
  host.workspace.mockReturnValue({setTitle});
  await renameWorkspace({workspace:{id:"checkout",hostId:"peer"}} as never,"New name");
  expect(host.api).toHaveBeenLastCalledWith("peer");
  expect(host.workspace).toHaveBeenLastCalledWith("checkout");
  expect(setTitle).toHaveBeenCalledWith("New name");
});
