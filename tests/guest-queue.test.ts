import { expect, it } from "vitest";
import { guestPage, type GuestQueueState } from "../server/guest-page";

it("pushes native queue receipts only to the visitor who submitted the message", async () => {
  let change!: (snapshot?: GuestQueueState) => void;
  const page = await guestPage("123456", Infinity, async () => [{ title: "Shared chat", status: "running", messages: [] }],
    (_, queueChanged) => { change = queueChanged!; return () => {}; }, async () => "sent");
  const formHeaders = { "content-type": "application/x-www-form-urlencoded" };
  const base = "http://localhost:" + page.port;
  async function signIn() {
    const response = await fetch(base + "/login", { method: "POST", redirect: "manual",
      headers: { ...formHeaders, origin: base }, body: "pin=123456" });
    const cookie = response.headers.get("set-cookie")!.split(";")[0]!;
    const headers = { ...formHeaders, cookie, origin: base };
    const html = await (await fetch(base, { headers })).text();
    const field = (name: string) => new RegExp('name="' + name + '" value="([^"]+)"').exec(html)![1]!;
    return { headers, csrf: field("csrf"), messageId: field("messageId") };
  }
  try {
    const a = await signIn(), b = await signIn();
    const updates = async (guest: typeof a, query = "") => (await fetch(base + "/updates" + query, { headers: guest.headers })).json() as Promise<{ state: string; cursor: string; queue?: string }>;
    await expect.poll(async () => (await updates(a)).state).toBe("live");
    expect((await fetch(base + "/prompt", { method: "POST", headers: a.headers,
      body: new URLSearchParams({ csrf: a.csrf, messageId: a.messageId, text: "A fixture message" }).toString() })).status).toBe(200);
    const before = await updates(a);
    const waiting = updates(a, "?wait=1&since=" + before.cursor);
    const secondBefore = await updates(b);
    const items = [{ id: a.messageId, state: "queued" as const, held: false, text: "private queue payload" }];
    change({ held: false, items });
    const receipt = await waiting;
    expect(receipt.queue).toBe("queued");
    expect(JSON.stringify(receipt)).not.toContain("private queue payload");
    expect(JSON.stringify(receipt)).not.toContain(a.messageId);
    expect(await updates(b)).toEqual(secondBefore);
    change({ held: true, items });
    expect((await updates(a)).queue).toBe("held");
    change({ held: false, items: [{ ...items[0]!, state: "dispatching" }] });
    expect((await updates(a)).queue).toBe("dispatching");
    change(undefined);
    expect((await updates(a)).queue).toBeUndefined();
    change({ held: false, items: [] });
    expect((await updates(a)).queue).toBeUndefined();
  } finally { await page.close(); }
});
