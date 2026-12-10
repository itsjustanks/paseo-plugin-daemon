import { guestTransportScript } from "./guest-transport-script";
import { guestMarkupScript } from "./guest-markdown";

/** Standalone guest assets. No remote dependencies or owner desktop access. */
export const guestStyle = `
:root { color-scheme: light dark; font: 14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; --bg:#fff; --panel:#fafafa; --tint:#f4f4f5; --bubble:#e4e4e7; --line:#e4e4e7; --text:#1a1a1e; --muted:#71717a; --accent:#27272a; --on-accent:#fff; }
@media(prefers-color-scheme:dark) { :root { --bg:#18181b; --panel:#1f1f22; --tint:#27272a; --bubble:#3f3f46; --line:#3f3f46; --text:#fafafa; --muted:#a1a1aa; --accent:#e4e4e7; --on-accent:#18181b; } }
* { box-sizing:border-box; }
body { margin:0; background:var(--bg); color:var(--text); }
main { height:100dvh; display:flex; flex-direction:column; min-width:0; }
header { height:52px; flex:none; display:flex; align-items:center; gap:10px; padding:0 24px; border-bottom:1px solid var(--line); }
.brand { font-size:20px; font-weight:600; letter-spacing:-1px; }
header h1 { font-size:14px; font-weight:500; margin:0; }
header small { font-size:12px; color:var(--muted); }
.layout { display:flex; flex:1; flex-direction:column; min-height:0; min-width:0; }
.conversation { flex:1; min-height:0; display:flex; flex-direction:column; }
.chat-head { flex:none; border-bottom:1px solid var(--line); display:flex; align-items:center; gap:12px; padding:10px max(24px,calc((100% - 840px)/2)); }
.chat-head>div { min-width:0; flex:1; }
.chat-head label { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); }
.chat-head h2 { display:none; }
select { max-width:100%; width:auto; border:0; background:transparent; color:var(--text); font:inherit; font-weight:600; padding:8px 0; min-height:40px; }
option { background:var(--bg); color:var(--text); }
#chat-state { font-size:12px; color:var(--muted); white-space:nowrap; }
#chat-state[data-running=true]::before { content:""; display:inline-block; width:10px; height:10px; margin-right:6px; border:1.5px solid currentColor; border-right-color:transparent; border-radius:50%; vertical-align:-1px; animation:working .9s linear infinite; }
@keyframes working { to { transform:rotate(1turn); } }
#connection { flex:none; margin:0; padding:5px 24px; font-size:12px; color:var(--muted); text-align:center; }
.timeline { flex:1; min-height:120px; overflow:auto; overflow-wrap:anywhere; padding:24px max(24px,calc((100% - 800px)/2)); scrollbar-gutter:stable; }
.message { font-size:15px; line-height:1.4; position:relative; margin:0 0 28px; min-width:0; }
.message.user { background:var(--bubble); padding:16px; border-radius:16px 4px 16px 16px; margin-left:32px; }
.message.assistant { padding:0; }
.speaker { color:var(--muted); font-size:12px; margin-bottom:6px; }
.message p,.reply,.suggestion { white-space:pre-wrap; overflow-wrap:anywhere; margin:6px 0; }
.message.assistant .speaker { font-size:12px; }
.empty { color:var(--muted); text-align:center; margin:40px 0; }
.composer { flex:none; width:100%; max-width:840px; margin:0 auto; padding:8px 24px 12px; }
.composer form { border:1px solid var(--line); border-radius:16px; background:var(--panel); padding:12px; }
.composer label { font-size:12px; color:var(--muted); }
textarea { display:block; width:100%; min-height:64px; max-height:22vh; resize:vertical; background:transparent; border:0; color:var(--text); padding:8px 0; font:inherit; }
.composer-actions { display:flex; align-items:center; justify-content:space-between; gap:12px; }
.composer-actions small { color:var(--muted); font-size:11px; }
button { font:inherit; min-height:44px; border:1px solid var(--line); border-radius:8px; padding:8px 12px; background:var(--tint); color:var(--text); cursor:pointer; }
button.primary { background:var(--accent); color:var(--on-accent); border-color:transparent; white-space:nowrap; }
button:disabled { opacity:.5; cursor:wait; }
:focus-visible { outline:2px solid var(--muted); outline-offset:3px; }
textarea:focus { outline:none; }
.composer form:focus-within { border-color:var(--muted); }
#new-messages { align-self:center; margin-bottom:8px; }
#new-messages[hidden], .composer form[hidden], #view-only[hidden] { display:none; }
#view-only { margin:6px 16px; color:var(--muted); }
.support { flex:none; border-top:1px solid var(--line); background:var(--bg); }
.support>summary { cursor:pointer; min-height:44px; padding:12px 24px; font-size:12px; color:var(--muted); }
.sidebar { overflow:auto; max-height:38dvh; display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:24px; padding:8px 24px 20px; }
.card { min-width:0; }
h2 { font-size:14px; margin:0 0 8px; font-weight:600; }
p { margin:8px 0; }
.muted,small,.footer { color:var(--muted); }
.footer { font-size:11px; padding:0 24px 8px; margin:0; }
ol { list-style:none; padding:0; }
.check { display:flex; gap:8px; align-items:flex-start; min-height:36px; }
.check input { margin-top:5px; }
.sidebar p,.sidebar label { font-size:12px; }
.sidebar strong { font-size:12px; }
a { color:var(--text); text-underline-offset:3px; }
.login { width:100%; max-width:380px; margin:auto; padding:24px; }
.login h2 { font-size:24px; font-weight:500; letter-spacing:-.5px; }
.login label { display:block; margin:24px 0 6px; font-size:13px; }
.login input { display:block; width:100%; padding:12px; margin:8px 0 16px; background:var(--bg); border:1px solid var(--line); border-radius:8px; color:var(--text); font:inherit; }
.login button { width:100%; }
.pointer { position:absolute; pointer-events:none; z-index:2; font-size:11px; color:var(--text); background:var(--panel); border:1px solid var(--muted); border-radius:5px; padding:0 3px; max-width:90px; transform:translate(-3px,-3px); white-space:nowrap; }
.pointer::before { content:"↖"; font-size:20px; }
.formatted { min-width:0; overflow-wrap:anywhere; }
.formatted h3 { font-size:18px; }.formatted h4 { font-size:16px; }
.formatted ol { list-style-type:decimal; }.formatted ul { list-style-type:disc; }
.formatted ul,.formatted ol { padding-inline-start:1.5em; }
.formatted pre { overflow:auto; white-space:pre; background:var(--panel); border:1px solid var(--line); padding:12px; border-radius:8px; }
.formatted code { font:12px/1.5 ui-monospace,monospace; }
.formatted table { display:block; max-width:100%; overflow:auto; border-collapse:collapse; }
.formatted td,.formatted th { min-width:8ch; padding:6px 8px; border:1px solid var(--line); text-align:start; }
.formatted blockquote { margin-inline:0; border-left:2px solid var(--line); padding-left:12px; }
@media(max-width:600px) { header { padding:0 16px; }.chat-head { padding:6px 16px; }.timeline { padding:20px 16px; }.composer { padding:6px 12px 8px; }.message.user { margin-left:16px; }.sidebar { grid-template-columns:1fr; gap:20px; padding:8px 16px 20px; }.support>summary { padding:12px 16px; }.composer-actions small { max-width:130px; } }
/* Keep the shared conversation calm, readable and usable above the keyboard. */
:root { --bubble:#f0f0ee; --panel:#fafaf9; --line:#e7e7e3; --muted:#66665f; }
@media(prefers-color-scheme:dark) { :root { --bubble:#30302f; --panel:#20201f; --line:#383835; --muted:#b0b0a8; } }
body { -webkit-text-size-adjust:100%; }
main { height:100vh; height:100dvh; }
header { height:60px; gap:12px; }
.brand { display:grid; place-items:center; width:28px; height:28px; border:1px solid var(--line); border-radius:9px; font-size:18px; }
header small { margin-left:auto; }
.chat-head { border-bottom:0; padding-top:16px; padding-bottom:12px; }
.chat-head select { width:100%; text-overflow:ellipsis; font-size:15px; }
#chat-state { padding:4px 9px; background:var(--panel); border-radius:20px; }
#chat-state:empty { display:none; }
.timeline { padding-top:24px; padding-bottom:24px; overscroll-behavior:contain; }
.message { line-height:1.65; margin-bottom:28px; }
.message.user { margin-left:64px; padding:12px 18px; border-radius:18px 18px 5px 18px; }
.speaker { font-weight:500; margin-bottom:7px; }
.empty { min-height:190px; display:flex; flex-direction:column; justify-content:center; align-items:center; gap:8px; margin:0; padding:24px 8px; }
.empty strong { font-size:22px; font-weight:500; letter-spacing:-.5px; color:var(--text); }
.empty p { max-width:340px; font-size:14px; line-height:1.65; margin:0; }
.composer { padding-bottom:max(16px,env(safe-area-inset-bottom)); }
.composer form { padding:14px 16px; border-radius:20px; }
.composer label { color:var(--text); font-weight:500; }
textarea { font-size:16px; line-height:1.5; min-height:72px; }
.composer-actions small { font-size:12px; line-height:1.5; max-width:360px; }
button.primary { border-radius:12px; padding-inline:20px; }
#guest-queue { color:var(--text); font-size:12px; margin:10px 0 0; }
#guest-queue:not([hidden]) + #prompt-feedback[data-tone=success] { display:none; }
#prompt-feedback:empty { display:none; }
#prompt-feedback { font-size:12px; color:var(--muted); margin:12px 0 0; }
#prompt-feedback[data-tone=error] { color:var(--text); border-left:2px solid var(--muted); padding-left:10px; }
#view-only { width:calc(100% - 48px); max-width:792px; margin:0 auto 18px; border:1px solid var(--line); border-radius:16px; padding:16px; font-size:13px; }
#view-only strong { color:var(--text); font-weight:500; }
#view-only p { margin:4px 0 12px; }
.support>summary,.footer { padding-inline:max(24px,calc((100% - 792px)/2)); }
.sidebar { max-width:840px; margin:auto; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); }
.login { max-width:420px; padding:32px; }
.login h2 { font-size:32px; letter-spacing:-1px; line-height:1.2; margin:10px 0 18px; }
.login .muted { font-size:15px; line-height:1.7; }
.eyebrow { color:var(--muted); font-size:12px; }
.login-note { text-align:center; color:var(--muted); font-size:12px; margin-top:18px; }
.login input { min-height:48px; font-size:18px; letter-spacing:4px; }
@media(max-width:600px) { header { height:56px; }.chat-head { padding-top:10px; }.chat-head select { font-size:14px; }.message.user { margin-left:28px; }.composer-actions { align-items:flex-end; gap:16px; }.composer-actions small { max-width:220px; font-size:11px; }.composer form { padding:12px 14px; }.composer { padding-bottom:max(10px,env(safe-area-inset-bottom)); }.support>summary { padding:10px 16px; }#view-only { width:calc(100% - 24px); }.login { padding:28px; }.empty { min-height:180px; }.empty strong { font-size:21px; } }
@media(prefers-reduced-motion:reduce) { *, *::before, *::after { animation:none!important; scroll-behavior:auto!important; } }
`;

