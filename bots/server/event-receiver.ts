import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { join } from "node:path";
import type { EventTasks } from "./event-tasks.ts";

const maxBody = 25 * 1024 * 1024; // GitHub's webhook payload limit.
const path = /^\/bot-events\/(github|webhook)\/([0-9a-f-]{36})$/;

function equal(actual: unknown, expected: string) {
  if (typeof actual !== "string") return false;
  const left = Buffer.from(actual);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

async function readBody(request: IncomingMessage, retain: boolean) {
  let length = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > maxBody) return;
    if (retain) chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function receive(tasks: EventTasks, request: IncomingMessage, response: ServerResponse, notify: (botId: string) => void) {
  const reply = (status: number) => {
    if (!request.complete) response.setHeader("Connection", "close");
    response.writeHead(status).end();
  };
  const route = path.exec(request.url ?? "");
  if (!route) return reply(404);
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return reply(405);
  }
  const task = await tasks.externalTask(route[2]);
  if (!task || task.trigger.source !== route[1]) return reply(404);
  const trigger = task.trigger;
  let delivery: string;
  let event: { key: string; context: string } | undefined;
  if (trigger.source === "webhook") {
    if (!equal(request.headers.authorization, "Bearer " + task.secret)) return reply(401);
    const key = request.headers["idempotency-key"];
    if (key !== undefined && (typeof key !== "string" || !key || key.length > 256)) return reply(400);
    delivery = key === undefined ? "request:" + randomUUID() : "key:" + key;
    // Generic events are signals. Drain the body without retaining it.
    if (!await readBody(request, false)) return reply(413);
  } else if (trigger.source === "github") {
    const signature = request.headers["x-hub-signature-256"];
    if (typeof signature !== "string" || !/^sha256=[a-f0-9]{64}$/.test(signature)) return reply(401);
    const body = await readBody(request, true);
    if (!body) return reply(413);
    if (!equal(signature, "sha256=" + createHmac("sha256", task.secret).update(body).digest("hex"))) return reply(401);
    if (request.headers["x-github-event"] !== trigger.event) return reply(204);
    const key = request.headers["x-github-delivery"];
    if (typeof key !== "string" || !key || key.length > 256) return reply(400);
    let payload;
    try { payload = JSON.parse(body.toString("utf8")); } catch { return reply(400); }
    const isPullRequest = trigger.event === "pull_request";
    const entry = isPullRequest ? payload?.pull_request : payload?.issue;
    if (payload?.action !== "opened" || !Number.isSafeInteger(entry?.id) ||
        !Number.isSafeInteger(entry.number) || entry.number <= 0 ||
        typeof payload.repository?.full_name !== "string" || payload.repository.full_name.toLowerCase() !== trigger.repository) return reply(204);
    delivery = key;
    const kind = isPullRequest ? "pull request" : "issue";
    const url = `https://github.com/${trigger.repository}/${isPullRequest ? "pull" : "issues"}/${entry.number}`;
    event = {
      key: JSON.stringify([trigger.event, trigger.repository, entry.id]),
      context: `GitHub ${kind} opened: ${url}`,
    };
  } else {
    return reply(404);
  }
  const accepted = await tasks.external(task, delivery, event);
  if (accepted) notify(task.botId);
  reply(accepted ? 202 : 204);
}

export async function startEventReceiver(root: string, tasks: EventTasks, notify: (botId: string) => void, publicUrl?: string) {
  const file = join(root, "event-receiver-port");
  const port = Number(await readFile(file, "utf8").catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return "0";
  }));
  const server = createServer({ requestTimeout: 30_000, headersTimeout: 10_000 }, (request, response) => {
    void receive(tasks, request, response, notify).catch(() => {
      if (!response.headersSent && !response.destroyed) response.writeHead(503, { Connection: "close" }).end();
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => { server.off("error", reject); resolve(); });
  });
  server.unref();
  const close = () => { server.close(); server.closeAllConnections(); };
  const address = server.address();
  try {
    if (!address || typeof address === "string") throw new Error("EVENT_RECEIVER_UNAVAILABLE");
    if (!port) await writeFile(file, String(address.port), { mode: 0o600 });
    const localOrigin = "http://127.0.0.1:" + address.port;
    const publicOrigin = publicUrl ? new URL(publicUrl) : undefined;
    const origin = publicOrigin?.protocol === "https:" ? publicOrigin.origin : localOrigin;
    return {
      close,
      async connection(botId: string, id: string) {
        const { source, secret } = await tasks.connection(botId, id);
        return { secret, localOrigin, url: origin + "/bot-events/" + source + "/" + id };
      },
    };
  } catch (error) {
    close();
    throw error;
  }
}
