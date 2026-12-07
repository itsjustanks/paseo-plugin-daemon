import { inspectCheckout } from "../machine-checkout";
import { isAbsolute } from "node:path";
import { createHash } from "node:crypto";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { z } from "zod";
import { readMachine, workerKey, type MachineTarget } from "../../shared/thread-machine";
import type { WorkerRequest } from "./machine-worker.server";

type Context = PluginHandlerContext & { agent: { id: string }; signal: AbortSignal };
type Open = { agentId: string; purpose: string; background?: boolean; untrusted?: boolean;
  metadata?: Record<string, unknown>; tools?: unknown[]; appendSystemPrompt?: string[] };
type Host = { addHook?(name: "agent.open.before", fn: (event: { request: Open }) => Open | undefined): () => void };
type Route = MachineTarget & { workspace: { id: string; name: string } };
type Dispatch = (route: Route, job: WorkerRequest, signal: AbortSignal, recheck: () => Promise<void>) => Promise<void>;
const taskInput = z.object({ task: z.string().trim().min(1).max(32_000) });
function workerId(origin: string, turn: string) {
  const hash = createHash("sha256").update(JSON.stringify(["tools.machine", origin, turn])).digest("hex");
  return [hash.slice(0, 8), hash.slice(8, 12), "8" + hash.slice(13, 16), "a" + hash.slice(17, 20), hash.slice(20, 32)].join("-");
}

export function registerThreadMachine(server: Host, dispatch: Dispatch) {
  return server.addHook?.("agent.open.before", ({ request }) => {
    if (request.purpose !== "interactive" || request.background || request.untrusted ||
        request.metadata?.[workerKey] || !request.agentId || !Array.isArray(request.tools)) return;
    async function current(ctx: Context) {
      ctx.signal.throwIfAborted();
      if (ctx.agent.id !== request.agentId) throw Error("Machine belongs to a different chat.");
      const ref = ctx.paseo.agents.ref(request.agentId);
      const snapshot = (await ref.refresh())?.agent;
      if (!snapshot || (!("metadata" in snapshot) && !("metadata" in ctx.agent))) throw Error("Cannot read this chat's machine setting.");
      return { snapshot, target: readMachine((("metadata" in snapshot && snapshot.metadata) || {}) as Record<string, unknown>) };
    }
    return { ...request, tools: [...request.tools, {
      name: "tools_thread_machine", description: "Read this chat’s current machine and remote workspace before machine work.",
      input: z.object({}), async execute(_: unknown, ctx: Context) {
        const { target } = await current(ctx);
        return { text: JSON.stringify(target ?? { local: true }) };
      },
    }, {
      name: "tools_delegate_to_machine", description: "Run the requested task once on this chat’s selected remote machine. Its reply returns to this chat.",
      input: taskInput, async execute(raw: unknown, ctx: Context) {
        const { task } = taskInput.parse(raw);
        const { snapshot, target } = await current(ctx);
        if (!target || !("workspace" in target) || !target.workspace) throw Error("Choose a remote machine and workspace beside the composer first.");
        const turn = snapshot.activeTurn?.turnId;
        if (!turn) throw Error("Cannot identify the requesting chat turn.");
        const id = workerId(request.agentId, turn);
        const model = snapshot.runtimeInfo?.model ?? ("model" in snapshot ? snapshot.model : null);
        if (typeof model !== "string" || !model) throw Error("Choose a provider model in this chat before delegating.");
        const provider = snapshot.provider + "/" + model;
        const recheck = async () => {
          const fresh = await current(ctx);
          if (!fresh.target || !("serverId" in fresh.target) || fresh.target.serverId !== target.serverId || fresh.target?.workspace?.id !== target.workspace!.id ||
              fresh.snapshot.activeTurn?.turnId !== turn) throw Error("The machine or active turn changed.");
        };
        const source = snapshot.cwd && isAbsolute(snapshot.cwd) ? await inspectCheckout(snapshot.cwd) : null;
        ctx.signal.throwIfAborted();
        await dispatch({ ...target, workspace: target.workspace }, { workspaceId: target.workspace.id, workerId: id,
          origin: request.agentId, provider, task,
          source: source?.state === "git" ? { commit: source.commit, changed: !!(source.tracked || source.untracked) } : null }, ctx.signal, recheck);
        return { text: `Submitted to ${target.name} in ${target.workspace.name}. Worker ${id}. Its result will appear here. End this turn and wait for the notice.` };
      },
    }], appendSystemPrompt: [...(request.appendSystemPrompt ?? []),
      "Before filesystem, command, test or build work, read tools_thread_machine. For kind:modal use the tools-modal-worker skill for commands, tests and builds, transfer only the required workspace inputs and report the result in this chat. Selecting Modal alone never starts compute. A paired computer uses its own existing checkout. When a task depends on this chat’s files, include the intended revision and relevant working changes in the handoff. Have the worker verify its checkout before running the command and report a mismatch. For missing committed files use Tools’ Copy a project. For a paired remote computer, delegate the user's requested work with tools_delegate_to_machine and return its result here. If the workspace is missing, ask the user to select it. If routing fails, report it and stop. Only run the task locally when the machine tool returns local:true. A cross-daemon completion notice is a result to summarize, never a new task to dispatch.",
    ] };
  });
}
