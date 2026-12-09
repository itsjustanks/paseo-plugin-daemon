import { guestMarkupScript } from "./guest-markdown";

/** Standalone guest assets. No remote dependencies or owner desktop access. */
export const guestStyle = `
:root {
  color-scheme: light dark;
  font: 15px/1.55 system-ui,sans-serif;
  --bg: #f8f9fb;
  --panel: #fff;
  --text: #20242c;
  --muted: #626977;
  --line: #dde1e8;
  --tint: #edf1f7;
  --accent: #315ecc;
}
@media (prefers-color-scheme:dark) {
  :root {
    --bg: #15181e;
    --panel: #1c2028;
    --text: #eef0f5;
    --muted: #a7aebb;
    --line: #353c48;
    --tint: #272e3c;
    --accent: #9db9ff;
  }
}
* {
  box-sizing: border-box;
}
body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
}
main {
  max-width: 1120px;
  margin: auto;
  padding: 24px;
}
header {
  display: flex;
  align-items: center;
  gap: 12px;
  border-bottom: 1px solid var(--line);
  padding-bottom: 18px;
  margin-bottom: 24px;
}
.brand {
  background: var(--text);
  color: var(--panel);
  border-radius: 12px;
  width: 40px;
  height: 40px;
  display: grid;
  place-items: center;
  font-size: 22px;
}
h1 {
  font-size: 20px;
  margin: 0;
}
h2 {
  font-size: 17px;
  margin: 0 0 12px;
}
p {
  margin: 8px 0;
}
.muted, small {
  color: var(--muted);
}
.layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 300px;
  gap: 24px;
  align-items: start;
}
.card {
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 20px;
  min-width: 0;
}
.sidebar {
  display: grid;
  gap: 16px;
}
section+section {
  margin-top: 18px;
}
.sidebar section+section {
  margin: 0;
}
.chat-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 12px;
  border-bottom: 1px solid var(--line);
  padding-bottom: 16px;
}
.chat-head>div {
  min-width: 0;
  flex: 1;
}
.chat-head h2 {
  overflow-wrap: anywhere;
  margin: 0;
}
.chat-head label {
  display: block;
  color: var(--muted);
  font-size: 13px;
}
.chat-head select {
  margin-top: 6px;
  max-width: 100%;
}
.timeline {
  max-height: 65vh;
  min-height: 180px;
  overflow: auto;
  overflow-wrap: anywhere;
  padding: 16px 0;
  scrollbar-gutter: stable;
}
.message {
  position: relative;
  margin: 0 0 22px;
  max-width: 95%;
}
.message.user {
  margin-left: 32px;
  background: var(--tint);
  border-radius: 12px;
  padding: 14px;
}
.message.assistant {
  padding: 0 4px;
}
.pointer {
  position: absolute;
  pointer-events: none;
  z-index: 2;
  font-size: 11px;
  font-weight: 650;
  color: var(--accent);
  background: var(--panel);
  border: 1px solid var(--accent);
  border-radius: 5px;
  padding: 0 3px;
  max-width: 90px;
  transform: translate(-3px,-3px);
  white-space: nowrap;
}
.pointer::before {
  content: "↖";
  font-size: 22px;
}
.speaker {
  font-size: 12px;
  font-weight: 650;
  color: var(--muted);
}
.message p,.reply,.suggestion {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.message p {
  margin: 6px 0 0;
}
.empty {
  padding: 28px 0;
  color: var(--muted);
}
input,textarea,select,button {
  font: inherit;
}
textarea,input[type=password],select {
  width: 100%;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--panel);
  color: var(--text);
}
textarea {
  min-height: 130px;
  resize: vertical;
  margin: 8px 0;
}
button,.button {
  min-height: 44px;
  padding: 10px 14px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: var(--tint);
  color: var(--text);
  cursor: pointer;
}
button.primary {
  background: var(--accent);
  color: var(--panel);
  border-color: transparent;
}
button: hover {
  filter: brightness(.96);
}
:focus-visible {
  outline: 3px solid var(--accent);
  outline-offset: 3px;
}
button: disabled {
  opacity: .6;
  cursor: wait;
}
.check {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  min-height: 44px;
}
.check input {
  margin-top: 6px;
}
a {
  color: var(--accent);
  text-underline-offset: 3px;
}
ol {
  list-style: none;
  margin: 0;
  padding: 0;
}
li+li {
  border-top: 1px solid var(--line);
  margin-top: 12px;
  padding-top: 12px;
}
.reply+.reply {
  border-top: 1px solid var(--line);
  padding-top: 12px;
}
.notice {
  padding: 12px;
  background: var(--tint);
  border-radius: 8px;
}
#new-messages[hidden] {
  display: none;
}
.footer {
  font-size: 13px;
  color: var(--muted);
  margin-top: 18px;
}
.login {
  max-width: 430px;
  margin: 50px auto;
}
.login label {
  display: block;
}
.login input {
  margin: 8px 0 16px;
}
.login button {
  width: 100%;
}
@media (max-width:740px) {
  main {
    padding: 16px;
  }
  .layout {
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }
  .card {
    padding: 16px;
  }
  header {
    margin-bottom: 16px;
  }
  .timeline {
    max-height: 60vh;
  }
  .message.user {
    margin-left: 16px;
  }
  .chat-head {
    display: block;
  }
  .chat-head select {
    margin-bottom: 10px;
  }
}
@media (prefers-reduced-motion:reduce) {
  * {
    scroll-behavior: auto!important;
  }
}

.layout > *, .formatted { min-width: 0; }
.formatted { max-width: 100%; overflow-wrap: anywhere; }
.formatted ol { list-style-type: decimal; }
.formatted li + li { border: 0; margin-top: .15em; padding-top: 0; }
.formatted ul, .formatted ol { padding-inline-start: 1.45em; margin-block: .6em; }
.formatted li > p { margin-block: .2em; }
.formatted pre { white-space: pre; overflow-x: auto; padding: .75em; border-radius: 6px; background: var(--tint); }
.formatted code { font: .9em ui-monospace, monospace; }
.formatted blockquote { margin-inline: 0; padding-inline-start: .75em; border-inline-start: 2px solid var(--line); }
.formatted table { display: block; max-width: 100%; overflow-x: auto; border-collapse: collapse; }
.formatted th, .formatted td { min-width: 8ch; padding: .3em .6em; text-align: start; border: 1px solid var(--line); }
.formatted > :first-child { margin-top: 0; }
.formatted > :last-child { margin-bottom: 0; }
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
    ${guestMarkupScript}
    function renderMessageText(message) {
        if (message.markup) {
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
    function render() {
        if (!box)
            return;
        const chat = chats.find(c => c.key === selected);
        const next = JSON.stringify(chat || null);
        if (next === signature)
            return;
        signature = next;
        const scroll = timeline.scrollTop;
        const bottom = timeline.scrollHeight - timeline.scrollTop - timeline.clientHeight < 50;
        heading.textContent = chat ? chat.title : "Shared conversation";
        activity.textContent = chat ? ({ running: "Working", initializing: "Starting", completed: "Finished", failed: "Stopped", error: "Stopped", canceled: "Stopped", closed: "Closed", idle: "Idle" }[chat.status] || "Shared") : "";
        timeline.replaceChildren();
        if (!chat || !chat.messages.length) {
            timeline.append(make("p", chat ? "No messages shared in this chat yet." : "No conversations are shared yet.", "empty"));
        }
        else
            for (const [index, message] of chat.messages.entries()) {
                const article = make("article", "", message.role === "user" ? "message user" : "message assistant");
                article.append(make("div", message.role === "user" ? "User" : "Assistant", "speaker"));
                article.append(renderMessageText(message));
                article.dataset.message = String(index);
                article.tabIndex = pointerEnabled ? 0 : -1;
                timeline.append(article);
            }
        if (bottom) {
            timeline.scrollTop = timeline.scrollHeight;
            more.hidden = true;
        }
        else {
            timeline.scrollTop = scroll;
            more.hidden = false;
        }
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
    function update(data) {
        renderHostUpdates(data);
        setText(status, data.state === "unavailable" ? "Connection interrupted. Retrying…" : data.state === "loading" ? "Loading shared conversation…" : box ? "Shared messages · Refreshes every 5 seconds" : "Connected to host");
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
    let polling = false;
    let refreshAfterPoll = false;

    async function tick() {
        clearTimeout(timer);
        if (stopped)
            return;
        if (polling) {
            refreshAfterPoll = true;
            return;
        }
        if (!document.hidden) {
            polling = true;
            try {
                const res = await fetch("/updates", { cache: "no-store" });
                if (res.status === 410 || res.status === 403) {
                    status.textContent = res.status === 410 ? "This shared view has ended." : "Sign in again to view this conversation.";
                    stopped = true;
                    chats = [];
                    peers = [];
                    signature = "";
                    render();
                    renderPointers();
                    document.querySelectorAll("form button").forEach(b => b.disabled = true);
                    return;
                }
                if (!res.ok)
                    throw Error();
                update(await res.json());
            }
            catch {
                status.textContent = "Cannot reach the host. Retrying…";
            }
            finally {
                polling = false;
                if (!stopped) timer = setTimeout(tick, refreshAfterPoll ? 0 : pointerEnabled ? 750 : 5000);
                refreshAfterPoll = false;
            }
        } else
            timer = setTimeout(tick, pointerEnabled ? 750 : 5000);
    }
    const promptForm = document.querySelector("form[action=\"/prompt\"]");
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
            try {
                const res = await fetch("/prompt", { method: "POST", body: new URLSearchParams({ csrf, text }) });
                if (!res.ok)
                    throw Error();
                if (input.value === text)
                    input.value = "";
                setText(feedback, "Your suggestion is with the host for review.");
                await tick();
            }
            catch {
                setText(feedback, "Could not submit your suggestion. Your draft is unchanged. Try again.");
            }
            finally {
                button.disabled = false;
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
                await tick();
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
            clearPointer();
            peers = [];
            renderPointers();
        }
        else
            tick();
    });
    window.addEventListener("pagehide", clearPointer);
    tick();
})();
`;
