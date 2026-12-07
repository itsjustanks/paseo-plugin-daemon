import { setTimeout, clearTimeout } from "node:timers";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { guestApprove, guestCreate, guestDismiss, guestPublish, guestStatus, guestStop } from "../shared/guest";
import { guestPage } from "./guest-page";
import { TunnelManager } from "./tunnels";

type Page = Awaited<ReturnType<typeof guestPage>>;
type Share = { page: Page; tunnel: TunnelManager; id: string; expires: number; workspaceId: string; timer: ReturnType<typeof setTimeout> };

export function registerGuestViews(server: PluginServerContext) {
  const shares = new Map<string, Share>();
  const creating = new Set<string>();
  const cancelled = new Set<string>();
  let closing = false;
  async function stop(agent: string) {
    if (creating.has(agent)) cancelled.add(agent);
    const share = shares.get(agent);
    if (share) {
      shares.delete(agent);
      clearTimeout(share.timer);
      await Promise.all([share.page.close(), share.tunnel.close()]);
    }
    return { ok: true as const };
  }
  server.handle(guestCreate, async ({ agentId, pin }, { paseo }) => {
    if (closing || creating.has(agentId) || shares.has(agentId) || creating.size + shares.size >= 4) throw Error("Close an existing guest view before starting another.");
    creating.add(agentId);
    let page: Page | undefined, tunnel: TunnelManager | undefined;
    try {
      const current = (await paseo.agents.ref(agentId).refresh())?.agent;
      if (!current?.workspaceId || current.archivedAt) throw Error("Open an active chat to share.");
      const expires = Date.now() + 4 * 3600_000;
      const listener = page = await guestPage(pin, expires);
      // The public gate can forward only to this exact guest-only server. No caller supplies an upstream port.
      tunnel = new TunnelManager(async port => {
        if (port !== listener.port || !listener.active()) throw Error("Guest listener unavailable.");
        return async () => listener.active();
      });
      const link = await tunnel.start({ port: listener.port, minutes: 240 });
      const stillOpen = (await paseo.agents.ref(agentId).refresh())?.agent;
      if (closing || cancelled.has(agentId) || !stillOpen || stillOpen.archivedAt) throw Error("This chat closed while sharing was starting.");
      const timer = setTimeout(() => { void stop(agentId); }, expires - Date.now());
      shares.set(agentId, { page, tunnel, id: link.id, workspaceId: current.workspaceId, expires, timer });
    } catch (error) { await Promise.all([page?.close(), tunnel?.close()]); throw error; }
    finally { creating.delete(agentId); cancelled.delete(agentId); }
    return { ok: true as const };
  });
  server.handle(guestStatus, ({ agentId }) => {
    const share = shares.get(agentId);
    if (!share) return { active: false, state: "closed", url: null, prompts: [] };
    const state = share.tunnel.list().find(link => link.id === share.id)?.state ?? "stopped";
    return { active: true, state, expires: share.expires, url: state === "connected" ? share.tunnel.open(share.id).url : null, prompts: [...share.page.prompts] };
  });
  server.handle(guestStop, ({ agentId }) => stop(agentId));
  server.handle(guestApprove, async ({ agentId, id }, { paseo }) => {
    const share = shares.get(agentId);
    const prompt = share?.page.prompts.find(p => p.id === id);
    if (!share?.page.active() || !prompt) throw Error("This suggestion is no longer available in this chat.");
    if (prompt.state === "sent") return { ok: true as const };
    if (prompt.state !== "pending") throw Error("Check the chat before taking further action on this suggestion.");
    prompt.state = "sending";
    const agent = paseo.agents.ref(agentId);
    try {
      const current = (await agent.refresh())?.agent;
      if (!current || current.archivedAt || !share.page.active()) throw Error("Guest view or chat closed.");
    } catch {
      prompt.state = "pending";
      throw Error("The chat could not be checked. No message was submitted.");
    }
    try {
      await agent.send(prompt.text, { messageId: prompt.id, activeTurnBehavior: "steer" });
      prompt.state = "sent";
      return { ok: true as const };
    } catch {
      prompt.state = "unknown";
      throw Error("Paseo did not acknowledge the message. Check this chat before sending it again.");
    }
  });
  server.handle(guestDismiss, ({ agentId, id }) => {
    const queue = shares.get(agentId)?.page.prompts;
    const index = queue?.findIndex(p => p.id === id) ?? -1;
    if (queue && index >= 0 && queue[index]?.state !== "sending") queue.splice(index, 1);
    return { ok: true as const };
  });
  server.handle(guestPublish, ({ agentId, text }) => {
    const share = shares.get(agentId);
    if (!share?.page.active()) throw Error("The guest view has ended.");
    share.page.publish(text);
    return { ok: true as const };
  });
  const offArchive = server.on?.("agent.archived", ({ agent }) => { void stop(agent.id); });
  const offClose = server.on?.("agent.closed", ({ agent }) => { void stop(agent.id); });
  const offWorkspace = server.on?.("workspace.archived", ({ workspace }) => {
    for (const [agent, share] of shares) if (share.workspaceId === workspace.id) void stop(agent);
  });
  return async () => { closing = true; offArchive?.(); offClose?.(); offWorkspace?.(); await Promise.all([...shares.keys()].map(stop)); };
}
