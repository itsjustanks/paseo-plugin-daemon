import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

const digest = (s: string) => createHash("sha256").update(s).digest();
const escape = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export type GuestChat = {title:string;status:string;messages:{role:string;text:string}[]};
const liveScript = `(()=>{const box=document.getElementById('live-chat');if(!box)return;let stopped=false;async function tick(){try{const res=await fetch('/updates',{cache:'no-store'});if(res.status===410){box.textContent='This guest view has ended.';stopped=true;return;}if(res.ok){const data=await res.json();box.replaceChildren();const status=document.createElement('p');status.textContent=data.state==='unavailable'?'Live chat is temporarily unavailable. Still trying…':data.state==='loading'?'Loading shared conversation…':'Live conversation · Updates every 5 seconds';box.append(status);for(const chat of data.chats){const section=document.createElement('section'),heading=document.createElement('h2');heading.textContent=chat.title+' · '+chat.status;section.append(heading);for(const message of chat.messages){const article=document.createElement('article'),role=document.createElement('strong'),text=document.createElement('p');role.textContent=message.role==='user'?'User':'Assistant';text.textContent=message.text;article.append(role,text);section.append(article);}box.append(section);}}}catch{if(!box.children.length)box.textContent='Cannot reach the host. Still trying…';}finally{if(!stopped)setTimeout(tick,5000);}}tick();})();`;
const scriptHash=createHash("sha256").update(liveScript).digest("base64");
type Prompt = { id: string; text: string; state: "pending" | "sending" | "sent" | "unknown" };
type GuestSession = { csrf: string; lastPrompt: number; recent: Prompt[] };
const promptStatus = {
  pending: "Awaiting host approval", sending: "Approved · Sending to chat",
  sent: "Sent to chat", unknown: "Delivery unconfirmed",
};

const style = `
:root { color-scheme: light dark; font: 100%/1.55 Inter, system-ui, sans-serif; }
* { box-sizing: border-box; }
body { margin: 0 auto; max-width: 42rem; padding: clamp(1rem, 5vw, 3rem) 1.25rem; }
h1 { font-size: 1.6rem; } h2 { font-size: 1.15rem; margin: 0 0 .65rem; }
section { border-top: 1px solid #8886; margin: 1.5rem 0; padding-top: 1rem; }
input, textarea, button { font: inherit; border-radius: .4rem; padding: .55rem .75rem; }
input, textarea { display: block; width: 100%; margin: .35rem 0 .75rem; border: 1px solid #888; }
input { max-width: 14rem; } textarea { min-height: 5rem; resize: vertical; }
button { cursor: pointer; min-height: 44px; } a { text-underline-offset: .2em; }
ol { list-style: none; padding: 0; } li + li { border-top: 1px solid #8884; margin-top: .75rem; padding-top: .75rem; }
article, li p { white-space: pre-wrap; overflow-wrap: anywhere; } li p { margin: .15rem 0; }
`;
const login = '<form method="post" action="/login"><label>Guest PIN <input name="pin" type="password" inputmode="numeric" required maxlength="12" autocomplete="off"></label><button>Sign in</button></form>';
const page = (content: string) => '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Guest view</title><style>' + style + '</style><main><h1>Guest view</h1>' + content + '</main></html>';

function conversation(session: GuestSession, queue: readonly Prompt[], replies: readonly string[], live=false) {
  const recent = session.recent.slice().reverse().map(prompt => {
    const status = prompt.state === "pending" && !queue.includes(prompt) ? "Dismissed by host" : promptStatus[prompt.state];
    return `<li><strong>${status}</strong><p>${escape(prompt.text)}</p></li>`;
  });
  const published = replies.map(text => `<article>${escape(text)}</article>`).join("");
  return `${live ? '<section id="live-chat" aria-live="polite"><p>Loading shared conversation…</p></section><script>'+liveScript+'</script>' : ""}<section><h2>Suggest a prompt</h2><form method="post" action="/prompt">
    <input type="hidden" name="csrf" value="${session.csrf}">
    <textarea name="text" aria-label="Prompt for the host" required maxlength="4000"></textarea>
    <button>Send to host for review</button></form></section>
    ${recent.length ? `<section><h2>Your recent suggestions</h2><ol>${recent.join("")}</ol></section>` : ""}
    <section><h2>Host replies</h2>${published || "<p>No replies published yet.</p>"}</section>
    <a href="/">Refresh conversation</a>`;
}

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
export async function guestPage(pin: string, expires: number, source?:()=>Promise<GuestChat[]>) {
  const pinHash = digest(pin);
  let snapshot:{state:"loading"|"live"|"unavailable";chats:GuestChat[]}={state:"loading",chats:[]};
  let refreshing=false,lastRead=0;
  function refresh() {
    if(!source || refreshing || closed || Date.now()-lastRead<4000)return;
    refreshing=true;lastRead=Date.now();
    void source().then(chats=>{if(!closed)snapshot={state:"live",chats};}).catch(()=>{if(!closed)snapshot={state:"unavailable",chats:[]};}).finally(()=>{refreshing=false;});
  }
  const prompts: Prompt[] = [];
  const replies: string[] = [];
  const sessions = new Map<string, GuestSession>();
  let attempts = 0, since = Date.now(), port = 0, closed = false;
  const cookie = "__Host-tools-guest";
  function finish(res: ServerResponse, code: number, text: string, html = false) {
    res.writeHead(code, { "Content-Type": html ? "text/html; charset=utf-8" : "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin", "Content-Security-Policy": `default-src 'none'; connect-src 'self'; script-src 'sha256-${scriptHash}'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'` });
    res.end(text);
  }
  async function serve(req: IncomingMessage, res: ServerResponse) {
    if (closed || Date.now() >= expires) return finish(res, 410, "This view has expired.");
    const host = "localhost:" + port;
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== "http://" + host)) return finish(res, 403, "Access denied.");
    const key = (req.headers.cookie || "").split(";").map(v => v.trim()).find(v => v.startsWith(cookie + "="))?.slice(cookie.length + 1);
    const session = key ? sessions.get(key) : undefined;
    if(req.method === "GET" && req.url === "/updates") {
      if(!session || !source)return finish(res,403,"Sign in to view this conversation.");
      refresh();res.setHeader("Content-Type","application/json; charset=utf-8");
      // The snapshot has already been projected and bounded by the owner source.
      res.writeHead(200,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});return res.end(JSON.stringify(snapshot));
    }
    if (req.method === "GET" && req.url === "/") {
      const view = session ? conversation(session, prompts, replies,!!source) : login;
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
      sessions.set(token, { csrf: randomBytes(24).toString("base64url"), lastPrompt: 0, recent: [] });
      res.setHeader("Set-Cookie", cookie + "=" + token + "; Path=/; HttpOnly; Secure; SameSite=Strict");
    } else {
      if (!session || fields.get("csrf") !== session.csrf) return finish(res, 403, "Sign in to suggest a prompt.");
      const text = fields.get("text")?.trim();
      if (!text || text.length > 4000) return finish(res, 400, "Enter up to 4,000 characters.");
      if (Date.now() - session.lastPrompt < 3000 || prompts.length >= 50) return finish(res, 429, "Please wait before sending another prompt.");
      session.lastPrompt = Date.now();
      const prompt: Prompt = { id: randomUUID(), text, state: "pending" };
      prompts.push(prompt);
      session.recent.push(prompt);
      if (session.recent.length > 12) session.recent.shift();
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
      closed = true; sessions.clear(); prompts.length = 0; replies.length = 0; snapshot={state:"unavailable",chats:[]}; pinHash.fill(0);
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    },
  };
}
