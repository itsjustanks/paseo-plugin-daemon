import { open } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";

const saved = z.object({
  version: z.literal(1),
  health: z.object({
    checkedAt: z.iso.datetime({ offset: true }),
    results: z.array(z.object({ status: z.string() })),
  }),
});

// Connectors owns its checks and credentials. Tools displays counts from its last completed check.
export async function readConnectorSummary(home = process.env.PASEO_HOME || join(homedir(), ".paseo")) {
  const file = await open(join(home, "plugin-data", "daemon-link", "cache.json"), "r").catch(() => null);
  if (!file) return { report: null };
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > 8 * 1024 * 1024) return { report: null };
    const parsed = saved.safeParse(JSON.parse(await file.readFile("utf8")));
    if (!parsed.success) return { report: null };
    const { checkedAt, results } = parsed.data.health;
    return { report: {
      checkedAt, total: results.length,
      healthy: results.filter(row => row.status === "ok").length,
      signIn: results.filter(row => row.status === "auth-required").length,
    } };
  } catch {
    return { report: null };
  } finally {
    await file.close();
  }
}
