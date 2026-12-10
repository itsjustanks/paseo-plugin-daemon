import { setTimeout, clearTimeout } from "node:timers";
import type { PluginHandlerContext, PluginServerContext } from "@getpaseo/plugin/server";
import { GUEST_LIFETIME_DEFAULT, guestApprove, guestCreate, guestDismiss, guestPublish, guestStatus, guestStop, guestTargets, type GuestTarget } from "../shared/guest";
import { redactSecrets } from "../shared/redaction";
import { join } from "node:path";
import { homedir } from "node:os";
import { guestPage, type GuestChat, type GuestQueueState, type ObserveGuestChanges } from "./guest-page";
import { runningPaseoVersion } from "./connectors/paseo-version";
import { GuestTunnel } from "./tunnels";

type Page = Awaited<ReturnType<typeof guestPage>> & { viewerCount?(): number };
type Share = { targets:GuestTarget[]; live:boolean; direct:boolean; page: Page; tunnel: GuestTunnel; id: string; expires?: number; workspaceId: string; timer?: ReturnType<typeof setTimeout> };
type Creating = { cancelled: boolean; page?: Page; tunnel?: GuestTunnel };
const hours = { "1h": 1, "4h": 4, "24h": 24 };

// The public non-agent queue option first shipped in Paseo 0.18.2.
function supportsGuestQueue() {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:$|\+)/.exec(runningPaseoVersion() ?? "");
  if (!match) return false;
  const [,major,minor,patch] = match.map(Number);
  return major! > 0 || minor! > 18 || (minor === 18 && patch! >= 2);
}
type QueuedAgent = { send(text: string, options: { messageId: string; activeTurnBehavior: "queue" }): Promise<void> };

function closeCreation(attempt: Creating) {
  const { page, tunnel } = attempt;
  attempt.page = undefined;
  attempt.tunnel = undefined;
  return Promise.all([page?.close(), tunnel?.close()]);
}

type Reader=(root:string,targets:readonly GuestTarget[]|null,hostId?:string)=>Promise<{targets:{target:GuestTarget;title:string}[];chats:GuestChat[]}>;

