import type { PluginServerContext } from "@getpaseo/plugin/server";
import { predictionDiagnostics } from "../shared/prediction-diagnostics";
import { PaseoCli, runCli, type CliRun } from "./paseo-cli";

/** Read-only checks. Never runs claude -p, regenerates a prediction or reads auth. */
export function registerPredictionDiagnostics(server: PluginServerContext, cli = new PaseoCli(), run: CliRun = runCli) {
  server.handle(predictionDiagnostics, async () => {
    const [plugins, claude] = await Promise.all([cli.list(), run("claude", ["--version"], 8000)]);
    const generator = plugins?.find(plugin => plugin.id === "prompt-suggestions");
    const status: "unknown" | "unavailable" | "disabled" | "running" = !plugins ? "unknown" : !generator ? "unavailable" : !generator.enabled ? "disabled" : generator.status === "running" ? "running" : "unavailable";
    return { generator: status, claudeInstalled: claude.code === 0 && !claude.timedOut };
  });
}
