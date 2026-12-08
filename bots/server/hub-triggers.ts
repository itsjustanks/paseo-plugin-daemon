import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";
import { z } from "zod";
import type { HubTrigger } from "../shared/bots";
import type { HubExecution } from "./hub-bindings";

const resources = z.object({ daemons: z.array(z.object({ id: z.uuid(), slug: z.string() })) });
const exportList = z.object({
  executionRead: z.literal(true).optional(),
  triggers: z.array(z.object({ id: z.uuid(), name: z.string(), enabled: z.boolean().optional(), format: z.string(), yaml: z.string(), organizationId: z.uuid().optional(), organizationSlug: z.string().optional(), configurationDigest: z.string().regex(/^[a-f0-9]{64}$/).optional() })),
});
const trigger = z.object({
  on: z.record(z.string(), z.unknown()),
  run: z.object({
    target: z.object({ daemon: z.string() }),
    continuation: z.object({ mode: z.string() }).optional(),
    agent: z.object({ provider: z.string(), model: z.string().optional(), mode: z.string().optional() }).optional(),
    prompt: z.string().optional(),
  }),
});

export async function readHubKey(dataPath: string, origin: string) {
  const credential = z.object({ origin: z.url(), apiKey: z.string().trim().min(1) });
  try {
    const { origin: configuredOrigin, apiKey } = credential.parse(JSON.parse(await readFile(join(dataPath, "hub-read.json"), "utf8")));
    if (new URL(configuredOrigin).origin === new URL(origin).origin) return apiKey;
  } catch { /* A missing or invalid read credential leaves the connection unconfirmed. */ }
  throw new Error("HUB_NOT_CONNECTED");
}

export async function readHubExecutionResult(dataPath: string, execution: HubExecution) {
  const { hubOrigin, executionId, daemonId, runId } = execution;
  const url = new URL("/api/v1/trigger-execution", hubOrigin);
  url.search = new URLSearchParams({ executionId, daemonId, runId }).toString();
  const response = await fetch(url.toString(), {
    headers: { Authorization: "Bearer " + await readHubKey(dataPath, hubOrigin) },
    redirect: "error",
    signal: AbortSignal.timeout(5000) as RequestInit["signal"],
  });
  if (!response.ok) throw new Error("HUB_NOT_CONNECTED");
  return z.object({ state: z.enum(["pending", "succeeded", "failed"]), summary: z.string().max(8000).optional() }).parse(await response.json());
}

export async function listHubTriggers({ origin, daemonId, apiKey, capable = false }: { origin: string; daemonId: string; apiKey: string; capable?: boolean }) {
  async function get<T>(path: string, schema: z.ZodType<T>): Promise<T> {
    const response = await fetch(new URL(path, origin).toString(), {
      headers: { Authorization: "Bearer " + apiKey },
      redirect: "error",
      signal: AbortSignal.timeout(5000) as RequestInit["signal"],
    });
    if (!response.ok) throw new Error("HUB_NOT_CONNECTED");
    return schema.parse(await response.json());
  }
  try {
    // An API key for a different organization can be valid for this same Hub origin.
    const { daemons } = await get("/api/v1/configuration-resources", resources);
    const local = daemons.find(({ id }) => id === daemonId);
    if (!local) throw new Error("HUB_NOT_CONNECTED");
    const { triggers, executionRead } = await get("/api/v1/triggers", exportList);
    return triggers.flatMap((item): HubTrigger[] => {
      if (item.format !== "single_run") return [];
      let parsed: ReturnType<typeof trigger.safeParse>;
      try {
        parsed = trigger.safeParse(parse(item.yaml, { maxAliasCount: 0 }));
      } catch {
        return [];
      }
      if (!parsed.success) return [];
      const events = Object.keys(parsed.data.on);
      const [event] = events;
      if (events.length !== 1 || !/^(webhook\.received$|github\.|linear\.|slack\.|discord\.)/.test(event)) return [];
      const { target: { daemon: target }, continuation, agent, prompt } = parsed.data.run;
      const status = target !== local.slug ? "TARGET_MISMATCH"
        : item.enabled === undefined ? "HUB_NOT_CONNECTED"
        : continuation?.mode !== "new" || !item.enabled ? "TRIGGER_NOT_AVAILABLE"
        : !capable || !item.organizationId || !item.configurationDigest ? "BOT_EXECUTION_UNAVAILABLE"
        : !agent?.provider || !agent.model || !agent.mode || !prompt ? "TRIGGER_NOT_AVAILABLE"
        : !executionRead ? "HUB_NOT_CONNECTED" : "available";
      return [{ triggerRef: item.id, name: item.name, event, target, status, ...agent,
        ...(item.organizationId && { organizationId: item.organizationId }),
        ...(item.organizationSlug && { organizationSlug: item.organizationSlug }),
        ...(item.configurationDigest && { configurationDigest: item.configurationDigest }),
        ...(capable && prompt && { prompt }),
      }];
    });
  } catch {
    throw new Error("HUB_NOT_CONNECTED");
  }
}
