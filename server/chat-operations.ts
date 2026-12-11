import { z } from "zod";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { designReviews } from "./design-review";
import { chatPage, saveChatPage } from "./chat-page";
import { paseoHome } from "./memories/env";
import { PAGE_BYTES } from "../shared/chat-page";
import { readMachine } from "../shared/thread-machine";
import { presetName } from "../shared/modal-setup";
import { redactSecrets } from "./redaction";
import type { createRuntime } from "./runtime";
import type { Sandboxes } from "./sandboxes";

type Context = PluginHandlerContext & { agent: { id: string }; signal: AbortSignal };
type Open = { agentId: string; purpose: string; background?: boolean; untrusted?: boolean; tools?: unknown[]; appendSystemPrompt?: string[] };
type HookHost = { addHook?(name: "agent.open.before", fn: (event: { request: Open }) => Open | undefined): () => void };
type Runtime = ReturnType<typeof createRuntime>;

// The public agent.open.before tool contract arrived after our minimum SDK.
export function registerChatOperations(server: object, runtime: Runtime, boxes: Sandboxes) {
  return (server as HookHost).addHook?.("agent.open.before", ({ request }) => {
    if (request.purpose !== "interactive" || request.background || request.untrusted || !request.agentId || !Array.isArray(request.tools)) return;
    function tool<T extends z.ZodType>(name: string, description: string, input: T, run: (args: z.output<T>, context: Context) => Promise<unknown>) {
      return { name, description, input, async execute(raw: unknown, context: Context) {
        context.signal.throwIfAborted();
        if (context.agent.id !== request.agentId) throw Error("This tool belongs to another chat.");
        const data = await run(input.parse(raw), context);
        return { text: JSON.stringify(data) };
      } };
    }
    const tools = [
      tool("tools_chat_page", "Read or save the persistent HTML page for this conversation. Read first. Pass its revision (null for a new page) when saving. Use reviews to read saved design decisions. Reopen with /pages.", z.discriminatedUnion("action", [
        z.object({ action: z.literal("read") }),
        z.object({ action: z.literal("reviews"), offset: z.number().int().nonnegative().default(0) }),
        z.object({ action: z.literal("save"), html: z.string().min(1).max(PAGE_BYTES), revision: z.string().length(64).nullable() }),
      ]), async (args, context) => {
        const current = (await context.paseo.agents.ref(request.agentId).refresh())?.agent;
        if (!current || current.id !== request.agentId || current.archivedAt) throw Error("Open an active chat to use its page.");
        if (args.action === "save") return saveChatPage(paseoHome(), current.id, args.html, args.revision);
        if (args.action === "reviews") return designReviews(paseoHome()).list({ agentId: current.id, offset: args.offset });
        const { html, revision } = await chatPage(paseoHome(), current.id);
        return { html, revision };
      }),
      tool("tools_host_memory", "Read host headroom, swap activity, container limits and largest processes with workspace attribution.", z.object({}), async (_, context) => {
        return runtime.withContext(context, async () => {
          const snap = await runtime.monitor.snapshot({ sort: "memory", limit: 1 });
          const report = await runtime.processes.report({ sort: "memory", direction: "desc", limit: 10 });
          return { supported: snap.supported, sampledAt: snap.timestamp, memory: snap.memory, container: snap.container,
            heavyJobs: { count: report.heavyJobs.count, limit: report.heavyJobs.limit },
            largestProcesses: report.processes.map(p => ({ name: redactSecrets(p.name), pid: p.pid, rssBytes: p.rssBytes,
              treeRssBytes: p.tree.rssBytes, owner: redactSecrets(p.owner.label), protected: !!p.protectedReason })) };
        });
      }),
      tool("tools_modal_worker_status", "Check Modal authentication and this chat's saved worker without starting compute.", z.object({}), async () =>
        ({ ...await boxes.account(), worker: await boxes.chatWorker(request.agentId), ...await boxes.choices() })),
      tool("tools_modal_start_worker", "Start or reuse this chat's billed Modal Linux worker for a requested build, test or typecheck. Same-size retries reuse the worker.", z.object({ size: presetName.optional(), image: presetName.optional() }), async ({ size, image }, context) => {
        const snapshot = (await context.paseo.agents.ref(request.agentId).refresh())?.agent;
        if (!snapshot) throw Error("Could not read this chat's worker selection.");
        const target = readMachine((("metadata" in snapshot && snapshot.metadata) || {}) as Record<string, unknown>);
        if (target && "serverId" in target) throw Error("This chat is set to a remote computer. Review the Machine selection.");
        if (target && ((size && target.size && size !== target.size) || (image && target.image && image !== target.image)))
          throw Error("The requested worker differs from the size or image selected beside the composer.");
        return boxes.startChatWorker(request.agentId, target?.size ?? size, target?.image ?? image);
      }),
      tool("tools_modal_remove_worker", "After exporting results, remove this chat's identified worker and its saved images. Ends billing for its compute.", z.object({ sandboxId: z.string().min(1) }), async ({ sandboxId }) =>
        boxes.removeChatWorker(request.agentId, sandboxId)),
    ];
    const hint = "For RAM pressure use tools_host_memory and the tools-memory-pressure skill. For ‘use Modal’, cloud builds or heavy Linux checks use tools-modal-worker; check status first. Both guides are in the installed Tools checkout under skills/<skill-name>/SKILL.md (paseo plugin ls daemon-link --json returns its path). Allocation requires a workload authorized for cloud execution.";
    return { ...request, tools: [...request.tools, ...tools], appendSystemPrompt: [...(request.appendSystemPrompt ?? []), hint] };
  });
}
