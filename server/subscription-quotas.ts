import { z } from "zod";
import { PaseoCli, runCli, type CliRun } from "./paseo-cli";
import { paseoHome } from "./memories/env";
import { subscriptionQuotas } from "../shared/subscription-accounts";

const percent = z.number().min(0).max(100).nullish();
const report = z.object({
  id: z.string(), sourceLabel: z.string(), account: z.object({ label: z.string().nullish() }),
  report: z.object({
    status: z.enum(["available", "unavailable", "error"]),
    observedAt: z.string().nullish(),
    windows: z.array(z.object({ label: z.string(), remainingPct: percent, usedPct: percent, resetsAt: z.string().nullish() })).optional(),
  }),
});

// Return only the fields shown in the account list. Native reports can include
// provider details and error messages which this screen doesn't need.
export function projectQuotas(value: unknown): z.output<typeof subscriptionQuotas.output> {
  const accounts = z.array(z.unknown()).parse(value).flatMap(raw => {
    const row = report.safeParse(raw).data;
    if (!row) return [];
    return [{
      id: row.id, source: row.sourceLabel, label: row.account.label || row.sourceLabel, status: row.report.status,
      observedAt: row.report.observedAt && Number.isFinite(Date.parse(row.report.observedAt)) ? row.report.observedAt : null,
      windows: (row.report.windows ?? []).map(w => ({
        label: w.label, remainingPct: w.remainingPct ?? (w.usedPct == null ? null : 100 - w.usedPct),
        resetsAt: w.resetsAt && Number.isFinite(Date.parse(w.resetsAt)) ? w.resetsAt : null,
      })),
    }];
  });
  return { accounts };
}

export function readSubscriptionQuotas(cli = new PaseoCli(), run: CliRun = runCli) {
  return async ({ refresh = false }: { refresh?: boolean } = {}) => {
    const binary = await cli.resolve();
    if (!binary) throw new Error("Paseo CLI unavailable.");
    const args = ["--home", paseoHome(), "usage", "ls", "--json"];
    if (refresh) args.push("--refresh");
    const result = await run(binary, args, refresh ? 45_000 : 15_000);
    if (result.code !== 0) throw new Error("This host could not read its native Paseo usage reports.");
    return projectQuotas(JSON.parse(result.stdout));
  };
}
