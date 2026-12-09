import { guestMarkdown } from "./guest-markdown";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { guestScript as liveScript, guestStyle as style } from "./guest-ui";
const digest = (s: string) => createHash("sha256").update(s).digest();
const escape = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export type GuestChat = {
    title: string;
    status: string;
    messages: {
        role: string;
        text: string;
    }[];
};
const scriptHash = createHash("sha256").update(liveScript).digest("base64");
type Prompt = {
    id: string;
    text: string;
    state: "pending" | "sending" | "sent" | "unknown";
};
type Pointer = {
    chat: string;
    version: string;
    message: number;
    x: number;
    y: number;
    at: number;
};
const SESSION_IDLE_MS = 24 * 60 * 60 * 1000;
type GuestSession = {
    lastRequestAt: number;
    csrf: string;
    lastPrompt: number;
    recent: Prompt[];
    presence: boolean;
    lastSeen: number;
    pointers: boolean;
    pointer?: Pointer;
    label: string;
    lastPointer: number;
    pointerSequence: number;
};
const promptStatus = {
    pending: "Awaiting host approval", sending: "Approved · Sending to chat",
    sent: "Sent to chat", unknown: "Delivery unconfirmed",
};
const login = '<section class="card login"><h2>Join the shared view</h2><p class="muted">Enter the PIN provided by your host. Only conversations they choose to share appear here.</p><form method="post" action="/login"><label>Guest PIN <input name="pin" type="password" inputmode="numeric" required maxlength="12" autocomplete="off"></label><button class="primary">Sign in</button></form></section>';
const page = (content: string) => '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Shared view · Paseo</title><style>' + style + '</style><main><header><span class="brand" aria-hidden="true">P</span><div><h1>Shared view</h1><small>Paseo · Invited guest</small></div></header>' + content + '</main></html>';
// Only this authenticated session's suggestions ever reach its page or updates.
function recentFor(session: GuestSession, queue: readonly Prompt[]) {
    return session.recent.slice().reverse().map(prompt => ({
        id: prompt.id,
        text: prompt.text,
        status: prompt.state === "pending" && !queue.includes(prompt)
            ? "Dismissed by host" : promptStatus[prompt.state],
    }));
}
function conversation(session: GuestSession, queue: readonly Prompt[], replies: readonly string[], live = false) {
    const ownRecent = recentFor(session, queue);
    const recent = ownRecent.map(prompt => `<li><strong>${escape(prompt.status)}</strong><p class="suggestion">${escape(prompt.text)}</p></li>`);
    const published = replies.map(text => `<article class="reply">${escape(text)}</article>`).join("");
    return `<p id="connection" role="status">${live ? 'Loading shared conversation…' : 'Connected to host'}</p><div class="layout"><div>
    ${live ? '<section class="card" id="live-chat"><div class="chat-head"><div><label for="chat-select">Shared chats</label><select id="chat-select" aria-label="Shared chats"><option>Loading…</option></select><h2 id="chat-title">Shared conversation</h2></div><span id="chat-state" class="muted"></span></div><div id="timeline" class="timeline" role="region" aria-label="Shared messages" tabindex="0"><p class="empty">Loading shared conversation…</p></div><button id="new-messages" hidden>Show latest messages</button><p class="footer">Only user and assistant messages selected by the host are shown. Older messages may be omitted.</p></section>' : '<section class="card"><h2>Updates from your host</h2><p class="muted">Your host is sharing published replies here. Live chat is not enabled.</p></section>'}
    <section class="card"><h2>Host replies</h2><div id="host-replies" data-signature="${escape(JSON.stringify(replies))}">${published || '<p class="muted">No replies published yet.</p>'}</div></section></div>
    <aside class="sidebar" aria-label="Collaborate with your host"><section class="card"><h2>Suggest a prompt</h2><p class="muted">Your host reviews each suggestion before it can be sent to their chat.</p><form method="post" action="/prompt"><input type="hidden" name="csrf" value="${session.csrf}"><label for="prompt">Your suggestion</label><textarea id="prompt" name="text" required maxlength="4000" placeholder="What would you like the host to explore?"></textarea><button class="primary">Send to host for review</button><p id="prompt-feedback" role="status"></p></form></section>
    <section class="card"><h2>Guest presence</h2><p id="presence-count" role="status">Presence is optional</p><p class="muted">Share only that you are viewing this page. Counts expire after 20 seconds without an update. No names or private desktop activity are shared.</p><form id="presence-form" method="post" action="/presence"><input type="hidden" name="csrf" value="${session.csrf}"><label class="check"><input type="checkbox" name="enabled" ${session.presence ? 'checked' : ''}>Include me in this view’s guest count</label>${live ? `<label class="check"><input type="checkbox" name="pointers" ${session.pointers ? 'checked' : ''}>Share message pointers with other opted-in guests</label><p class="muted">Only inside shared messages. Pointers are anonymous, refresh about once a second and expire after 3 seconds. Focus a message with Tab to share a keyboard position.</p><p id="pointer-status" role="status"></p>` : ''}<button>Save presence preference</button><p id="presence-feedback" role="status"></p></form></section>
    <section class="card"><h2>Your recent suggestions</h2><div id="recent-prompts" data-signature="${escape(JSON.stringify(ownRecent))}">${recent.length ? `<ol>${recent.join("")}</ol>` : '<p class="muted">No suggestions yet.</p>'}</div></section><p id="host-updates" role="status" class="muted"></p></aside></div><p class="footer"><a href="/">Refresh shared view</a> · Refreshing resets chat selection; your unsent suggestion stays only in this page.</p><script>${liveScript}</script>`;
}
async function form(req: IncomingMessage) {
    if ((req.headers["content-type"] || "").split(";")[0] !== "application/x-www-form-urlencoded")
        return null;
    const parts: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
        size += chunk.length;
        if (size > 32768)
            return null;
        parts.push(chunk);
    }
    return new URLSearchParams(Buffer.concat(parts).toString("utf8"));
}
function prepareChats(chats: readonly GuestChat[]) {
    const seen = new Map<string, number>();
    return chats.map(chat => {
        const index = seen.get(chat.title) ?? 0;
        seen.set(chat.title, index + 1);
        return {
            ...chat,
            key: digest(chat.title + "#" + index).toString("hex"),
            version: digest(JSON.stringify(chat.messages)).toString("hex"),
            messages: chat.messages.map(message => message.role === "assistant"
                ? { ...message, markup: guestMarkdown(message.text) } : message),
        };
    });
}

