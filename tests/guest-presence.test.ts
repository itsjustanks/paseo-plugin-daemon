import { afterEach, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { Script } from "node:vm";
import { guestPage } from "../server/guest-page";
import { guestScript } from "../server/guest-ui";
let page: Awaited<ReturnType<typeof guestPage>> | undefined;
afterEach(async () => { vi.restoreAllMocks(); await page?.close(); page = undefined; });
async function setup() {
    let chats = [{ title: "Design", status: "running", messages: [{ role: "user", text: "Review the layout" }, { role: "assistant", text: "A synthetic answer" }] }, { title: "Code", status: "idle", messages: [{ role: "assistant", text: "Other chat" }] }];
    page = await guestPage("123456", Infinity, async () => chats);
    const base = 'http://localhost:' + page.port;
    const post = (path: string, body: Record<string, string>, cookie = '') => fetch(base + path, { method: 'POST', redirect: 'manual', headers: { origin: base, cookie, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
    async function client() { const login = await post('/login', { pin: '123456' }); const cookie = login.headers.get('set-cookie')!.split(';')[0]; const html = await (await fetch(base, { headers: { cookie } })).text(); const csrf = /name="csrf" value="([^"]+)"/.exec(html)![1]; return { cookie, csrf, post: (path: string, data: Record<string, string>) => post(path, { csrf, ...data }, cookie), read: async () => await (await fetch(base + '/updates', { headers: { cookie } })).json() as {
            viewers: number;
            pointers: {
                label: string;
                x: number;
                y: number;
                chat: string;
            }[];
            chats: {
                key: string;
                version: string;
            }[];
        } }; }
    const a = await client(), b = await client();
    await a.read();
    await new Promise(r => setTimeout(r, 10));
    return { a, b, post, base, setChats: (next: typeof chats) => { chats = next; } };
}
it('keeps the script executable and the CSP hash exact', async () => {
    new Script(guestScript);
    const { a, base } = await setup();
    const res = await fetch(base, { headers: { cookie: a.cookie } });
    expect(res.headers.get('content-security-policy')).toContain(createHash('sha256').update(guestScript).digest('base64'));
    expect(await res.text()).toContain('Share message pointers');
});
it('counts only authenticated opted-in fresh sessions and supports Infinity', async () => {
    const { a, b, post } = await setup();
    expect(page!.active()).toBe(true);
    expect(page!.viewerCount()).toBe(0);
    expect((await post('/presence', { enabled: 'on' })).status).toBe(403);
    await a.post('/presence', { enabled: 'on' });
    await b.post('/presence', { enabled: 'on' });
    expect((await a.read()).viewers).toBe(2);
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 21000);
    expect(page!.viewerCount()).toBe(0);
    expect((await b.read()).viewers).toBe(1);
    await b.post('/presence', { enabled: 'off' });
    expect(page!.viewerCount()).toBe(0);
});
it('requires both pointer opt-ins, bounds coordinates, expires and clears positions', async () => {
    const { a, b } = await setup();
    const chat = (await a.read()).chats[0];
    const pos = { chat: chat.key, version: chat.version, message: '0', x: '.25', y: '.75', sequence: '1' };
    expect((await a.post('/pointer', pos)).status).toBe(403);
    await a.post('/presence', { pointers: 'on' });
    await b.post('/presence', { pointers: 'on' });
    expect((await a.post('/pointer', { ...pos, sequence: '2', x: '2' })).status).toBe(400);
    expect((await a.post('/pointer', { ...pos, sequence: '3' })).status).toBe(200);
    expect((await a.read()).pointers).toHaveLength(0);
    expect((await b.read()).pointers[0]).toMatchObject({ label: 'Guest 1', x: .25, y: .75, chat: chat.key });
    await b.post('/presence', { pointers: 'off' });
    expect((await b.read()).pointers).toHaveLength(0);
    await b.post('/presence', { pointers: 'on' });
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 3100);
    expect((await b.read()).pointers).toHaveLength(0);
    vi.restoreAllMocks();
    await a.post('/pointer', { clear: 'on', sequence: '10' });
    await a.post('/pointer', { ...pos, sequence: '9' });
    expect((await b.read()).pointers).toHaveLength(0);
});
it('rejects wrong chats and versions and removes pointers after snapshot changes', async () => {
    const { a, b, setChats } = await setup();
    await a.post('/presence', { pointers: 'on' });
    await b.post('/presence', { pointers: 'on' });
    const chat = (await a.read()).chats[0];
    const pos = { chat: chat.key, version: chat.version, message: '0', x: '.5', y: '.5', sequence: '1' };
    expect((await a.post('/pointer', { ...pos, chat: 'private', sequence: '1' })).status).toBe(400);
    expect((await a.post('/pointer', { ...pos, version: 'stale', sequence: '2' })).status).toBe(400);
    await a.post('/pointer', { ...pos, sequence: '3' });
    setChats([{ title: 'Design', status: 'idle', messages: [{ role: 'assistant', text: 'Replacement' }] }]);
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 4500);
    await b.read();
    await new Promise(r => setTimeout(r, 10));
    expect((await b.read()).pointers).toHaveLength(0);
});
