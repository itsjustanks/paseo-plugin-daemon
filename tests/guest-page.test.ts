import { afterEach, expect, it } from "vitest";
import { guestPage } from "../server/guest-page";

let current: Awaited<ReturnType<typeof guestPage>> | undefined;
afterEach(async () => { await current?.close(); current = undefined; });

it("requires the per-view PIN and accepts only a signed-in guest's form for the host to review", async () => {
  current = await guestPage("123456", Date.now() + 60_000);
  const host = "localhost:" + current.port, base = "http://" + host;
  const send = (path: string, data: Record<string,string>, cookie = "") => fetch(base + path, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: "http://" + host, host, cookie }, redirect: "manual", body: new URLSearchParams(data).toString() });
  current.publish("Owner reply A & B");
  const welcome = await (await fetch(base, {headers:{ host }})).text();
  expect(welcome).toContain("Guest PIN");
  expect(welcome).not.toContain("Owner reply");
  const denied = await send("/login", {pin:"222222"});
  expect(denied.status).toBe(403);
  expect(denied.headers.get("set-cookie")).toBeNull();
  const retry = await denied.text();
  expect(retry).toContain('aria-describedby="pin-feedback"');
  expect(retry).toContain('role="alert">Incorrect PIN.');
  expect(retry).toContain('action="/login"');
  expect(retry).not.toContain("222222");
  const login = await send("/login", {pin:"123456"});
  expect(login.status).toBe(303);
  const cookie = login.headers.get("set-cookie")!.split(";")[0]!;
  const view = await (await fetch(base, {headers:{ host, cookie }})).text();
  const mainConversation = view.split('<details class="support">')[0]!;
  expect(mainConversation).toContain('aria-label="Published replies"');
  expect(mainConversation).toContain("Owner reply A &amp; B");
  expect(view.match(/id="host-replies"/g)).toHaveLength(1);
  expect((await send("/prompt", {text:"Hello"}, cookie)).status).toBe(403);
  const csrf = /name="csrf" value="([^"]+)"/.exec(view)![1]!;
  expect((await send("/prompt", {csrf,text:"Please check the design"}, cookie)).status).toBe(200);
  expect(current.prompts).toHaveLength(1);
  expect(current.prompts[0]?.text).toBe("Please check the design");
  const read = async (session: string) => (await fetch(base, { headers: { host, cookie: session } })).text();
  expect(await read(cookie)).toContain("Awaiting host approval");

  const secondLogin = await send("/login", { pin: "123456" });
  const secondCookie = secondLogin.headers.get("set-cookie")!.split(";")[0]!;
  expect(await read(secondCookie)).not.toContain("Please check the design");
  const secondCsrf = /name="csrf" value="([^"]+)"/.exec(await read(secondCookie))![1]!;
  await send("/prompt", { csrf: secondCsrf, text: "Review A & B" }, secondCookie);
  expect(await read(secondCookie)).toContain("Review A &amp; B");
  expect(await read(cookie)).not.toContain("Review A &amp; B");

  const first = current.prompts[0]!;
  first.state = "sending";
  expect(await read(cookie)).toContain("Approved · Sending to chat");
  first.state = "sent";
  current.prompts.shift();
  expect(await read(cookie)).toContain("Sent to chat");
  current.prompts.pop();
  expect(await read(secondCookie)).toContain("Dismissed by host");
});

it("refuses an expired share", async () => {
  current = await guestPage("123456", Date.now() - 100);
  expect((await fetch("http://127.0.0.1:" + current.port)).status).toBe(410);
  expect(current.active()).toBe(false);
});
