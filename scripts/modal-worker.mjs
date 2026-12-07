// Host-side transport for an already allocated chat worker. Takes explicit files and argv.
import { link, mkdtemp, rm } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { pathToFileURL } from "node:url";
import { fileURLToPath } from "node:url";
import { basename } from "node:path";

async function connectWorker() {
  const checkout = dirname(dirname(fileURLToPath(import.meta.url)));
  const plugins = dirname(dirname(dirname(checkout)));
  if (!process.env.PASEO_HOME && basename(plugins) === "plugins" && basename(dirname(dirname(checkout))) === "daemon-link")
    process.env.PASEO_HOME = dirname(plugins);
  const { tsImport } = await import("tsx/esm/api");
  const { modalClient } = await tsImport("../server/modal-account.ts", import.meta.url);
  return modalClient();
}

const usage = "node modal-worker.mjs WORKER_NAME SANDBOX_ID put LOCAL /remote/file | get /remote/file LOCAL | exec /remote/cwd -- COMMAND [ARG ...]";
export async function transferOrRun([name, id, op, path, other, ...argv], connect = connectWorker) {
  if (!/^chat-[0-9a-f]{24}$/.test(name ?? "") || !id?.startsWith("sb-") || !path || !other) throw Error(usage);
  if (op === "exec") {
    if (!isAbsolute(path) || other !== "--" || !argv.length) throw Error(usage);
  } else if (!["get", "put"].includes(op) || argv.length || !isAbsolute(op === "get" ? path : other)) throw Error(usage);

  const client = await connect();
  try {
    const box = await client.sandboxes.fromId(id);
    if ((await box.getTags()).paseoWorker !== name) throw Error("The sandbox and chat worker name do not match.");
    if (op === "put") return await box.filesystem.copyFromLocal(path, other);
    if (op === "get") {
      // Publish only a complete download, without replacing an existing local file.
      const stage = await mkdtemp(join(dirname(other), ".modal-download-"));
      try {
        const file = join(stage, "artifact");
        await box.filesystem.copyToLocal(path, file);
        await link(file, other);
      } finally { await rm(stage, { force: true, recursive: true }); }
      return;
    }
    const proc = await box.exec(argv, { workdir: path, mode: "binary", timeoutMs: 3_600_000 });
    const [code] = await Promise.all([proc.wait(),
      pipeline(Readable.fromWeb(proc.stdout), process.stdout, { end: false }),
      pipeline(Readable.fromWeb(proc.stderr), process.stderr, { end: false })]);
    return code >= 0 && code <= 255 ? code : 1;
  } finally { client.close(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === "--help") console.log(usage);
  else transferOrRun(process.argv.slice(2)).then(code => { process.exitCode = code ?? 0; })
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}