/** One new loopback listener per share. It holds published text and has no Paseo or shell access. */
export async function guestPage(pin: string, expires: number, source?: () => Promise<GuestChat[]>) {
    const pinHash = digest(pin);
    let snapshot: {
        state: "loading" | "live" | "unavailable";
        chats: ReturnType<typeof prepareChats>;
    } = { state: "loading", chats: [] };
    let refreshing = false, lastRead = 0;
    function refresh() {
        if (!source || refreshing || closed || Date.now() - lastRead < 4000)
            return;
        refreshing = true;
        lastRead = Date.now();
        void source().then(chats => { if (!closed)
            snapshot = { state: "live", chats: prepareChats(chats) }; }).catch(() => { if (!closed)
            snapshot = { state: "unavailable", chats: [] }; }).finally(() => { refreshing = false; });
    }
    const prompts: Prompt[] = [];
    const replies: string[] = [];
    const sessions = new Map<string, GuestSession>();
    let guestNumber = 0;
    let attempts = 0, since = Date.now(), port = 0, closed = false;
    const cookie = "__Host-tools-guest";
    function finish(res: ServerResponse, code: number, text: string, html = false) {
        res.writeHead(code, { "Content-Type": html ? "text/html; charset=utf-8" : "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin", "Content-Security-Policy": `default-src 'none'; connect-src 'self'; script-src 'sha256-${scriptHash}'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'` });
        res.end(text);
    }
    async function serve(req: IncomingMessage, res: ServerResponse) {
        if (closed || Date.now() >= expires)
            return finish(res, 410, "This view has expired.");
        const host = "localhost:" + port;
        if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== "http://" + host))
            return finish(res, 403, "Access denied.");
        const key = (req.headers.cookie || "").split(";").map(v => v.trim()).find(v => v.startsWith(cookie + "="))?.slice(cookie.length + 1);
        const now = Date.now();
        for (const [id, visitor] of sessions) {
            if (now - visitor.lastRequestAt >= SESSION_IDLE_MS) sessions.delete(id);
        }
        const session = key ? sessions.get(key) : undefined;
        if (session) session.lastRequestAt = now;
        if (req.method === "GET" && req.url === "/updates") {
            if (!session)
                return finish(res, 403, "Sign in to view this conversation.");
            if (session.presence)
                session.lastSeen = Date.now();
            refresh();
            const visible = snapshot.chats;
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            // The snapshot has already been projected and bounded by the owner source.
            res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
            return res.end(JSON.stringify({ ...snapshot, chats: visible, state: source ? snapshot.state : "live", viewers: viewerCount(), replies: [...replies], recent: recentFor(session, prompts), pointers: session.pointers ? [...sessions.values()].filter(other => other !== session && other.pointers && other.pointer && Date.now() - other.pointer.at < 3000 && visible.some(chat => chat.key === other.pointer!.chat && chat.version === other.pointer!.version)).map(other => ({ label: other.label, ...other.pointer, ttl: 3000 - (Date.now() - other.pointer!.at) })) : [] }));
        }
        if (req.method === "GET" && req.url === "/") {
            const view = session ? conversation(session, prompts, replies, !!source) : login;
            return finish(res, 200, page(view), true);
        }
        if (req.method !== "POST" || !["/login", "/prompt", "/presence", "/pointer"].includes(req.url || ""))
            return finish(res, 404, "Page unavailable.");
        if (req.headers.origin !== "http://" + host || req.headers["sec-fetch-site"] === "cross-site")
            return finish(res, 403, "Access denied.");
        const fields = await form(req);
        if (!fields || closed || Date.now() >= expires)
            return finish(res, 400, "Invalid submission.");
        if (req.url === "/login") {
            if (Date.now() - since >= 60000) {
                since = Date.now();
                attempts = 0;
            }
            if (++attempts > 5 || (!session && sessions.size >= 32))
                return finish(res, 429, "Too many sign-in attempts. Try again later.");
            if (!timingSafeEqual(digest(fields.get("pin") ?? ""), pinHash))
                return finish(res, 403, "Incorrect PIN.");
            const token = randomBytes(32).toString("base64url");
            if (key)
                sessions.delete(key);
            sessions.set(token, { lastRequestAt: now, csrf: randomBytes(24).toString("base64url"), lastPrompt: 0, recent: [], presence: false, lastSeen: 0, pointers: false, label: "Guest " + (++guestNumber), lastPointer: 0, pointerSequence: 0 });
            res.setHeader("Set-Cookie", cookie + "=" + token + "; Path=/; HttpOnly; Secure; SameSite=Strict");
        }
        else if (req.url === "/presence") {
            if (!session || fields.get("csrf") !== session.csrf)
                return finish(res, 403, "Sign in to set presence.");
            session.presence = fields.get("enabled") === "on";
            session.lastSeen = session.presence ? Date.now() : 0;
            session.pointers = !!source && fields.get("pointers") === "on";
            session.pointer = undefined;
            res.writeHead(303, { Location: "/", "Cache-Control": "no-store" });
            return res.end();
        }
        else if (req.url === "/pointer") {
            if (!session || fields.get("csrf") !== session.csrf)
                return finish(res, 403, "Sign in to share a pointer.");
            const sequence = Number(fields.get("sequence"));
            if (!Number.isSafeInteger(sequence) || sequence <= 0)
                return finish(res, 400, "Invalid pointer update.");
            if (sequence <= session.pointerSequence)
                return finish(res, 200, "Superseded.");
            session.pointerSequence = sequence;
            if (fields.get("clear") === "on") {
                session.pointer = undefined;
                return finish(res, 200, "Cleared.");
            }
            if (!session.pointers || !source)
                return finish(res, 403, "Enable message pointers first.");
            if (Date.now() - session.lastPointer < 200)
                return finish(res, 429, "Please wait.");
            const chat = snapshot.chats.find(c => c.key === fields.get("chat") && c.version === fields.get("version"));
            const x = Number(fields.get("x")), y = Number(fields.get("y")), message = Number(fields.get("message"));
            if (!chat || !fields.has("x") || !fields.has("y") || !fields.has("message") || !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1 || !Number.isInteger(message) || message < 0 || message >= chat.messages.length)
                return finish(res, 400, "Message position is unavailable.");
            session.lastPointer = Date.now();
            session.pointer = { chat: chat.key, version: chat.version, message, x, y, at: Date.now() };
            return finish(res, 200, "Shared.");
        }
        else {
            if (!session || fields.get("csrf") !== session.csrf)
                return finish(res, 403, "Sign in to suggest a prompt.");
            const text = fields.get("text")?.trim();
            if (!text || text.length > 4000)
                return finish(res, 400, "Enter up to 4,000 characters.");
            if (Date.now() - session.lastPrompt < 3000 || prompts.length >= 50)
                return finish(res, 429, "Please wait before sending another prompt.");
            session.lastPrompt = Date.now();
            const prompt: Prompt = { id: randomUUID(), text, state: "pending" };
            prompts.push(prompt);
            session.recent.push(prompt);
            if (session.recent.length > 12)
                session.recent.shift();
            return finish(res, 200, page('<p>Your prompt is with the host for review.</p><a href="/">Back to conversation</a>'), true);
        }
        res.writeHead(303, { Location: "/", "Cache-Control": "no-store" });
        res.end();
    }
    const server = createServer({ requestTimeout: 10000, headersTimeout: 10000, maxHeaderSize: 8192 }, (req, res) => { void serve(req, res).catch(() => { if (!res.headersSent)
        finish(res, 400, "Invalid request.");
    else
        res.end(); }); });
    server.maxConnections = 32;
    await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
    port = (server.address() as AddressInfo).port;
    function viewerCount() { return [...sessions.values()].filter(session => session.presence && Date.now() - session.lastSeen < 20000).length; }
    return { port, prompts, viewerCount, active: () => !closed && server.listening && Date.now() < expires,
        publish(text: string) { replies.push(text); if (replies.length > 50)
            replies.shift(); },
        async close() {
            closed = true;
            sessions.clear();
            prompts.length = 0;
            replies.length = 0;
            snapshot = { state: "unavailable", chats: [] };
            pinHash.fill(0);
            server.closeAllConnections();
            await new Promise<void>(resolve => server.close(() => resolve()));
        },
    };
}
