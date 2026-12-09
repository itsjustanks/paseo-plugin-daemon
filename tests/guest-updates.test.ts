import { afterEach, expect, it } from "vitest";
import { guestPage } from "../server/guest-page";

let page: Awaited<ReturnType<typeof guestPage>> | undefined;
afterEach(async () => { await page?.close(); page = undefined; });

it.each([false, true])("streams only own decisions plus published replies (live=%s)", async live => {
  page = await guestPage("123456", Infinity, live ? async () => [] : undefined);
  const base = "http://localhost:" + page.port;
  async function guest() {
    const login = await fetch(base + "/login", {
      method: "POST", redirect: "manual",
      headers: { origin: base, "content-type": "application/x-www-form-urlencoded" },
      body: "pin=123456",
    });
    const cookie = login.headers.get("set-cookie")!.split(";")[0];
    const html = await (await fetch(base, { headers: { cookie } })).text();
    const csrf = /name="csrf" value="([^"]+)"/.exec(html)![1];
    return {
      read: async () => await (await fetch(base + "/updates", { headers: { cookie } })).json() as {
        replies: string[]; recent: { id: string; text: string; status: string }[];
      },
      suggest: (text: string) => fetch(base + "/prompt", {
        method: "POST", headers: { cookie, origin: base, "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ csrf, text }).toString(),
      }),
    };
  }
  const a = await guest(), b = await guest();
  expect((await fetch(base + "/updates")).status).toBe(403);
  expect((await a.suggest("A only <script>" )).status).toBe(200);
  expect((await b.suggest("B only")).status).toBe(200);
  expect(page.prompts).toHaveLength(2);
  expect((await a.read()).recent.map(item => item.text)).toEqual(["A only <script>"]);
  expect((await b.read()).recent.map(item => item.text)).toEqual(["B only"]);
  const first = page.prompts[0];
  first.state = "sending";
  expect((await a.read()).recent[0].status).toBe("Approved · Sending to chat");
  first.state = "sent";
  page.prompts.shift();
  expect((await a.read()).recent[0].status).toBe("Sent to chat");
  page.prompts.pop();
  expect((await b.read()).recent[0].status).toBe("Dismissed by host");
  page.publish("Published reply <not markup>");
  expect((await a.read()).replies).toEqual(["Published reply <not markup>"]);
  expect((await b.read()).replies).toEqual(["Published reply <not markup>"]);
  expect(await a.read()).toEqual(await a.read());
  expect(page.prompts).toHaveLength(0);
});
