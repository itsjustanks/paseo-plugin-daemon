import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

// Provider sessions have their own identifiers and are not Paseo agent refs.
const child = z.object({ id: z.string(), parent: z.string().nullable(), title: z.string(), description: z.string().nullable().optional(), status: z.string(), provider: z.string().optional(), model: z.string().nullable().optional(), subtitle: z.string().nullable().optional(), cwd: z.string().nullable().optional() });
export type ProviderChild = z.infer<typeof child>;
/** Match stock buildSubagentRowPresentationData: description, then title;
 * provider subtitle, then title when description supplies the primary label. */
export function providerChildPresentation(child: Pick<ProviderChild, "id" | "title" | "description" | "subtitle">) {
  const part = (value?: string | null) => {
    const text=value?.trim();
    // Exact transport identity is not a name fallback. Keep authored text intact,
    // including UUID-shaped names and names that merely contain an ID.
    return text && text.toLowerCase() !== "new agent" && text !== child.id ? text : null;
  };
  const description=part(child.description), title=part(child.title);
  return {label:description ?? title ?? "Subagent", subtitle:part(child.subtitle) ?? (description ? title : null)};
}

export const providerChildren = defineRpc({
  name: "daemon-link.sidebar.provider-children",
  input: z.object({ agentId: z.string().min(1), workspaceId: z.string().min(1), hostId: z.string().min(1) }),
  output: z.object({ children: z.array(child) }),
});

export const renameChat = defineRpc({
  name: "daemon-link.sidebar.rename-chat",
  input: z.object({ agentId: z.string().min(1), workspaceId: z.string().min(1), hostId: z.string().min(1), title: z.string().trim().min(1) }),
  output: z.object({ title: z.string() }),
});

export type SessionIdentity = {
  paseoId: string; provider: string; model: string | null; cwd: string | null;
  sessionId: string | null; rawSessionId: string | null; nativeHandle: string | null; resumeCommand: string | null;
};
type SessionAgent = { id: string; provider: string; model?: string | null; cwd?: string | null;
  runtimeInfo?: { sessionId?: string | null; model?: string | null } | null;
  persistence?: {sessionId?: string | null; nativeHandle?: string | null; metadata?: Record<string,unknown> | null} | null };
const stringValue = (value: unknown) => typeof value === "string" && value.length > 0 ? value : null;
export const shellQuote = (value: string) => "'" + value.replace(/'/g, "'\\''") + "'";
function pluginSession(value: unknown): string | null {
  if (typeof value === "string") return stringValue(value);
  if (!value || typeof value !== "object") return null;
  const data = value as Record<string,unknown>;
  for (const key of ["conversationId","sessionId","threadId","id"]) { const id=stringValue(data[key]); if(id) return id; }
  return null;
}
/** Decode the public persistence envelope; never substitute the Paseo agent ID. */
export function sessionIdentity(agent: SessionAgent): SessionIdentity {
  const rawSessionId=stringValue(agent.runtimeInfo?.sessionId) ?? stringValue(agent.persistence?.sessionId);
  let sessionId: string | null = rawSessionId;
  if (rawSessionId?.startsWith("plugin:")) {
    sessionId=null;
    try { sessionId=pluginSession(JSON.parse(rawSessionId.slice(7))?.data); } catch { /* An opaque envelope is not a native session ID. */ }
  }
  if (!sessionId) {
    const persistence=agent.persistence?.metadata?.pluginProviderPersistence;
    if (persistence && typeof persistence === "object") sessionId=pluginSession((persistence as {data?:unknown}).data);
  }
  const nativeHandle=stringValue(agent.persistence?.nativeHandle);
  // Conditions and mappings match the installed Session IDs caller contract.
  const provider=agent.provider.toLowerCase();
  const command=provider.includes("antigravity") || provider === "agy" ? "agy --conversation"
    : provider.includes("claude") ? "claude --resume" : provider.includes("codex") ? "codex resume"
    : provider.includes("hermes") ? "hermes --resume" : provider.includes("pi") ? "pi --session"
    : provider.includes("omp") ? "omp --session" : provider.includes("opencode") ? "opencode --session" : null;
  const resumeToken=sessionId ?? nativeHandle;
  return {paseoId:agent.id,provider:agent.provider,model:stringValue(agent.runtimeInfo?.model) ?? stringValue(agent.model),cwd:stringValue(agent.cwd),
    sessionId,rawSessionId,nativeHandle,resumeCommand:resumeToken && command ? command+" "+shellQuote(resumeToken) : null};
}
export function sessionDetails(info: SessionIdentity, context: string[] = []) {
  return [...context,`Paseo ID: ${info.paseoId}`,`Provider: ${info.provider}`,`Model: ${info.model ?? "Not supplied"}`,
    `Provider session ID: ${info.sessionId ?? "Not supplied"}`,...(info.rawSessionId && info.rawSessionId !== info.sessionId ? [`Raw session ID: ${info.rawSessionId}`] : []),
    ...(info.nativeHandle ? [`Native handle: ${info.nativeHandle}`] : []),...(info.cwd ? [`Working directory: ${info.cwd}`] : []),
    ...(info.resumeCommand ? [`Provider resume: ${info.resumeCommand}`] : [])].join("\n");
}
export function paseoCommands(info: SessionIdentity, home?: string) {
  const prefix="paseo"+(home ? " --home "+shellQuote(home) : "");
  return {attach:`${prefix} attach ${shellQuote(info.paseoId)}`,
    import:info.sessionId ? `${prefix} import ${shellQuote(info.rawSessionId ?? info.sessionId)} --provider ${shellQuote(info.provider)}${info.cwd ? " --cwd "+shellQuote(info.cwd) : ""}` : null};
}
