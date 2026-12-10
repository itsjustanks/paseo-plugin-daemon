import { expect, it, vi } from "vitest";
import { PaseoCli, type CliResult, type CliRun } from "../server/paseo-cli";
import { createRecommendations } from "../server/recommendations";
import { recommendations } from "../shared/recommendations";

const home = "/host/selected";
const ok = (stdout: string): CliResult => ({ stdout, code: 0, stderr: "", timedOut: false });
const present = (id: string, enabled: boolean) => ({ id, enabled, status: enabled ? "running" : "disabled" });
function fixture(respond: CliRun) {
  const run = vi.fn<CliRun>(respond);
  return { run, catalog: createRecommendations(new PaseoCli(async () => ok("0.19.3"), ["paseo"]), run, home) };
}
it("scopes every operation to the owning daemon and verifies the installation against its fresh inventory", async () => {
  let installed = false;
  const { run, catalog } = fixture(async (_, args) => {
    if (args.includes("add")) { installed = true; return ok("{}"); }
    return ok(JSON.stringify(installed ? [present("genui", true)] : []));
  });
  expect(await catalog.install("genui")).toEqual({ id: "genui", state: "running" });
  expect(run.mock.calls.map(([, args]) => args)).toEqual([
    ["--home", home, "plugin", "ls", "--json"], ["--home", home, "plugin", "add", "anh-chu/genui", "--json"],
    ["--home", home, "plugin", "ls", "--json"],
  ]);
});
it("keeps disabled plugins and installations with custom IDs", async () => {
  const row = { ...present("alias", false), installation: { identity: { registry: { id: "kapybara-org/zerosub" } } } };
  const { run, catalog } = fixture(async () => ok(JSON.stringify([row])));
  expect((await catalog.install("zerosub")).state).toBe("disabled");
  expect(run).toHaveBeenCalledTimes(1);
  expect((await catalog.list()).find(item => item.id === "zerosub")?.installedId).toBe("alias");
});
it("never installs after an unreadable inventory or when the source is outside the list", async () => {
  const { run, catalog } = fixture(async () => ok("{}"));
  await expect(catalog.install("genui")).rejects.toThrow("unreadable");
  await expect(catalog.install("unknown" as never)).rejects.toThrow("Unknown");
  expect(run).toHaveBeenCalledTimes(1);
  expect(recommendations.map(row => row.id)).not.toContain("linear");
});
it("handles concurrent requests and a command that completed without registering", async () => {
  let finish!: (v: CliResult) => void;
  const { catalog } = fixture(async (_, args) => args.includes("add") ? new Promise(resolve => { finish = resolve; }) : ok("[]"));
  const attempt = catalog.install("genui");
  await expect(catalog.install("zerosub")).rejects.toThrow("in progress");
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  finish(ok("{}"));
  await expect(attempt).rejects.toThrow("could not be verified");
});

it("offers Later only to clients that understand its inventory ID", async () => {
  const { catalog } = fixture(async () => ok(JSON.stringify([present("paseo-plugin-later", true)])));
  expect((await catalog.list()).some(row => row.id === "paseo-plugin-later")).toBe(false);
  expect((await catalog.list(true)).find(row => row.id === "paseo-plugin-later")?.state).toBe("running");
  expect((await catalog.install("paseo-plugin-later")).state).toBe("running");
});

it("includes unlisted and disabled installs in the directory and returns only public display metadata", async () => {
  const { catalog } = fixture(async () => ok(JSON.stringify([
    { ...present("custom", true), name: "Tools", description: "Host library", installation: { path: "/private" } },
    present("old", false),
  ])));
  expect(await catalog.installed()).toEqual([
    { id: "custom", name: "Tools", description: "Host library", status: "running" },
    { id: "old", name: "old", description: "", status: "disabled" },
  ]);
});

it("does not offer or install superseded plugins and preserves their inventory", async () => {
  const { catalog, run } = fixture(async () => ok(JSON.stringify([present("folder", true), present("tree-sidebar", false)])));
  const { offeredRecommendations } = await import("../shared/recommendations");
  expect(offeredRecommendations.map(item => item.id)).not.toContain("folder");
  expect(offeredRecommendations.map(item => item.id)).not.toContain("tree-sidebar");
  await expect(catalog.install("folder")).rejects.toThrow("no longer offered");
  await expect(catalog.install("tree-sidebar")).rejects.toThrow("no longer offered");
  expect(run).not.toHaveBeenCalled();
  expect((await catalog.installed()).map(item => item.id)).toEqual(["folder", "tree-sidebar"]);
});

it("offers the OmniRoute companion only to clients that request it, and uses its plugin subdirectory", async () => {
  let installed = false;
  const { run, catalog } = fixture(async (_, args) => {
    if (args.includes("add")) { installed = true; return ok("{}"); }
    return ok(JSON.stringify(installed ? [present("ai-router", true), present("zerosub", true)] : [present("zerosub", true)]));
  });
  expect((await catalog.list(true)).some(row => row.id === "ai-router")).toBe(false);
  expect((await catalog.list(false, true)).find(row => row.id === "ai-router")?.state).toBe("available");
  expect(await catalog.install("ai-router")).toEqual({ id: "ai-router", state: "running" });
  expect(run.mock.calls.filter(([,args]) => args.includes("add")).map(([,args]) => args)).toEqual([
    ["--home", home, "plugin", "add", "git:https://github.com/itsjustanks/paseo-plugin-ai-router.git:apps/paseo", "--json"],
  ]);
});

it("recognizes a custom runtime ID for the router Git subdirectory without reinstalling it", async () => {
  const { run, catalog } = fixture(async () => ok(JSON.stringify([{ ...present("router-alias", false),
    installation: { identity: { remote: "https://github.com/itsjustanks/paseo-plugin-ai-router.git", pluginPath: "apps/paseo" } },
  }])));
  expect(await catalog.install("ai-router")).toEqual({ id: "ai-router", installedId: "router-alias", state: "disabled" });
  expect(run).toHaveBeenCalledTimes(1);
});
