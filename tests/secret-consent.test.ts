import { mkdtempSync, rmSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connect } from "node:net";
import { randomBytes } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import {
  SecretConsentBroker,
  registerSecretConsent,
} from "../server/secret-consent";
import { Vault, vaultPaths } from "../server/vault";
import {
  secretWire,
  secretRequests,
  decideSecretRequest,
} from "../shared/secret-requests";
import { checkedRecord } from "../shared/vault-record";
const dirs: string[] = [],
  closers: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});
function fixture() {
  const home = mkdtempSync(join(tmpdir(), "consent-synthetic-"));
  dirs.push(home);
  const paths = vaultPaths(home, join(home, "keys"));
  const record = checkedRecord({
    name: "EXAMPLE",
    kind: "login",
    value: null,
    access: {
      url: "https://example.invalid",
      username: "fixture",
      password: "synthetic-only-password",
    },
    createdAt: "2026-01-01",
    updatedAt: "2026-01-02",
  });
  const vault = Vault.open(paths);
  vault.import([record]);
  vault.close();
  let enabled = true,
    now = 1000;
  const options = {
    home,
    enabled: async () => enabled,
    openVault: () => Vault.open(paths),
    now: () => now,
    ttlMs: 100,
  };
  const broker = new SecretConsentBroker(options),
    session = randomBytes(32).toString("hex");
  const request = (extra = {}) =>
    broker.handle(
      secretWire.parse({
        op: "request",
        session,
        name: "EXAMPLE",
        field: "password",
        purpose: "Synthetic verification",
        ...extra,
      })
    );
  const collect = (id: unknown, cap = session) =>
    broker.handle(
      secretWire.parse({ op: "collect", session: cap, requestId: id })
    );
  return {
    home,
    paths,
    record,
    options,
    broker,
    session,
    request,
    collect,
    disable() {
      enabled = false;
    },
    expire() {
      now += 101;
    },
  };
}
it("does not issue on discovery/request/approval; only one concurrent collection returns one field", async () => {
  const f = fixture(),
    issue = vi.spyOn(Vault.prototype, "issue");
  expect(
    await f.broker.handle(
      secretWire.parse({ op: "search", query: "EX", limit: 1 })
    )
  ).toEqual({ ok: true, entries: [{ name: "EXAMPLE", kind: "login" }] });
  const row = await f.request();
  expect(row.status).toBe("pending");
  expect(issue).not.toHaveBeenCalled();
  const pending = await f.broker.pending();
  expect(pending.requests[0]).toMatchObject({
    name: "EXAMPLE",
    kind: "login",
    field: "password",
  });
  expect(JSON.stringify(pending)).not.toContain(f.record.access!.password);
  await f.broker.decide(String(row.requestId), "approve");
  expect(issue).not.toHaveBeenCalled();
  const replies = await Promise.all(
    Array.from({ length: 16 }, () => f.collect(row.requestId))
  );
  expect(replies.filter((row) => row.status === "delivered")).toEqual([
    { ok: true, status: "delivered", value: "synthetic-only-password" },
  ]);
  expect(issue).toHaveBeenCalledTimes(1);
  expect(await f.collect(row.requestId)).toEqual({
    ok: true,
    status: "unavailable",
  });
  const vault = Vault.open(f.paths);
  const history = vault.history("EXAMPLE");
  vault.close();
  expect(history[0].action).toBe("issue");
  expect(history[0].purpose).toContain('"field":"password"');
  expect(JSON.stringify(history)).not.toContain(f.record.access!.password);
  expect(
    readFileSync(f.paths.database).includes(
      Buffer.from(f.record.access!.password as string)
    )
  ).toBe(false);
});
it("foreign sessions and unknown ids reveal nothing; denial, expiry and opt-out cannot issue", async () => {
  const f = fixture(),
    issue = vi.spyOn(Vault.prototype, "issue"),
    row = await f.request();
  expect(
    await f.collect(row.requestId, randomBytes(32).toString("hex"))
  ).toEqual({ ok: true, status: "unavailable" });
  expect(await f.collect(randomBytes(32).toString("hex"))).toEqual({
    ok: true,
    status: "unavailable",
  });
  await f.broker.decide(String(row.requestId), "deny");
  expect((await f.collect(row.requestId)).status).toBe("denied");
  const expired = await f.request();
  f.expire();
  expect((await f.collect(expired.requestId)).status).toBe("expired");
  await expect(
    f.broker.decide(String(expired.requestId), "approve")
  ).rejects.toThrow("unavailable");
  const disabled = await f.request();
  await f.broker.decide(String(disabled.requestId), "approve");
  f.disable();
  expect((await f.collect(disabled.requestId)).ok).toBe(false);
  expect((await f.broker.pending()).requests).toEqual([]);
  expect(issue).not.toHaveBeenCalled();
});
it("rotation and deletion invalidate approval both before decision and after approval", async () => {
  const f = fixture(),
    issue = vi.spyOn(Vault.prototype, "issue");
  const first = await f.request();
  let vault = Vault.open(f.paths);
  vault.save(
    {
      ...f.record,
      access: { ...f.record.access, password: "rotated-synthetic" },
    },
    f.record.updatedAt
  );
  vault.close();
  await expect(
    f.broker.decide(String(first.requestId), "approve")
  ).rejects.toThrow("changed");
  const second = await f.request();
  await f.broker.decide(String(second.requestId), "approve");
  vault = Vault.open(f.paths);
  vault.remove("EXAMPLE", vault.revision("EXAMPLE"));
  vault.close();
  expect((await f.collect(second.requestId)).status).toBe("unavailable");
  expect(issue).not.toHaveBeenCalled();
});
it("transactional ciphertext expectation stops rotation at the issuance boundary", () => {
  const f = fixture(),
    vault = Vault.open(f.paths),
    revision = vault.ciphertextRevision("EXAMPLE")!;
  vault.save(
    {
      ...f.record,
      access: { ...f.record.access, password: "changed-synthetic" },
    },
    f.record.updatedAt
  );
  expect(() => vault.issue("EXAMPLE", "Synthetic audit", revision)).toThrow(
    "changed before issuance"
  );
  expect(vault.history("EXAMPLE").some((row) => row.action === "issue")).toBe(
    false
  );
  vault.close();
});
it("rejects bundles, identity/approval injection, invalid sessions and fields; caps retained requests", async () => {
  const f = fixture();
  for (const extra of [
    { field: "access" },
    { field: "value" },
    { field: "__proto__" },
    { name: "absent" },
  ])
    expect((await f.request(extra)).ok).toBe(false);
  for (const extra of [
    { approved: true },
    { origin: "trusted" },
    { names: ["EXAMPLE"] },
    { session: "model-visible" },
    { purpose: "" },
  ])
    expect(
      secretWire.safeParse({
        op: "request",
        session: f.session,
        name: "EXAMPLE",
        field: "password",
        purpose: "test",
        ...extra,
      }).success
    ).toBe(false);
  for (let i = 0; i < 8; i++) expect((await f.request()).ok).toBe(true);
  expect((await f.request()).ok).toBe(false);
  const small = new SecretConsentBroker({ ...f.options, maxPending: 1 });
  await small.handle(
    secretWire.parse({
      op: "request",
      session: f.session,
      name: "EXAMPLE",
      field: "password",
      purpose: "test",
    })
  );
  expect(
    (
      await small.handle(
        secretWire.parse({
          op: "request",
          session: randomBytes(32).toString("hex"),
          name: "EXAMPLE",
          field: "password",
          purpose: "test",
        })
      )
    ).ok
  ).toBe(false);
});
function wire(path: string, input: unknown) {
  return new Promise<any>((resolve, reject) => {
    const socket = connect(path),
      chunks: Buffer[] = [];
    socket.on("connect", () => socket.write(JSON.stringify(input) + "\n"));
    socket.on("data", (part) => chunks.push(part));
    socket.on("error", reject);
    socket.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString()));
      } catch (e) {
        reject(e);
      }
    });
  });
}
it("full socket request→owner RPC decision→bound collection; owner-only permissions and restart isolation", async () => {
  const f = fixture(),
    handlers = new Map<string, Function>(),
    server = {
      handle: (contract: any, fn: Function) => handlers.set(contract.name, fn),
    } as any;
  const handle = registerSecretConsent(server, f.options);
  closers.push(handle.dispose);
  expect(handlers.has(secretRequests.name)).toBe(true);
  expect(handlers.has(decideSecretRequest.name)).toBe(true);
  const path = await handle.socketPath();
  expect(statSync(path).mode & 0o777).toBe(0o600);
  expect(statSync(join(path, "..")).mode & 0o777).toBe(0o700);
  const requested = await wire(path, {
    op: "request",
    session: f.session,
    name: "EXAMPLE",
    field: "username",
    purpose: "Synthetic end-to-end",
  });
  const pending = await handlers.get(secretRequests.name)!({});
  expect(pending.requests[0].origin).toContain("not authenticated");
  await handlers.get(decideSecretRequest.name)!({
    id: requested.requestId,
    decision: "approve",
  });
  expect(
    await wire(path, {
      op: "collect",
      session: f.session,
      requestId: requested.requestId,
    })
  ).toEqual({ ok: true, status: "delivered", value: "fixture" });
  expect(
    (await wire(path, { op: "approve", id: requested.requestId })).ok
  ).toBe(false);
  await handle.dispose();
  const restarted = registerSecretConsent(server, f.options);
  closers.push(restarted.dispose);
  const next = await restarted.socketPath();
  expect(next).not.toBe(path);
  expect(
    (
      await wire(next, {
        op: "collect",
        session: f.session,
        requestId: requested.requestId,
      })
    ).status
  ).toBe("unavailable");
});
it("teardown wins against delayed enable checks", async () => {
  const f = fixture();
  let release!: (value: boolean) => void;
  const broker = new SecretConsentBroker({
    ...f.options,
    enabled: () =>
      new Promise<boolean>((done) => {
        release = done;
      }),
  });
  const work = broker.handle(
    secretWire.parse({
      op: "request",
      session: f.session,
      name: "EXAMPLE",
      field: "password",
      purpose: "test",
    })
  );
  broker.close();
  release(true);
  expect(await work).toEqual({
    ok: false,
    error: "Secret access is disabled.",
  });
});
it("approval is single-decision, cancellation wins, and missing allowed optional fields return no bundle", async () => {
  const f = fixture(),
    row = await f.request();
  const results = await Promise.allSettled([
    f.broker.decide(String(row.requestId), "approve"),
    f.broker.decide(String(row.requestId), "deny"),
  ]);
  expect(
    results.filter((result) => result.status === "fulfilled")
  ).toHaveLength(1);
  const cancelled = new AbortController();
  cancelled.abort();
  expect(
    (
      await f.broker.handle(
        secretWire.parse({
          op: "collect",
          session: f.session,
          requestId: row.requestId,
        }),
        cancelled.signal
      )
    ).ok
  ).toBe(false);
  expect((await f.collect(row.requestId)).status).toBe("delivered");
  const missing = await f.request({ field: "host" });
  await f.broker.decide(String(missing.requestId), "approve");
  expect(await f.collect(missing.requestId)).toEqual({
    ok: true,
    status: "unavailable",
  });
});
it("delivers numeric and secret-kind fields independently with per-kind allowlists", async () => {
  const f = fixture(),
    vault = Vault.open(f.paths);
  vault.import([
    checkedRecord({
      ...f.record,
      name: "TOKEN",
      kind: "secret",
      value: "synthetic-token",
      access: null,
    }),
    checkedRecord({
      ...f.record,
      name: "FTP",
      kind: "ftp",
      value: null,
      access: {
        host: "example.invalid",
        username: "fixture",
        password: "synthetic",
        protocol: "sftp",
        port: 2222,
      },
    }),
  ]);
  vault.close();
  for (const [name, field, value] of [
    ["TOKEN", "value", "synthetic-token"],
    ["FTP", "port", 2222],
  ] as const) {
    const row = await f.request({ name, field });
    await f.broker.decide(String(row.requestId), "approve");
    expect(await f.collect(row.requestId)).toEqual({
      ok: true,
      status: "delivered",
      value,
    });
  }
  expect((await f.request({ name: "TOKEN", field: "password" })).ok).toBe(
    false
  );
});
it("socket input is size/rate bounded, does not relay decisions, and opt-out is checked after startup", async () => {
  const f = fixture(),
    handle = registerSecretConsent({ handle() {} } as any, f.options);
  closers.push(handle.dispose);
  const path = await handle.socketPath();
  expect(
    (await wire(path, { op: "search", query: "x".repeat(9000) })).error
  ).toBe("Request too large.");
  for (let i = 0; i < 240; i++) await wire(path, { op: "unsupported" });
  expect((await wire(path, { op: "search" })).error).toBe(
    "Request rate limit reached."
  );
  f.disable();
  await expect(handle.socketPath()).rejects.toThrow("disabled");
  expect((await handle.broker.pending()).requests).toEqual([]);
});
it("requesting a new listener during shutdown cannot resurrect authority", async () => {
  const f = fixture();
  let resolve!: (value: boolean) => void;
  const handle = registerSecretConsent({ handle() {} } as any, {
    ...f.options,
    enabled: () =>
      new Promise<boolean>((done) => {
        resolve = done;
      }),
  });
  const opening = handle.socketPath();
  const disposing = handle.dispose();
  resolve(true);
  await expect(opening).rejects.toThrow("disabled");
  await disposing;
});
it("closing during an approved collection's asynchronous enabled check prevents issuance", async () => {
  const f = fixture(),
    row = await f.request();
  await f.broker.decide(String(row.requestId), "approve");
  const issue = vi.spyOn(Vault.prototype, "issue");
  let release!: (value: boolean) => void;
  f.options.enabled = () =>
    new Promise<boolean>((done) => {
      release = done;
    });
  const collecting = f.collect(row.requestId);
  f.broker.close();
  release(true);
  expect((await collecting).ok).toBe(false);
  expect(issue).not.toHaveBeenCalled();
});
it("missing fields do not create issuance audit rows", async () => {
  const f = fixture(),
    row = await f.request({ field: "host" });
  await f.broker.decide(String(row.requestId), "approve");
  expect((await f.collect(row.requestId)).status).toBe("unavailable");
  const vault = Vault.open(f.paths);
  expect(vault.history("EXAMPLE").some((row) => row.action === "issue")).toBe(
    false
  );
  vault.close();
});
it("bounds approved field size before issuance audit", async () => {
  const f = fixture(),
    vault = Vault.open(f.paths);
  vault.save(
    {
      ...f.record,
      access: { ...f.record.access, password: "x".repeat(65537) },
    },
    f.record.updatedAt
  );
  vault.close();
  const row = await f.request();
  await f.broker.decide(String(row.requestId), "approve");
  expect((await f.collect(row.requestId)).status).toBe("unavailable");
  const reopened = Vault.open(f.paths);
  expect(
    reopened.history("EXAMPLE").some((row) => row.action === "issue")
  ).toBe(false);
  reopened.close();
});
