// Read-only verification against the installed runtime. Writes no daemon state.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve, join } from "node:path";
const cli = process.env.PASEO_CLI_PACKAGE;
assert(cli, "Set PASEO_CLI_PACKAGE to the installed @getpaseo/cli directory");
const plugin = join(cli, "node_modules/@getpaseo/plugin");
const runtime = await import(pathToFileURL(join(plugin, "dist/server/lifecycle.js")));
assert.equal(JSON.parse(await readFile(join(cli, "package.json"))).version, "0.20.2");
assert.equal(runtime.pluginHookRegistry["agent.turn.before"].waits, false);
const declarations = await readFile(join(plugin, "dist/server/lifecycle.d.ts"), "utf8");
const turn = declarations.split('"agent.turn.before": {')[1].split("};")[0];
assert(!turn.includes("prompt") && !turn.includes("message"));
const locked = await readFile(new URL("../node_modules/@getpaseo/plugin/dist/server/lifecycle.d.ts", import.meta.url), "utf8");
assert(locked.includes('"agent.turn_started"')); assert(!locked.includes("message.dispatch"));
const { compilePlugin } = await import(pathToFileURL(join(cli, "node_modules/@getpaseo/server/dist/server/server/plugins/compiler.js")));
const root = resolve(import.meta.dirname, "..");
const bundles = await compilePlugin({ client: join(root, "index.client.tsx"), server: join(root, "index.server.ts") });
assert.doesNotMatch(bundles.clientBundle, /\bget:\s*\(\s*\)\s*=>\s*from\d*\[key\d*\]/, "Unsafe Hermes module getter");
for (const [name, bundle] of [["server", bundles.serverBundle], ["client", bundles.clientBundle]]) {
  assert(bundle.includes("daemon-link.request-matching.preview"));
  console.log(`${name}: installed 0.20.2 compiler passed (${bundle.length} characters)`);
}
console.log("Registered public hooks:", Object.keys(runtime.pluginHookRegistry).join(", "));