export const guestScript = String.raw`
(() => {
    const box = document.getElementById("live-chat");
    const status = document.getElementById("connection");
    const selector = document.getElementById("chat-select");
    const timeline = document.getElementById("timeline");
    const heading = document.getElementById("chat-title");
    const activity = document.getElementById("chat-state");
    const more = document.getElementById("new-messages");
    const presence = document.getElementById("presence-count");
    let stopped = false, timer, selected = "", signature = "", chats = [], pointerTimer, lastPoint = 0, pointerSequence = Date.now() * 1000, receivedAt = 0, keyboardPoint = false;
    const pointerToggle = document.querySelector("[name=pointers]"), csrf = document.querySelector("[name=csrf]")?.value;
    let pointerEnabled = !!pointerToggle?.checked;
    let peers = [];
    const make = (tag, text, cls) => {
        const el = document.createElement(tag);
        el.textContent = text;
        if (cls)
            el.className = cls;
        return el;
    };
    ${guestTransportScript}
    ${guestMarkupScript}
    const ticket = document.querySelector('input[name="messageId"]');
    function renderMessageText(message) {
        if (message.markup && !message.draft) {
            const body = make("div", "", "formatted");
            appendGuestMarkup(body, message.markup);
            return body;
        }
        const text = make("p", "");
        text.textContent = message.text;
        return text;
    }
    function setText(element, value) {
        if (element && element.textContent !== value)
            element.textContent = value;
    }
    function renderHostUpdates(data) {
        const replies = document.getElementById("host-replies");
        const recent = document.getElementById("recent-prompts");
        let repliesChanged = false, decisionsChanged = false;
        if (replies && replies.dataset.signature !== JSON.stringify(data.replies)) {
            replies.dataset.signature = JSON.stringify(data.replies);
            replies.replaceChildren(...(data.replies.length ? data.replies.map(text => make("article", text, "reply")) : [make("p", "No replies published yet.", "muted")]));
            repliesChanged = true;
        }
        if (recent && recent.dataset.signature !== JSON.stringify(data.recent)) {
            recent.dataset.signature = JSON.stringify(data.recent);
            const list = make("ol", "");
            for (const prompt of data.recent) {
                const item = make("li", "");
                item.append(make("strong", prompt.status), make("p", prompt.text, "suggestion"));
                list.append(item);
            }
            recent.replaceChildren(data.recent.length ? list : make("p", "No suggestions yet.", "muted"));
            decisionsChanged = true;
        }
        if (repliesChanged || decisionsChanged) {
            const announcement = document.getElementById("host-updates");
            setText(announcement, "");
            setText(announcement, [repliesChanged ? "Host replies updated." : "", decisionsChanged ? "Your suggestions updated." : ""].filter(Boolean).join(" "));
        }
    }
    let renderedChat = null;
    const rowMessages = new WeakMap();
    function render() {
        if (!box) return;
        const chat = chats.find(c => c.key === selected);
        if (ticket) {
            const readOnly = !chat || chat !== chats[0];
            ticket.form.hidden = readOnly;
            document.getElementById("view-only").hidden = !chat || !readOnly;
            const busy = chats[0]?.status === "running" || chats[0]?.status === "initializing";
            setText(document.getElementById("composer-hint"), busy ? "The agent is working. You can send another message." : "You’re replying to the same agent in this conversation.");
        }
        const next = chat ? JSON.stringify([chat.key, chat.status, chat.version || chat.messages]) : "empty";
        if (next === signature) return;
        signature = next;
        const scroll = timeline.scrollTop;
        const bottom = timeline.scrollHeight - scroll - timeline.clientHeight < 50;
        setText(heading, chat ? chat.title : "Shared conversation");
        setText(activity, chat ? ({ running:"Working", initializing:"Starting", completed:"Ready", failed:"Needs attention", error:"Needs attention", canceled:"Stopped", closed:"Closed", idle:"Ready" }[chat.status] || "Shared") : "");
        activity.dataset.running = String(chat?.status === "running" || chat?.status === "initializing");
        if (renderedChat !== selected) {
            timeline.replaceChildren();
            renderedChat = selected;
        }
        if (!chat || !chat.messages.length) {
            if (timeline.querySelector(".empty")?.dataset.chat !== (selected || "none")) {
                const empty = make("div", "", "empty");
                empty.dataset.chat = selected || "none";
                empty.append(make("strong", chat ? "A little room to begin." : "Waiting for a conversation"), make("p", chat ? (ticket && chat === chats[0] ? "Send a message to continue with the shared agent. Your host can follow along here." : "Messages will appear here when they’re shared.") : "Your host’s shared messages will appear here when they’re available."));
                timeline.replaceChildren(empty);
            }
        } else {
            timeline.querySelector(".empty")?.remove();
            const existing = [...timeline.children];
            chat.messages.forEach((message, index) => {
                let article = existing[index];
                const previous = article && rowMessages.get(article);
                if (!article) {
                    article = make("article", "", "message " + (message.role === "user" ? "user" : "assistant"));
                    article.append(make("div", message.role === "user" ? "Participant" : "Agent", "speaker"), renderMessageText(message));
                    timeline.append(article);
                } else if (!previous || previous.text !== message.text || previous.role !== message.role || previous.draft !== message.draft) {
                    // Keep the row and unchanged body nodes. Plain streaming suffixes retain text selection.
                    const body = article.children[1];
                    if ((!message.markup || message.draft) && body.tagName === "P" && body.firstChild?.nodeType === 3 && message.text.startsWith(body.textContent)) {
                        body.firstChild.appendData(message.text.slice(body.textContent.length));
                    } else if (body.textContent !== message.text || message.markup) {
                        body.replaceWith(renderMessageText(message));
                    }
                    article.className = "message " + (message.role === "user" ? "user" : "assistant");
                    setText(article.firstChild, message.role === "user" ? "Participant" : "Agent");
                }
                rowMessages.set(article, message);
                article.dataset.message = String(index);
                article.tabIndex = pointerEnabled ? 0 : -1;
            });
            existing.slice(chat.messages.length).forEach(row => row.remove());
        }
        if (bottom) { timeline.scrollTop = timeline.scrollHeight; more.hidden = true; }
        else { timeline.scrollTop = scroll; more.hidden = false; }
    }
    if (selector)
        selector.addEventListener("change", () => {
            clearPointer();
            selected = selector.value;
            signature = "";
            timeline.scrollTop = 0;
            render();
            more.hidden = true;
        });
    if (more)
        more.addEventListener("click", () => {
            timeline.scrollTop = timeline.scrollHeight;
            more.hidden = true;
        });
    document.getElementById("return-primary")?.addEventListener("click", () => {
        if (!chats[0]) return;
        selector.value = chats[0].key;
        selector.dispatchEvent(new Event("change"));
        document.getElementById("prompt")?.focus();
    });
    let liveState = "loading";
    function showConnection() {
        status.hidden = liveState === "live";
        setText(status, liveState === "unavailable" ? "Connection interrupted. Retrying…" : liveState === "loading" ? "Loading shared conversation…" : "Connected");
    }
    function update(data) {
        renderHostUpdates(data);
        const receipt = document.getElementById("guest-queue");
        if (receipt) {
            const labels = { queued: "Your message is queued for the next turn.", held: "Your message is queued. The host has paused delivery.", dispatching: "Paseo is delivering your message to the agent." };
            const label = labels[data.queue] || "";
            setText(receipt, label);
            receipt.hidden = !label;
        }
        liveState = data.state;
        showConnection();
        setText(presence, data.viewers === 1 ? "1 guest sharing presence" : data.viewers + " guests sharing presence");
        if (!box)
            return;
        chats = data.chats;
        peers = data.pointers || [];
        receivedAt = Date.now();
        if (!chats.some(c => c.key === selected))
            selected = chats[0]?.key || "";
        const choices = JSON.stringify(chats.map(c => [c.key, c.title]));
        if (selector.dataset.choices !== choices) {
            selector.replaceChildren(...chats.map(c => {
                const option = make("option", c.title);
                option.value = c.key;
                return option;
            }));
            selector.dataset.choices = choices;
        }
        selector.value = selected;
        selector.disabled = chats.length < 2;
        render();
        renderPointers();
    }
    const transport = createGuestUpdates();
    let suspended = false;
    let polling = false;
    let refreshAfterPoll = false;
    let needsSnapshot = false;

    async function tick(immediate = false) {
        clearTimeout(timer);
        if (stopped || suspended || document.hidden) return;
        if (polling) {
            if (immediate) {
                refreshAfterPoll = true;
                transport.interrupt();
            }
            return;
        }
        polling = true;
        let delay = 750;
        try {
            const result = await transport.read(immediate || needsSnapshot);
            if (stopped || suspended || document.hidden || result.kind === "interrupted") return;
            if (result.kind === "ended") {
                stopped = true;
                update({ state: "unavailable", chats: [], replies: [], recent: [], pointers: [], viewers: 0 });
                setText(status, result.status === 410 ? "This shared view has ended." : "Sign in again to view this conversation.");
                document.querySelectorAll("form button").forEach(button => button.disabled = true);
                return;
            }
            delay = result.delay;
            if (result.kind === "update") {
                update(result.data);
                needsSnapshot = false;
            }
            else if (result.kind === "retry") {
                if (result.stale) {
                    needsSnapshot = true;
                    update({ state: "unavailable", chats: [], replies: [], recent: [], pointers: [], viewers: 0 });
                }
                status.hidden = false;
                setText(status, "Cannot reach the host. Retrying…");
            } else {
                showConnection();
            }
        } finally {
            polling = false;
            const refresh = refreshAfterPoll;
            refreshAfterPoll = false;
            if (!stopped && !suspended && !document.hidden) timer = setTimeout(() => tick(refresh), refresh ? 0 : delay);
        }
    }
    const promptForm = document.querySelector("form[action=\"/prompt\"]");
    document.getElementById("prompt")?.addEventListener("keydown", event => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.isComposing && !promptForm.hidden) {
            event.preventDefault();
            promptForm.requestSubmit();
        }
    });
    if (promptForm)
        promptForm.addEventListener("submit", async (event) => {
            event.preventDefault();
            const button = promptForm.querySelector("button");
            if (button.disabled)
                return;
            button.disabled = true;
            const input = document.getElementById("prompt");
            const text = input.value;
            const feedback = document.getElementById("prompt-feedback");
            const label = button.textContent;
            button.textContent = "Sending…";
            promptForm.setAttribute("aria-busy", "true");
            feedback.dataset.tone = "pending";
            setText(feedback, ticket ? "Sending your message to the shared agent…" : "Sending your suggestion for review…");
            try {
                const fields = new URLSearchParams({ csrf, text });
                if (ticket) fields.set("messageId", ticket.value);
                const res = await fetch("/prompt", { method: "POST", body: fields });
                if (ticket && !res.ok) {
                    const message = res.status === 429 ? "Please wait before sending another message." :
                        res.status === 410 || res.status === 403 ? "This chat is unavailable. Check with the host." :
                        "Check the chat before resending. Refresh to get a new message form.";
                    feedback.dataset.tone = "error";
                    setText(feedback, message);
                    return;
                }
                if (ticket) {
                    const next = res.headers.get("X-Guest-Next-Message");
                    if (!next) throw Error();
                    ticket.value = next;
                }
                if (!res.ok)
                    throw Error();
                if (input.value === text)
                    input.value = "";
                feedback.dataset.tone = "success";
                setText(feedback, ticket ? "Message accepted by the shared agent. It will appear in the conversation." : "Your suggestion is with the host for review.");
                await tick(true);
            }
            catch {
                feedback.dataset.tone = "error";
                setText(feedback, ticket ? "Connection lost. Check the shared chat for your message." : "Could not submit your suggestion. Your draft is unchanged. Try again.");
            }
            finally {
                button.disabled = false;
                button.textContent = label;
                promptForm.removeAttribute("aria-busy");
            }
        });
    const form = document.getElementById("presence-form");
    if (form)
        form.addEventListener("submit", async (event) => {
            event.preventDefault();
            const button = form.querySelector("button");
            button.disabled = true;
            try {
                const values = new URLSearchParams();
                values.set("csrf", form.querySelector("[name=csrf]").value);
                values.set("enabled", form.querySelector("[name=enabled]").checked ? "on" : "off");
                values.set("pointers", pointerToggle?.checked ? "on" : "off");
                const res = await fetch("/presence", { method: "POST", body: values });
                if (!res.ok)
                    throw Error();
                pointerEnabled = !!pointerToggle?.checked;
                signature = "";
                render();
                await tick(true);
                document.getElementById("presence-feedback").textContent = "Presence preference saved.";
            }
            catch {
                document.getElementById("presence-feedback").textContent = "Could not save. Try again.";
            }
            finally {
                button.disabled = false;
            }
        });
    function renderPointers() {
        if (!timeline)
            return;
        timeline.querySelectorAll(".pointer").forEach(p => p.remove());
        let count = 0;
        if (pointerEnabled && !document.hidden)
            for (const point of peers) {
                if (Date.now() - receivedAt >= point.ttl)
                    continue;
                const chat = chats.find(c => c.key === selected);
                if (!chat || point.chat !== selected || point.version !== chat.version)
                    continue;
                const target = timeline.querySelector("[data-message=\"" + point.message + "\"]");
                if (!target)
                    continue;
                const marker = make("span", point.label, "pointer");
                marker.setAttribute("aria-hidden", "true");
                marker.style.left = "min(" + (point.x * 100) + "%, calc(100% - 90px))";
                marker.style.top = (point.y * 100) + "%";
                target.append(marker);
                count++;
            }
        const label = document.getElementById("pointer-status");
        if (label)
            setText(label, pointerEnabled ? (count ? count + " guest pointer" + (count === 1 ? "" : "s") + " in this chat" : "Message pointers on · No other pointers in this chat") : "Message pointers off");
        clearTimeout(pointerTimer);
        if (count)
            pointerTimer = setTimeout(() => {
                peers = [];
                renderPointers();
            }, Math.max(1, Math.min(...peers.map(p => p.ttl))));
    }
    function postPointer(values) {
        const body = new URLSearchParams({ csrf, sequence: String(++pointerSequence), ...values });
        void fetch("/pointer", { method: "POST", body, keepalive: true }).catch(() => {
        });
    }
    function clearPointer() {
        if (pointerEnabled)
            postPointer({ clear: "on" });
    }
    function point(target, x, y) {
        if (!pointerEnabled || document.hidden || Date.now() - lastPoint < 250)
            return;
        const chat = chats.find(c => c.key === selected);
        if (!chat)
            return;
        lastPoint = Date.now();
        postPointer({ chat: chat.key, version: chat.version, message: target.dataset.message, x: String(x), y: String(y) });
    }
    if (timeline) {
        timeline.addEventListener("pointermove", event => {
            keyboardPoint = false;
            const target = event.target.closest("[data-message]");
            if (!target)
                return;
            const rect = target.getBoundingClientRect();
            if (rect.width && rect.height)
                point(target, Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)), Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)));
        });
        timeline.addEventListener("focusin", event => {
            const target = event.target.closest("[data-message]");
            if (target) {
                keyboardPoint = true;
                point(target, 0.5, 0.5);
            }
        });
        timeline.addEventListener("pointerleave", () => {
            if (!keyboardPoint)
                clearPointer();
        });
        timeline.addEventListener("focusout", event => {
            if (keyboardPoint && event.relatedTarget && !timeline.contains(event.relatedTarget))
                clearPointer();
        });
    }
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) {
            clearTimeout(timer);
            transport.interrupt();
            clearPointer();
            peers = [];
            renderPointers();
        }
        else
            tick(true);
    });
    window.addEventListener("pagehide", () => {
        suspended = true;
        clearTimeout(timer);
        transport.interrupt();
        clearPointer();
    });
    window.addEventListener("pageshow", event => {
        suspended = false;
        if (event.persisted) tick(true);
    });
    tick();
})();
`;
