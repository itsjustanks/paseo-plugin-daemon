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
        draft?: boolean;
    }[];
};
export type GuestQueueState = {
    held: boolean;
    items: readonly { id: string; state: "queued" | "dispatching"; held: boolean }[];
};
type Receipt = "queued" | "held" | "dispatching";
export type ObserveGuestChanges = (
    invalidate: (discard?: boolean) => void,
    queueChanged?: (queue: GuestQueueState | undefined) => void,
) => () => void;
const REFRESH_MIN_MS = 750;
const REFRESH_FALLBACK_MS = 5000;
const LONG_POLL_MS = 15_000;
const OBSERVER_IDLE_MS = 20_000;
const SNAPSHOT_MAX_AGE_MS = 12_000;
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
    nextMessage: string;
    delivery?: { id: string; text: string; queue?: Receipt; state: "sending" | "sent" | "unknown" | "unavailable" };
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
function login(issue?: "incorrect" | "limited") {
    const message = issue === "incorrect" ? "Incorrect PIN. Check the PIN from your host and try again."
        : issue === "limited" ? "Sign-in is temporarily unavailable. Wait a minute before trying again." : "";
    const feedback = message ? `<p id="pin-feedback" role="alert">${message}</p>` : "";
    const invalid = issue === "incorrect" ? ' aria-invalid="true"' : "";
    const describedBy = issue ? ' aria-describedby="pin-feedback"' : "";
    return `<section class="card login"><p class="eyebrow">A shared conversation</p><h2>You’re invited in.</h2>
<p class="muted">Follow the conversation with your host’s agent. Enter the PIN your host shared to continue.</p>
<form method="post" action="/login"><label>Guest PIN <input name="pin" type="password" inputmode="numeric" required maxlength="12" autocomplete="off"${invalid}${describedBy}></label>
${feedback}<button class="primary">Open conversation</button><p class="login-note">Only chats your host chooses to share appear here.</p></form></section>`;
}
const page = (content: string) => '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Shared view · Paseo</title><style>' + style + '</style><main><header><span class="brand" aria-hidden="true">P</span><h1>Paseo</h1><small>Shared conversation</small></header>' + content + '</main></html>';
// Only this authenticated session's suggestions ever reach its page or updates.
function recentFor(session: GuestSession, queue: readonly Prompt[]) {
    return session.recent.slice().reverse().map(prompt => ({
        id: prompt.id,
        text: prompt.text,
        status: prompt.state === "pending" && !queue.includes(prompt)
            ? "Dismissed by host" : promptStatus[prompt.state],
    }));
}
function conversation(session: GuestSession, queue: readonly Prompt[], replies: readonly string[], live = false, direct = false) {
    const ownRecent = recentFor(session, queue);
    const recent = ownRecent.map(prompt => `<li><strong>${escape(prompt.status)}</strong><p class="suggestion">${escape(prompt.text)}</p></li>`);
    const published = replies.map(text => `<article class="reply">${escape(text)}</article>`).join("");
    const hostReplies = `<div id="host-replies" data-signature="${escape(JSON.stringify(replies))}">${published || '<p class="muted">No replies published yet.</p>'}</div>`;
    const controls = direct
        ? `<input type="hidden" name="messageId" value="${session.nextMessage}"><label for="prompt">Reply to the shared agent</label><textarea id="prompt" name="text" required maxlength="4000" aria-describedby="composer-hint" placeholder="Write a message…"></textarea><div class="composer-actions"><small id="composer-hint">You’re replying to the same agent in this conversation.</small><button class="primary">Send</button></div>`
        : '<label for="prompt">Suggest a prompt</label><textarea id="prompt" name="text" required maxlength="4000" aria-describedby="composer-hint" placeholder="Suggest a message for the agent…"></textarea><div class="composer-actions"><small id="composer-hint">Your host reviews suggestions before sending.</small><button class="primary">Send for review</button></div>';
    return `<p id="connection" role="status">${live ? 'Loading shared conversation…' : 'Connected to host'}</p>
    <noscript><p class="footer">Live updates need JavaScript. You can still submit the form below.</p></noscript><div class="layout"><section class="conversation" ${live ? 'id="live-chat"' : ''}>
    ${live ? '<div class="chat-head"><div><label for="chat-select">Shared chats</label><select id="chat-select" aria-label="Shared chats"><option>Loading…</option></select><h2 id="chat-title">Shared conversation</h2></div><span id="chat-state" role="status"></span></div><div id="timeline" class="timeline" role="region" aria-label="Shared messages" tabindex="0"><p class="empty">Loading shared conversation…</p></div><button id="new-messages" hidden>Show latest messages</button>' : `<div class="timeline" role="region" aria-label="Published replies" tabindex="0"><h2>Updates from your host</h2>${hostReplies}</div>`}
    <div id="view-only" hidden><strong>View-only conversation</strong><p>You can read this chat. Replies go to the main shared conversation.</p><button id="return-primary" type="button">Back to conversation</button></div><div class="composer"><form method="post" action="/prompt"><input type="hidden" name="csrf" value="${session.csrf}">${controls}${direct ? '<p id="guest-queue" role="status" hidden></p>' : ""}<p id="prompt-feedback" role="status"></p></form></div></section>
    <details class="support"><summary>Sharing details</summary><div class="sidebar">
    ${live && !direct ? `<section class="card"><h2>Host replies</h2>${hostReplies}</section>` : ""}
    ${direct ? "" : `<section class="card"><h2>Your recent suggestions</h2><div id="recent-prompts" data-signature="${escape(JSON.stringify(ownRecent))}">${recent.length ? `<ol>${recent.join("")}</ol>` : '<p class="muted">No suggestions yet.</p>'}</div></section>`}
    <section class="card"><h2>Guest presence</h2><p id="presence-count" role="status">Presence is optional</p><p class="muted">Only opted-in guests count. No private desktop activity is shared.</p><form id="presence-form" method="post" action="/presence"><input type="hidden" name="csrf" value="${session.csrf}"><label class="check"><input type="checkbox" name="enabled" ${session.presence ? 'checked' : ''}>Include me in this view’s guest count</label>${live ? `<label class="check"><input type="checkbox" name="pointers" ${session.pointers ? 'checked' : ''}>Share message pointers with other opted-in guests</label><p class="muted">Pointers show shared messages only and expire after 3 seconds. Focus a message with Tab to share a keyboard position.</p><p id="pointer-status" role="status"></p>` : ''}<button>Save presence preference</button><p id="presence-feedback" role="status"></p></form></section>
    </div><p class="footer">Only selected user and assistant messages appear here. <a href="/">Refresh shared view</a></p></details><p id="host-updates" role="status" class="footer"></p></div><script>${liveScript}</script>`;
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

/** A direct share receives only a sender bound to its primary chat. */
type GuestSend = (text: string, messageId: string, stillAuthorized: () => boolean) => Promise<"sent" | "unknown" | "unavailable">;
export async function guestPage(pin: string, expires: number, source?: () => Promise<GuestChat[]>, observe?: ObserveGuestChanges, sendMessage?: GuestSend) {
    if (sendMessage && !source) throw Error("Direct messages require a live conversation.");
    let directSubmissions: number[] = [];
    const pinHash = digest(pin);
    let snapshot: {
        state: "loading" | "live" | "unavailable";
        chats: ReturnType<typeof prepareChats>;
    } = { state: "loading", chats: [] };
    const waiters = new Map<GuestSession, () => void>();
    let refreshing = false, dirty = true, generation = 0, lastRead = -Infinity, lastSuccess = -Infinity;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined, idleTimer: ReturnType<typeof setTimeout> | undefined;
    let unobserve: (() => void) | undefined, hasReaders = false, previousChats: string | undefined;
    function notifyUpdates() {
        for (const wake of waiters.values()) wake();
    }
    function discard(state: "loading" | "unavailable") {
        generation++;
        previousChats = undefined;
        snapshot = { state, chats: [] };
        notifyUpdates();
    }
    function schedule() {
        clearTimeout(refreshTimer);
        if (!source || !hasReaders || refreshing || closed || Date.now() >= expires) return;
        const delay = lastRead + (dirty ? REFRESH_MIN_MS : REFRESH_FALLBACK_MS) - Date.now();
        if (delay > 0) {
            refreshTimer = setTimeout(schedule, delay);
            return;
        }
        refreshing = true;
        dirty = false;
        lastRead = Date.now();
        const stamp = generation;
        void Promise.resolve().then(source).then(chats => {
            if (closed || stamp !== generation || Date.now() >= expires) return;
            lastSuccess = Date.now();
            const serialized = JSON.stringify(chats);
            if (previousChats !== serialized) {
                previousChats = serialized;
                snapshot = { state: "live", chats: prepareChats(chats) };
            }
            notifyUpdates();
        }).catch(() => {
            if (!closed && stamp === generation) discard("unavailable");
        }).finally(() => {
            refreshing = false;
            schedule();
        });
    }
    function updateQueue(queue?: GuestQueueState) {
        let changed = false;
        for (const session of sessions.values()) {
            const delivery = session.delivery;
            if (!delivery) continue;
            const match = queue?.items.find(item => item.id === delivery.id);
            const state = match?.state === "queued" && (queue?.held || match.held) ? "held" : match?.state;
            if (delivery.queue === state) continue;
            delivery.queue = state;
            changed = true;
        }
        if (changed) notifyUpdates();
    }
    function stopObserving() {
        hasReaders = false;
        clearTimeout(refreshTimer);
        clearTimeout(idleTimer);
        const remove = unobserve;
        unobserve = undefined;
        remove?.();
        updateQueue();
    }
    function readLive() {
        if (!source) return;
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
            stopObserving();
            discard("loading");
            dirty = true;
        }, OBSERVER_IDLE_MS);
        if (!hasReaders) {
            hasReaders = true;
            unobserve = observe?.(reset => {
                if (!hasReaders || closed) return;
                if (reset) discard("loading");
                dirty = true;
                schedule();
            }, sendMessage ? updateQueue : undefined);
        }
        schedule();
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
    function updates(req: IncomingMessage, res: ServerResponse, session: GuestSession, request: URL) {
        const since = request.searchParams.get("since");
        const wait = request.searchParams.get("wait") === "1" && since && /^[a-f0-9]{64}$/.test(since);
        if (wait && (waiters.has(session) || waiters.size >= 12)) return finish(res, 429, "Try again shortly.");
        readLive();
        let timer: ReturnType<typeof setTimeout> | undefined;
        const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
        const release = () => {
            if (waiters.get(session) === wake) waiters.delete(session);
            clearTimeout(timer);
            res.off("close", release);
        };
        const send = (heartbeat = false) => {
            if (res.destroyed || res.writableEnded) { release(); return true; }
            if (closed || Date.now() >= expires) { release(); finish(res, 410, "This view has expired."); return true; }
            if (session !== findSession(req)) { release(); finish(res, 403, "Sign in to view this conversation."); return true; }
            const now = Date.now();
            const fresh = snapshot.state !== "live" || now - lastSuccess < SNAPSHOT_MAX_AGE_MS;
            const chats = fresh ? snapshot.chats : [];
            const pointers = session.pointers ? [...sessions.values()].flatMap(other => {
                const pointer = other.pointer;
                return other !== session && other.pointers && pointer && now - pointer.at < 3000 &&
                    chats.some(chat => chat.key === pointer.chat && chat.version === pointer.version)
                    ? [{ label: other.label, ...pointer }] : [];
            }) : [];
            const data = {
                state: source ? fresh ? snapshot.state : "unavailable" : "live", chats, viewers: viewerCount(), replies,
                recent: recentFor(session, prompts), pointers,
                ...(fresh && snapshot.state === "live" && session.delivery?.state === "sent" && session.delivery.queue
                    ? { queue: session.delivery.queue } : {}),
            };
            // Keep the cursor scoped to the authenticated projection. A pointer's
            // decreasing TTL does not count as an update.
            const cursor = digest(JSON.stringify(data)).toString("hex");
            if (wait && since === cursor) {
                if (!heartbeat) return false;
                release();
                res.writeHead(204, headers);
                res.end();
                return true;
            }
            release();
            res.writeHead(200, { ...headers, "Content-Type": "application/json; charset=utf-8" });
            res.end(JSON.stringify({ ...data, cursor, pointers: pointers.map(pointer => ({ ...pointer, ttl: 3000 - (now - pointer.at) })) }));
            return true;
        };
        const wake = () => { send(); };
        if (send()) return;
        waiters.set(session, wake);
        res.once("close", release);
        timer = setTimeout(() => { send(true); }, LONG_POLL_MS);
    }
    function sessionKey(req: IncomingMessage) {
        return (req.headers.cookie || "").split(";").map(v => v.trim()).find(v => v.startsWith(cookie + "="))?.slice(cookie.length + 1);
    }
    function findSession(req: IncomingMessage) {
        const id = sessionKey(req);
        return id ? sessions.get(id) : undefined;
    }
    async function submitDirect(res: ServerResponse, session: GuestSession, id: string | null, text: string,
        send: GuestSend, stillAuthorized: () => boolean) {
        const previous = session.delivery;
        if (previous && id === previous.id && text === previous.text) {
            if (previous.state === "sent") {
                res.setHeader("X-Guest-Next-Message", session.nextMessage);
                return finish(res, 200, "Message already accepted by Paseo.");
            }
            return finish(res, 409, "Check the conversation before sending another message.");
        }
        if (id !== session.nextMessage || previous?.state === "sending")
            return finish(res, 409, "Refresh the conversation before sending.");
        const submitted = Date.now();
        directSubmissions = directSubmissions.filter(at => submitted - at < 60_000);
        if (submitted - session.lastPrompt < 3000 || directSubmissions.length >= 12)
            return finish(res, 429, "Please wait before sending another message.");
        directSubmissions.push(submitted);
        session.lastPrompt = submitted;
        // Consume this form before awaiting Paseo. A retry can read its receipt, never resubmit it.
        session.nextMessage = randomUUID();
        const delivery: NonNullable<GuestSession["delivery"]> = { id, text, state: "sending" };
        session.delivery = delivery;
        try {
            delivery.state = await send(text, id, stillAuthorized);
        } catch {
            delivery.state = "unavailable";
        }
        if (delivery.state !== "sent") {
            const unknown = delivery.state === "unknown";
            return finish(res, unknown ? 502 : 410, unknown
                ? "Delivery unconfirmed. Check the chat before sending again." : "The shared chat is unavailable.");
        }
        res.setHeader("X-Guest-Next-Message", session.nextMessage);
        notifyUpdates();
        dirty = true;
        schedule();
        return finish(res, 200, page('<p>Message accepted by Paseo.</p><a href="/">Back to conversation</a>'), true);
    }
    async function serve(req: IncomingMessage, res: ServerResponse) {
        if (closed || Date.now() >= expires)
            return finish(res, 410, "This view has expired.");
        const host = "localhost:" + port;
        if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== "http://" + host))
            return finish(res, 403, "Access denied.");
        const key = sessionKey(req);
        const now = Date.now();
        for (const [id, visitor] of sessions) {
            if (now - visitor.lastRequestAt >= SESSION_IDLE_MS) sessions.delete(id);
        }
        const session = key ? sessions.get(key) : undefined;
        if (session) session.lastRequestAt = now;
        if (req.method === "GET" && (req.url === "/updates" || req.url?.startsWith("/updates?"))) {
            if (!session)
                return finish(res, 403, "Sign in to view this conversation.");
            if (session.presence)
                session.lastSeen = Date.now();
            return updates(req, res, session, new URL(req.url, "http://" + host));
        }
        if (req.method === "GET" && req.url === "/") {
            const view = session ? conversation(session, prompts, replies, !!source, !!sendMessage) : login();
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
                return finish(res, 429, page(login("limited")), true);
            if (!timingSafeEqual(digest(fields.get("pin") ?? ""), pinHash))
                return finish(res, 403, page(login("incorrect")), true);
            const token = randomBytes(32).toString("base64url");
            if (key)
                sessions.delete(key);
            notifyUpdates();
            sessions.set(token, { lastRequestAt: now, csrf: randomBytes(24).toString("base64url"), lastPrompt: 0, nextMessage: randomUUID(), recent: [], presence: false, lastSeen: 0, pointers: false, label: "Guest " + (++guestNumber), lastPointer: 0, pointerSequence: 0 });
            res.setHeader("Set-Cookie", cookie + "=" + token + "; Path=/; HttpOnly; Secure; SameSite=Strict");
        }
        else if (req.url === "/presence") {
            if (!session || fields.get("csrf") !== session.csrf)
                return finish(res, 403, "Sign in to set presence.");
            session.presence = fields.get("enabled") === "on";
            session.lastSeen = session.presence ? Date.now() : 0;
            session.pointers = !!source && fields.get("pointers") === "on";
            session.pointer = undefined;
            notifyUpdates();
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
                notifyUpdates();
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
            notifyUpdates();
            return finish(res, 200, "Shared.");
        }
        else {
            if (!session || fields.get("csrf") !== session.csrf)
                return finish(res, 403, "Sign in to submit a message.");
            const text = fields.get("text")?.trim();
            if (!text || text.length > 4000)
                return finish(res, 400, "Enter up to 4,000 characters.");
            if (sendMessage)
                return submitDirect(res, session, fields.get("messageId"), text, sendMessage,
                    () => !closed && Date.now() < expires && session === findSession(req));
            if (Date.now() - session.lastPrompt < 3000 || prompts.length >= 50)
                return finish(res, 429, "Please wait before sending another prompt.");
            session.lastPrompt = Date.now();
            const prompt: Prompt = { id: randomUUID(), text, state: "pending" };
            prompts.push(prompt);
            session.recent.push(prompt);
            if (session.recent.length > 12)
                session.recent.shift();
            notifyUpdates();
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
    return { port, prompts, viewerCount, notifyUpdates, active: () => !closed && server.listening && Date.now() < expires,
        publish(text: string) { replies.push(text); if (replies.length > 50)
            replies.shift(); notifyUpdates(); },
        async close() {
            closed = true;
            stopObserving();
            notifyUpdates();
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
