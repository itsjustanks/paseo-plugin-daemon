import { setTimeout, clearTimeout } from "node:timers";
import type { PluginServerContext } from "@getpaseo/plugin/server";
import { guestApprove, guestCreate, guestDismiss, guestPublish, guestStatus, guestStop, guestTargets, type GuestTarget } from "../shared/guest";
import { redactSecrets } from "../shared/redaction";
import { join } from "node:path";
import { homedir } from "node:os";
import { guestPage, type GuestChat } from "./guest-page";
import { TunnelManager } from "./tunnels";

type Page = Awaited<ReturnType<typeof guestPage>>;
type Share = { targets:GuestTarget[]; live:boolean; page: Page; tunnel: TunnelManager; id: string; expires: number; workspaceId: string; timer: ReturnType<typeof setTimeout> };

type Reader=(root:string,targets:readonly GuestTarget[]|null,hostId?:string)=>Promise<{targets:{target:GuestTarget;title:string}[];chats:GuestChat[]}>;
/** Bound and redact before handing any data to the guest-only listener. */
export function guestProjection(chats:readonly GuestChat[]):GuestChat[] {
  const visible=chats.slice(0,5),budget=Math.floor(32_000/Math.max(1,visible.length));
  return visible.map(chat=>{let remaining=budget;return ({title:redactSecrets(chat.title).slice(0,160),status:["running","initializing","completed","failed","canceled","idle","closed","error"].includes(chat.status)?chat.status:"idle",
    messages:[...chat.messages.slice(-60)].reverse().flatMap(message=>{
      if(!["user","assistant"].includes(message.role)||remaining<=0)return [];
      const text=redactSecrets(message.text).slice(0,Math.min(2000,remaining));remaining-=text.length;
      return [{role:message.role,text}];
    }).reverse()});});
}
export function registerGuestViews(server: PluginServerContext, reader?:Reader) {
  const home=process.env.PASEO_HOME || join(homedir(),".paseo");
  const read:Reader=(...args)=>{reader ??= require("@superpowers/bots/provider-children").guestReader(home);return reader!(...args);};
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
  server.handle(guestCreate, async ({ agentId, pin, live=false, targets=[] }, { paseo }) => {
    if (closing || creating.has(agentId) || shares.has(agentId) || creating.size + shares.size >= 4) throw Error("Close an existing guest view before starting another.");
    creating.add(agentId);
    let page: Page | undefined, tunnel: TunnelManager | undefined;
    try {
      const current = (await paseo.agents.ref(agentId).refresh())?.agent;
      if (!current?.workspaceId || current.archivedAt) throw Error("Open an active chat to share.");
      const expires = Date.now() + 4 * 3600_000;
      const hostId=(paseo.agents.ref(agentId) as {address?:{serverId:string}}).address?.serverId;
      if(!live && targets.length)throw Error("Enable live conversation before selecting subchats.");
      const authorize=async()=>{
        const ids=new Set(targets.map(target=>target.kind==="native"?target.id:target.parentAgentId));
        for(const id of ids){const permitted=(await paseo.agents.ref(id).refresh())?.agent;if(!permitted || permitted.archivedAt)throw Error("Selected subchat is unavailable.");}
      };
      if(live)await authorize();
      if(live)await read(agentId,targets,hostId); // Validate explicit scope before opening a public link.
      const source=live ? async()=>{
        const active=(await paseo.agents.ref(agentId).refresh())?.agent;
        if(!active || active.archivedAt || active.workspaceId!==current.workspaceId)throw Error("Shared chat is unavailable.");
        await authorize();
        return guestProjection((await read(agentId,targets,hostId)).chats);
      } : undefined;
      const listener = page = await guestPage(pin, expires,source);
      // The public gate can forward only to this exact guest-only server. No caller supplies an upstream port.
      tunnel = new TunnelManager(async port => {
        if (port !== listener.port || !listener.active()) throw Error("Guest listener unavailable.");
        return async () => listener.active();
      });
      const link = await tunnel.start({ port: listener.port, minutes: 240 });
      const stillOpen = (await paseo.agents.ref(agentId).refresh())?.agent;
      if (closing || cancelled.has(agentId) || !stillOpen || stillOpen.archivedAt || stillOpen.workspaceId!==current.workspaceId) throw Error("This chat closed while sharing was starting.");
      const timer = setTimeout(() => { void stop(agentId); }, expires - Date.now());
      shares.set(agentId, { targets, live, page, tunnel, id: link.id, workspaceId: current.workspaceId, expires, timer });
    } catch (error) { await Promise.all([page?.close(), tunnel?.close()]); throw error; }
    finally { creating.delete(agentId); cancelled.delete(agentId); }
    return { ok: true as const };
  });
  server.handle(guestTargets,async({agentId},{paseo})=>{
    const ref=paseo.agents.ref(agentId),current=(await ref.refresh())?.agent;
    if(!current?.workspaceId || current.archivedAt)throw Error("Open an active chat to choose descendants.");
    const hostId=(ref as {address?:{serverId:string}}).address?.serverId;
    const permitted=[];
    for(const item of (await read(agentId,null,hostId)).targets){
      try{const id=item.target.kind==="native"?item.target.id:item.target.parentAgentId;
        const target=(await paseo.agents.ref(id).refresh())?.agent;if(target && !target.archivedAt)permitted.push(item);
      }catch{/* A catalog item must also be readable through this caller's public SDK scope. */}
    }
    return {targets:permitted};
  });
  server.handle(guestStatus, ({ agentId }) => {
    const share = shares.get(agentId);
    if (!share) return { active: false, state: "closed", url: null, prompts: [] };
    const state = share.tunnel.list().find(link => link.id === share.id)?.state ?? "stopped";
    return { active: true, live:share.live, state, expires: share.expires, url: state === "connected" ? share.tunnel.open(share.id).url : null, prompts: [...share.page.prompts] };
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
      if (!current || current.archivedAt || current.workspaceId!==share.workspaceId || !share.page.active()) throw Error("Guest view or chat closed.");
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
  const revoke=(id:string)=>{
    void stop(id);
    for(const [root,share] of shares)if(share.targets.some(target=>target.kind==="native"?target.id===id:target.parentAgentId===id))void stop(root);
  };
  const offArchive = server.on?.("agent.archived", ({ agent }) => { revoke(agent.id); });
  const offClose = server.on?.("agent.closed", ({ agent }) => { revoke(agent.id); });
  const offWorkspace = server.on?.("workspace.archived", ({ workspace }) => {
    for (const [agent, share] of shares) if (share.workspaceId === workspace.id) void stop(agent);
  });
  return async () => { closing = true; offArchive?.(); offClose?.(); offWorkspace?.(); await Promise.all([...shares.keys()].map(stop)); };
}
