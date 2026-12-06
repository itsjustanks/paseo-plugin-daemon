import { expect, it, vi } from "vitest";
import { guestCreate, guestDismiss, guestPublish, guestStatus, guestStop } from "../shared/guest";
import { registerGuestViews } from "../server/guest";

vi.mock("../server/tunnels", () => ({ TunnelManager: class {
  async start() { return { id: "fixture" }; }
  list() { return [{ id: "fixture", state: "connected" }]; }
  open() { return { url: "https://example.invalid/guest" }; }
  async close() {}
} }));

it("starts only on request, limits the owner view to its chat and revokes on archive", async () => {
  const handlers = new Map<string, Function>(), hooks = new Map<string, Function>();
  const close = registerGuestViews({
    handle(contract: { name: string }, handler: Function) { handlers.set(contract.name, handler); },
    on(name: string, callback: Function) { hooks.set(name, callback); return () => hooks.delete(name); },
  } as never);
  const ctx = { paseo: { agents: { ref: () => ({ refresh: async () => ({ agent: { workspaceId: "ws", archivedAt: null } }) }) } } };
  const call = (contract: {name:string}, input: Record<string,string>) => handlers.get(contract.name)!(input, ctx);
  try {
    expect(call(guestStatus, {agentId:"one"}).active).toBe(false);
    await call(guestCreate, {agentId:"one", pin:"111222"});
    expect(call(guestStatus, {agentId:"one"}).active).toBe(true);
    expect(call(guestStatus, {agentId:"two"}).url).toBeNull();
    expect(() => call(guestPublish, {agentId:"two", text:"Private"})).toThrow();
    await call(guestPublish, {agentId:"one", text:"Reviewed reply"});
    expect(JSON.stringify(call(guestStatus, {agentId:"one"}))).not.toMatch(/111222|Reviewed reply/);
    await call(guestDismiss, {agentId:"one", id:"unknown"});
    await expect(call(guestCreate, {agentId:"one", pin:"333444"})).rejects.toThrow();
    await hooks.get("agent.archived")!({agent:{id:"one"}});
    expect(call(guestStatus, {agentId:"one"}).active).toBe(false);
    await call(guestStop, {agentId:"one"});
  } finally { await close(); }
});
