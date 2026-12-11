import { homedir } from "node:os";
import { join } from "node:path";
import { PaseoCli, runCli, type CliRun } from "./paseo-cli";
import { AI_ROUTER } from "../shared/connectors/siblings";
import { recommendations, offeredRecommendations, type RecommendationId } from "../shared/recommendations";
import { z } from "zod";

const inventory = z.array(z.object({
  id: z.string(), name: z.string().nullish(), description: z.string().nullish(), status: z.string(), enabled: z.boolean(),
  installation: z.object({ identity: z.object({ remote: z.string().nullish(), pluginPath: z.string().nullish(), registry: z.object({ id: z.string() }).nullish() }).nullish() }).nullish(),
}));

export function createRecommendations(
  cli = new PaseoCli(), run: CliRun = runCli,
  home = process.env.PASEO_HOME || join(homedir(), ".paseo"),
) {
  const ownerArgs = ["--home", home, "plugin"];
  async function readInstalled() {
    const file = await cli.resolve();
    if (!file) throw new Error("The Paseo CLI is unavailable on this host.");
    const reply = await run(file, [...ownerArgs, "ls", "--json"], 10000);
    if (reply.code !== 0) throw new Error("Could not read installed plugins on this host.");
    let rows: z.infer<typeof inventory>;
    try { rows = inventory.parse(JSON.parse(reply.stdout)); }
    catch { throw new Error("The Paseo CLI returned an unreadable plugin inventory."); }
    return rows;
  }
  async function installed() {
    return (await readInstalled()).map(row => ({
      id: row.id, name: row.name || row.id, description: row.description || "", status: row.enabled ? row.status : "disabled",
    }));
  }
  async function list(includeLater = false, includeAiRouter = false) {
    const rows = await readInstalled();
    // Older paired clients validate this list against their own enum of known IDs.
    const catalog = recommendations.filter(item =>
      (includeLater || item.id !== "paseo-plugin-later") && (includeAiRouter || item.id !== "ai-router"));
    return catalog.map(({ id, source }) => {
      const row = rows.find(item => {
        const identity = item.installation?.identity;
        return item.id === id || identity?.registry?.id === source ||
          (id === AI_ROUTER.id && identity?.pluginPath === "apps/paseo" &&
            identity.remote?.replace(/\.git\/?$/, "") === AI_ROUTER.repoUrl);
      });
      const state = !row ? "available" : !row.enabled ? "disabled" : row.status === "running" ? "running" : "installed";
      return { id, state, ...(row && row.id !== id ? { installedId: row.id } : {}) } as const;
    });
  }
  let active = false;
  async function install(id: RecommendationId) {
    const item = recommendations.find(candidate => candidate.id === id);
    if (!item) throw new Error("Unknown recommendation.");
    if (!offeredRecommendations.some(candidate => candidate.id === id)) throw new Error("This recommendation is no longer offered here. Existing installations are preserved; consult the host parity notes.");
    if (active) throw new Error("Another plugin installation is in progress.");
    active = true;
    try {
      const status = async () => (await list(true, true)).find(row => row.id === id)!;
      const before = await status();
      if (before.state !== "available") return before;
      const file = await cli.resolve();
      if (!file) throw new Error("The Paseo CLI is unavailable on this host.");
      await run(file, [...ownerArgs, "add", item.source, "--json"], 90000);
      const after = await status();
      if (after.state === "available") throw new Error("Installation could not be verified. Check Settings → Plugins on this host.");
      return after;
    } finally { active = false; }
  }
  return { list, install, installed };
}
