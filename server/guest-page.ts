import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

const digest = (s: string) => createHash("sha256").update(s).digest();
const escape = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const style = "body{color-scheme:light dark;font:1rem/1.5 system-ui,sans-serif;max-width:42rem;margin:5vh auto;padding:1rem}textarea,input,button{font:inherit;padding:.6rem}textarea{display:block;width:95%;margin:.6rem 0}article{white-space:pre-wrap;border-block-end:1px solid #8886;padding:1rem 0}button{cursor:pointer}";
const login = '<form method="post" action="/login"><label>Guest PIN <input name="pin" type="password" inputmode="numeric" required maxlength="12" autocomplete="off"></label> <button>Sign in</button></form>';
const page = (content: string) => '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Guest view</title><style>' + style + '</style><main><h1>Guest view</h1>' + content + '</main></html>';

async function form(req: IncomingMessage) {
  if ((req.headers["content-type"] || "").split(";")[0] !== "application/x-www-form-urlencoded") return null;
  const parts: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 32_768) return null;
    parts.push(chunk);
  }
  return new URLSearchParams(Buffer.concat(parts).toString("utf8"));
}

/** One new loopback listener per share. It holds published text and has no Paseo or shell access. */
export async function guestPage(pin: string, expires: number) {
  const pinHash = digest(pin);
  const prompts: { id: string; text: string; state: "pending" | "sending" | "sent" | "unknown" }[] = [];
  const replies: string[] = [];
  const sessions = new Map<string, { csrf: string; lastPrompt: number }>();
  let attempts = 0, since = Date.now(), port = 0, closed = false;
  const cookie = "__Host-tools-guest";
  function finish(res: ServerResponse, code: number, text: string, html = false) {
    res.writeHead(code, { "Content-Type": html ? "text/html; charset=utf-8" : "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'" });
    res.end(text);
  }
  async function serve(req: IncomingMessage, res: ServerResponse) {
    if (closed || Date.now() >= expires) return finish(res, 410, "This view has expired.");
    const host = "localhost:" + port;
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== "http://" + host)) return finish(res, 403, "Access denied.");
    const key = (req.headers.cookie || "").split(";").map(v => v.trim()).find(v => v.startsWith(cookie + "="))?.slice(cookie.length + 1);
    const session = key ? sessions.get(key) : undefined;
    if (req.method === "GET" && req.url === "/") {
      const view = session ? '<h2>Conversation</h2>' + (replies.map(v => '<article>' + escape(v) + '</article>').join("") || '<p>The host can share replies here.</p>') + '<a href="/">Refresh replies</a><h2>Suggest a prompt</h2><form method="post" action="/prompt"><input type="hidden" name="csrf" value="' + session.csrf + '"><textarea name="text" aria-label="Prompt for the host" required maxlength="4000"></textarea><button>Send to host for review</button></form>' : login;
      return finish(res, 200, page(view), true);
    }
    if (req.method !== "POST" || !["/login", "/prompt"].includes(req.url || "")) return finish(res, 404, "Page unavailable.");
    if (req.headers.origin !== "http://" + host || req.headers["sec-fetch-site"] === "cross-site") return finish(res, 403, "Access denied.");
    const fields = await form(req);
    if (!fields || closed || Date.now() >= expires) return finish(res, 400, "Invalid submission.");
    if (req.url === "/login") {
      if (Date.now() - since >= 60_000) { since = Date.now(); attempts = 0; }
      if (++attempts > 5 || sessions.size >= 32) return finish(res, 429, "Too many sign-in attempts. Try again later.");
      if (!timingSafeEqual(digest(fields.get("pin") ?? ""), pinHash)) return finish(res, 403, "Incorrect PIN.");
      const token = randomBytes(32).toString("base64url");
      if (key) sessions.delete(key);
      sessions.set(token, { csrf: randomBytes(24).toString("base64url"), lastPrompt: 0 });
      res.setHeader("Set-Cookie", cookie + "=" + token + "; Path=/; HttpOnly; Secure; SameSite=Strict");
    } else {
      if (!session || fields.get("csrf") !== session.csrf) return finish(res, 403, "Sign in to suggest a prompt.");
      const text = fields.get("text")?.trim();
      if (!text || text.length > 4000) return finish(res, 400, "Enter up to 4,000 characters.");
      if (Date.now() - session.lastPrompt < 3000 || prompts.length >= 50) return finish(res, 429, "Please wait before sending another prompt.");
      session.lastPrompt = Date.now();
      prompts.push({ id: randomUUID(), text, state: "pending" });
      return finish(res, 200, page('<p>Your prompt is with the host for review.</p><a href="/">Back to conversation</a>'), true);
    }
    res.writeHead(303, { Location: "/", "Cache-Control": "no-store" }); res.end();
  }
  const server = createServer({ requestTimeout: 10_000, headersTimeout: 10_000, maxHeaderSize: 8192 }, (req, res) => { void serve(req, res).catch(() => { if (!res.headersSent) finish(res, 400, "Invalid request."); else res.end(); }); });
  server.maxConnections = 32;
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  port = (server.address() as AddressInfo).port;
  return { port, prompts, active: () => !closed && server.listening && Date.now() < expires,
    publish(text: string) { replies.push(text); if (replies.length > 50) replies.shift(); },
    async close() {
      closed = true; sessions.clear(); prompts.length = 0; replies.length = 0; pinHash.fill(0);
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    },
  };
}
