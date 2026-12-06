import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { credentialLabel } from "../shared/env-catalog";

const run = promisify(execFile);

/** Only enumerate labels. Do not pass vault values, masks, site URLs or error output to clients. */
export async function readEnvCatalogue(read = async () => (await run("bb", ["env-catalog", "list", "--json"], { timeout: 6000, maxBuffer: 4 * 1024 * 1024, windowsHide: true })).stdout) {
  try {
    const data: unknown = JSON.parse(await read());
    if (!Array.isArray(data)) throw Error("Invalid inventory");
    const entries = data.map(row => credentialLabel.parse(row)).sort((a, b) => a.name.localeCompare(b.name));
    return { available: true, entries };
  } catch { return { available: false, entries: [] }; }
}
