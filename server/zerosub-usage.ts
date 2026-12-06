import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { paseoHome } from "./memories/env";

// The native Usage source API arrived after the oldest supported Tools daemon.
const Family = z.enum(["claude", "codex"]);
const Accounts = z.object({ accounts: z.array(z.unknown()) });
const Account = z.object({ id: z.string(), family: Family, signedIn: z.boolean(), disabled: z.boolean() });
const Reading = z.object({
  fetchedAt: z.string(), error: z.string().nullish(),
  windows: z.array(z.object({ id: z.string(), label: z.string(), usedPercent: z.number().min(0).max(100), resetsAt: z.string().nullable(), minutes: z.number().positive().nullish() })),
});
const Input = z.object({ key: z.string().regex(/^[a-f0-9]{24}$/) });
const accountKey = (id: string) => createHash("sha256").update(id).digest("hex").slice(0, 24);

async function json(folder: string, file: string): Promise<unknown> {
  return JSON.parse(await readFile(join(folder, file), "utf8"));
}

export function zeroSubUsageSource(folder = join(paseoHome(), "zerosub")) {
  async function accounts() {
    const state = Accounts.safeParse(await json(folder, "state.json").catch(() => null));
    return (state.data?.accounts ?? []).flatMap(raw => {
      const row = Account.safeParse(raw);
      return row.success && row.data.signedIn && !row.data.disabled ? [row.data] : [];
    });
  }
  return {
    id: "zerosub-quotas", label: "ZeroSub", providers: ["claude", "codex"], input: Input,
    async discover(scope: { kind: string }) {
      if (scope.kind !== "global") return [];
      return (await accounts()).map(({ id, family }) => {
        const key = accountKey(id);
        const harness = family === "claude" ? "Claude" : "Codex";
        return { key, label: harness + " · " + key.slice(0, 6), harness, provider: family, input: { key } };
      });
    },
    async fetch(input: unknown) {
      const key = Input.safeParse(input).data?.key;
      const account = (await accounts()).find(a => accountKey(a.id) === key);
      const missing = { status: "unavailable" as const, problem: { kind: "no_quota" as const } };
      if (!account) return missing;
      const raw = await json(folder, "usage.json").catch(() => null);
      const item = raw && typeof raw === "object" ? Object.getOwnPropertyDescriptor(raw, account.id)?.value : null;
      const r = Reading.safeParse(item).data;
      if (!r || !Number.isFinite(Date.parse(r.fetchedAt))) return missing;
      if (r.error) return { status: "error" as const, error: "ZeroSub could not refresh this account. Check its usage in ZeroSub." };
      const windows = r.windows.filter(w => !w.resetsAt || Date.parse(w.resetsAt) > Date.now()).map(w => ({
        id: w.id, label: w.label, usedPct: w.usedPercent, remainingPct: 100 - w.usedPercent, resetsAt: w.resetsAt,
        ...(w.minutes ? { durationSeconds: w.minutes * 60 } : {}),
      }));
      return windows.length ? { status: "available" as const, observedAt: r.fetchedAt, windows } : missing;
    },
  };
}

export function registerZeroSubUsage(server: object) {
  const host = server as { registerUsageSource?(source: ReturnType<typeof zeroSubUsageSource>): void };
  host.registerUsageSource?.(zeroSubUsageSource());
}