// A projected assistant row may still grow. Publish only finished prose
// sentences while the turn is active. Stop before code, identifiers,
// secret context, oversize input, or any redaction match.
function safeDraft(text: string, limit: number) {
  let end = 0;
  for (const boundary of text.matchAll(/[.!?](?=\s)|[。！？]/gu)) {
    const next = boundary.index + 1;
    if (next > limit) break;
    const sentence = text.slice(end, next).trim();
    if (!/^[\p{L}\p{M}][\p{L}\p{M} .,!?\n'’。！？、，]*$/u.test(sentence) || /[A-Za-z]{17}/.test(sentence) ||
      /\b(?:passwords?|passphrases?|secrets?|credentials?|tokens?|keys?|bearer|authorization|cookies?|private|login)\b/i.test(sentence) ||
      redactSecrets(sentence) !== sentence) break;
    end = next;
  }
  return text.slice(0, end).trim();
}

function observeGuestChanges(paseo: PluginHandlerContext["paseo"], root: string, targets: readonly GuestTarget[]): ObserveGuestChanges {
  const ids = new Set([root, ...targets.flatMap(target => target.kind === "provider" ? [] : [target.id])]);
  return (invalidate, queueChanged) => {
    let active = true;
    const subscriptions: (() => void)[] = [];
    if (queueChanged) {
      try {
        // queue.subscribe is present on newer public SDKs. The PIN holder only sees
        // the state of their own server-issued message ID, never the host queue.
        type Queue = { subscribe(fn: (q: GuestQueueState) => void, options: { onError(): void }): () => void };
        const queue = (paseo.agents.ref(root) as { queue?: Queue }).queue;
        if (typeof queue?.subscribe === "function") {
          subscriptions.push(queue.subscribe(q => { if (active) queueChanged(q); },
            { onError() { if (active) queueChanged(undefined); } }));
        }
      } catch { /* Older hosts can still queue the message and stream the conversation. */ }
    }
    for (const id of ids) {
      try {
        const timeline = paseo.agents.ref(id).timeline;
        if (typeof timeline?.subscribe !== "function") continue;
        const off = timeline.subscribe(message => {
          if (!active || message.agentId !== id) return;
          const { event } = message;
          if (event.type === "timeline") {
            if (event.item.type === "assistant_message" || event.item.type === "user_message") invalidate();
          } else if (["replacement", "rewind", "subscription_restored", "error"].includes(event.type)) {
            invalidate(true);
          } else if (["turn_started", "turn_completed", "turn_failed", "turn_canceled"].includes(event.type)) {
            invalidate();
          }
        });
        subscriptions.push(off);
        void off.ready?.catch(() => { if (active) invalidate(true); });
      } catch { /* The bounded snapshot fallback works on older hosts. */ }
    }
    return () => {
      active = false;
      for (const off of subscriptions) {
        try { off(); } catch { /* Keep releasing the other scoped observations. */ }
      }
    };
  };
}

/** Bound and redact before handing any data to the guest-only listener. */
export function guestProjection(chats:readonly GuestChat[]):GuestChat[] {
  const visible=chats.slice(0,5),budget=Math.floor(32_000/Math.max(1,visible.length));
  return visible.map(chat=>{let remaining=budget;return ({title:redactSecrets(chat.title).slice(0,160),status:["running","initializing","completed","failed","canceled","idle","closed","error"].includes(chat.status)?chat.status:"idle",
    messages:[...chat.messages.slice(-60)].reverse().flatMap(message=>{
      if(!["user","assistant"].includes(message.role)||remaining<=0)return [];
      const safe = message.draft
        ? safeDraft(message.text, Math.min(2000, remaining))
        : redactSecrets(message.text.replace(/-----BEGIN [^\r\n]*PRIVATE KEY-----[\s\S]*?(?:-----END [^\r\n]*PRIVATE KEY-----|$)/g, "[redacted]"));
      if (!safe) return [];
      const text=safe.slice(0,Math.min(2000,remaining));remaining-=text.length;
      return [{role:message.role,text,...(message.draft ? {draft:true} : {})}];
    }).reverse()});});
}
export function registerGuestViews(server: PluginServerContext, reader?:Reader) {
  const home=process.env.PASEO_HOME || join(homedir(),".paseo");
  const read:Reader=(...args)=>{reader ??= require("@superpowers/bots/provider-children").guestReader(home);return reader!(...args);};
  const shares = new Map<string, Share>();
  const creating = new Map<string, Creating>();
  let closing = false;
  async function stop(agent: string) {
    const attempt = creating.get(agent);
    if (attempt) {
      attempt.cancelled = true;
      await closeCreation(attempt);
    }
    const share = shares.get(agent);
    if (share) {
      shares.delete(agent);
      clearTimeout(share.timer);
      await Promise.all([share.page.close(), share.tunnel.close()]);
    }
    return { ok: true as const };
  }
  server.handle(guestCreate, async ({ agentId, pin, direct=false, live=false, targets=[], lifetime=GUEST_LIFETIME_DEFAULT }, { paseo }) => {
    if (closing || creating.has(agentId) || shares.has(agentId) || creating.size + shares.size >= 4) throw Error("Close an existing guest view before starting another.");
    if (direct && !supportsGuestQueue()) throw Error("Update the Paseo host to 0.18.2 or later to use Chat with agent.");
    if (direct && !live) throw Error("Chat with agent requires live conversation sharing.");
    const attempt: Creating = { cancelled: false };
    creating.set(agentId, attempt);
    const assertStarting = () => {
      if (closing || attempt.cancelled) throw Error("This chat closed while sharing was starting.");
    };
    try {
      const current = (await paseo.agents.ref(agentId).refresh())?.agent;
      if (!current?.workspaceId || current.archivedAt) throw Error("Open an active chat to share.");
      const workspaceId = current.workspaceId;
      const expires = lifetime === "until-revoked" ? undefined : Date.now() + hours[lifetime] * 3600_000;
      const hostId=(paseo.agents.ref(agentId) as {address?:{serverId:string}}).address?.serverId;
      if(!live && targets.length)throw Error("Enable live conversation before selecting subchats.");
      const authorize = async () => {
        for (const target of targets) {
          const id = target.kind === "provider" ? target.parentAgentId : target.id;
          const permitted = (await paseo.agents.ref(id).refresh())?.agent;
          if (!permitted || permitted.archivedAt) throw Error("Selected chat is unavailable.");
          if (target.kind === "workspace-chat" && (permitted.id !== id || permitted.workspaceId !== workspaceId))
            throw Error("Selected chat does not belong to the shared workspace.");
        }
      };
      if(live)await authorize();
      if(live)await read(agentId,targets,hostId); // Validate explicit scope before opening a public link.
      const source=live ? async()=>{
        const active=(await paseo.agents.ref(agentId).refresh())?.agent;
        if(!active || active.archivedAt || active.workspaceId!==workspaceId)throw Error("Shared chat is unavailable.");
        await authorize();
        return guestProjection((await read(agentId,targets,hostId)).chats);
      } : undefined;
      assertStarting();
      // Infinity is local to the page's deadline comparison and never reaches a gate, timer or RPC.
      // Bind the destination on the owner host. The public form never selects an agent or tool.
      const sendMessage = async (text: string, messageId: string, stillAuthorized: () => boolean) => {
        const ref = paseo.agents.ref(agentId);
        const active = (await ref.refresh())?.agent;
        if (!stillAuthorized() || closing || shares.get(agentId)?.page !== page || !page.active() ||
            active?.id !== agentId || active.archivedAt || active.workspaceId !== workspaceId) {
          return "unavailable" as const;
        }
        try {
          await (ref as typeof ref & QueuedAgent).send(text, { messageId, activeTurnBehavior: "queue" });
          return "sent" as const;
        } catch {
          // A lost acknowledgement can follow a successful enqueue. Never retry this turn here.
          return "unknown" as const;
        }
      };
      const page: Page = attempt.page = await guestPage(pin, expires ?? Infinity, source,
        live ? observeGuestChanges(paseo, agentId, targets) : undefined, direct ? sendMessage : undefined);
      assertStarting();
      const tunnel = attempt.tunnel = new GuestTunnel(page);
      const link = await tunnel.start(expires);
      const stillOpen = (await paseo.agents.ref(agentId).refresh())?.agent;
      assertStarting();
      if (!stillOpen || stillOpen.archivedAt || stillOpen.workspaceId!==workspaceId || !page.active()) throw Error("This chat closed while sharing was starting.");
      const timer = expires === undefined ? undefined : setTimeout(() => { void stop(agentId); }, Math.max(0, expires - Date.now()));
      shares.set(agentId, { targets, live, direct, page, tunnel, id: link.id, workspaceId, expires, timer });
    } catch (error) { await closeCreation(attempt); throw error; }
    finally { creating.delete(agentId); }
    return { ok: true as const };
  });
  server.handle(guestTargets,async({agentId},{paseo})=>{
    const ref=paseo.agents.ref(agentId),current=(await ref.refresh())?.agent;
    if(!current?.workspaceId || current.archivedAt)throw Error("Open an active chat to choose descendants.");
    const hostId=(ref as {address?:{serverId:string}}).address?.serverId;
    const permitted=[];
    for(const item of (await read(agentId,null,hostId)).targets){
      try{const id=item.target.kind==="provider"?item.target.parentAgentId:item.target.id;
        const target=(await paseo.agents.ref(id).refresh())?.agent;if(target && !target.archivedAt)permitted.push(item);
      }catch{/* A catalog item must also be readable through this caller's public SDK scope. */}
    }
    return {targets:permitted};
  });
  server.handle(guestStatus, ({ agentId }) => {
    const share = shares.get(agentId);
    if (!share?.page.active()) return { active: false, directAvailable: supportsGuestQueue(), state: "closed", url: null, prompts: [] };
    const state = share.tunnel.list().find(link => link.id === share.id)?.state ?? "stopped";
    return {
      active: true, direct: share.direct, live: share.live, state, ...(share.expires === undefined ? {} : { expires: share.expires }),
      url: state === "connected" ? share.tunnel.open(share.id).url : null,
      viewerCount: share.page.viewerCount?.() ?? 0, prompts: [...share.page.prompts],
    };
  });
  server.handle(guestStop, ({ agentId }) => stop(agentId));
  server.handle(guestApprove, async ({ agentId, id }, { paseo }) => {
    const share = shares.get(agentId);
    const prompt = share?.page.prompts.find(p => p.id === id);
    if (!share?.page.active() || !prompt) throw Error("This suggestion is no longer available in this chat.");
    if (prompt.state === "sent") return { ok: true as const };
    if (prompt.state !== "pending") throw Error("Check the chat before taking further action on this suggestion.");
    prompt.state = "sending";
    share.page.notifyUpdates?.();
    const agent = paseo.agents.ref(agentId);
    try {
      const current = (await agent.refresh())?.agent;
      if (!current || current.archivedAt || current.workspaceId!==share.workspaceId || !share.page.active()) throw Error("Guest view or chat closed.");
    } catch {
      prompt.state = "pending";
      share.page.notifyUpdates?.();
      throw Error("The chat could not be checked. No message was submitted.");
    }
    try {
      await agent.send(prompt.text, { messageId: prompt.id, activeTurnBehavior: "steer" });
      prompt.state = "sent";
      share.page.notifyUpdates?.();
      return { ok: true as const };
    } catch {
      prompt.state = "unknown";
      share.page.notifyUpdates?.();
      throw Error("Paseo did not acknowledge the message. Check this chat before sending it again.");
    }
  });
  server.handle(guestDismiss, ({ agentId, id }) => {
    const page = shares.get(agentId)?.page;
    const queue = page?.prompts;
    const index = queue?.findIndex(p => p.id === id) ?? -1;
    if (queue && index >= 0 && queue[index]?.state !== "sending") {
      queue.splice(index, 1);
      page?.notifyUpdates?.();
    }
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
    for(const [root,share] of shares)if(share.targets.some(target=>(target.kind === "provider" ? target.parentAgentId : target.id) === id))void stop(root);
  };
  const offArchive = server.on?.("agent.archived", ({ agent }) => { revoke(agent.id); });
  const offClose = server.on?.("agent.closed", ({ agent }) => { revoke(agent.id); });
  const offWorkspace = server.on?.("workspace.archived", ({ workspace }) => {
    for (const [agent, share] of shares) if (share.workspaceId === workspace.id) void stop(agent);
  });
  return async () => { closing = true; offArchive?.(); offClose?.(); offWorkspace?.(); await Promise.all([...shares.keys(), ...creating.keys()].map(stop)); };
}
