import { expect, it, vi } from "vitest";
import { createGate } from "../server/gate";
import { callGate } from "./gate-request";
import { guestPage } from "../server/guest-page";

it("carries a signed-in visitor from the shared URL to a live reply and an owner-reviewed suggestion", async () => {
  const expires = Date.now() + 60_000;
  const page = await guestPage("123456", expires, async () => [{
    title: "Design review", status: "idle", messages: [{ role: "assistant", text: "The mockup is ready." }],
  }]);
  try {
    const gate = await createGate({ port: page.port, id: "fixture", expiresAt: expires, verify: async () => page.active() });
    try {
      gate.setOrigin("https://guest.example.invalid");
      const link = new URL(gate.openUrl());
      const cookies: string[] = [];
      async function visit(path: string, body?: string | URLSearchParams) {
        const headers = {
          host: link.host, cookie: cookies.join("; "),
          ...(body === undefined ? {} : { origin: link.origin, "content-type": body instanceof URLSearchParams ? "application/x-www-form-urlencoded" : "text/plain" }),
        };
        const response = await callGate(gate, path, headers, body === undefined ? "GET" : "POST", body?.toString());
        for (const value of response.headers["set-cookie"] ?? []) cookies.push(value.split(";")[0]!);
        return response;
      }
      expect((await visit(link.pathname)).status).toBe(200);
      expect((await visit(link.pathname + "/session", link.hash.slice(1))).status).toBe(204);
      expect((await visit("/")).body).toContain("Guest PIN");
      expect((await visit("/login", new URLSearchParams({ pin: "123456" }))).status).toBe(303);
      const view = (await visit("/")).body;
      const csrf = /name="csrf" value="([^"]+)"/.exec(view)?.[1];
      expect(csrf).toBeTruthy();
      await expect.poll(async () => JSON.parse((await visit("/updates")).body).chats?.[0]?.messages?.[0]?.text)
        .toBe("The mockup is ready.");
      expect((await visit("/prompt", new URLSearchParams({ csrf: csrf!, text: "Could we try the compact version?" }))).status).toBe(200);
      expect(page.prompts).toMatchObject([{ text: "Could we try the compact version?", state: "pending" }]);
    } finally {
      await gate.close();
    }
  } finally {
    await page.close();
  }
});

it("allows a visitor to sign in again to an ongoing share after a day away", async () => {
  const clock = vi.spyOn(Date, "now");
  const start = Date.now();
  const page = await guestPage("123456", Infinity);
  const base = "http://localhost:" + page.port;
  async function signIn() {
    const response = await fetch(base + "/login", { method: "POST", redirect: "manual",
      headers: { origin: base, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ pin: "123456" }).toString() });
    expect(response.status).toBe(303);
    return response.headers.getSetCookie()[0]!.split(";")[0]!;
  }
  try {
    const cookie = await signIn();
    clock.mockReturnValue(start + 25 * 3600_000);
    const read = (session: string) => fetch(base + "/updates", { headers: { cookie: session } });
    expect((await read(cookie)).status).toBe(403);
    expect((await read(await signIn())).status).toBe(200);
  } finally {
    clock.mockRestore();
    await page.close();
  }
});

it("keeps a direct message bound to the guest session through the tunnel gate and a lost acknowledgement", async () => {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  const send = vi.fn(async () => { await wait; return "unknown" as const; });
  const page = await guestPage("123456", Infinity, async () => [], undefined, send);
  const gate = await createGate({ port: page.port, id: "fixture", expiresAt: undefined, verify: async () => page.active() });
  try {
    gate.setOrigin("https://guest.example.invalid");
    const link = new URL(gate.openUrl());
    async function enter() {
      const cookies: string[] = [];
      async function visit(path: string, fields?: URLSearchParams | string) {
        const response = await callGate(gate, path, {
          host: link.host, cookie: cookies.join("; "), origin: link.origin,
          "content-type": typeof fields === "string" ? "text/plain" : "application/x-www-form-urlencoded",
        }, fields === undefined ? "GET" : "POST", fields?.toString());
        for (const value of response.headers["set-cookie"] ?? []) cookies.push(value.split(";")[0]!);
        return response;
      }
      await visit(link.pathname + "/session", link.hash.slice(1));
      await visit("/login", new URLSearchParams({ pin: "123456" }));
      const { body } = await visit("/");
      const formValue = (key: string) => new RegExp('name="' + key + '" value="([^"]+)"').exec(body)![1]!;
      return { csrf: formValue("csrf"), id: formValue("messageId"), visit };
    }
    const a = await enter(), b = await enter();
    const form = new URLSearchParams({ csrf: b.csrf, messageId: a.id, text: "Synthetic message" });
    expect((await b.visit("/prompt", form)).status).toBe(409);
    form.set("csrf", a.csrf);
    const submitting = a.visit("/prompt", form);
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    expect((await a.visit("/prompt", form)).status).toBe(409);
    release();
    expect((await submitting).status).toBe(502);
    expect((await a.visit("/prompt", form)).status).toBe(409);
    expect(send).toHaveBeenCalledTimes(1);
    expect(page.prompts).toHaveLength(0);
  } finally { release(); await gate.close(); await page.close(); }
});
