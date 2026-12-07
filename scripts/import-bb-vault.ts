import { execFile } from "node:child_process";
import { promisify, isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { checkedRecord, credentialLabel, type Credential } from "../shared/vault-record";
import { Vault } from "../server/vault";

const run = promisify(execFile);
async function source(args: string[]) {
  try {
    const { stdout } = await run("bb", ["env-catalog", ...args, "--json"], { encoding: "utf8", timeout: 30_000, maxBuffer: 4 * 1024 * 1024 });
    return JSON.parse(stdout) as unknown;
  } catch { throw Error("Could not read the BB catalogue."); }
}
async function inventory() {
  const rows = z.array(credentialLabel.extend({ updatedAt: z.string() })).safeParse(await source(["list"]));
  if (!rows.success) throw Error("Unexpected BB inventory.");
  return rows.data.sort((a,b) => a.name.localeCompare(b.name));
}
async function copy() {
  if (!process.env.PASEO_HOME || !process.argv.includes("--copy")) throw Error("Set PASEO_HOME to the target daemon and pass --copy.");
  const before = await inventory();
  const records: Credential[] = [];
  for (const row of before) {
    const item = checkedRecord(await source(["get", row.name, "--purpose", "Copy to the owner's Paseo vault"]));
    if (item.name !== row.name || item.kind !== row.kind || item.updatedAt !== row.updatedAt) throw Error("The catalogue changed during the copy.");
    records.push(item);
  }
  if (!isDeepStrictEqual(before, await inventory())) throw Error("The catalogue changed during the copy.");
  let result;
  const vault = Vault.open();
  try { result = vault.import(records); } finally { vault.close(); }
  const reopened = Vault.open();
  try {
    const verifiedAfterReopen = reopened.verify(records);
    const repeat = reopened.import(records);
    const kinds = records.reduce<Record<string,number>>((counts, item) => {
      counts[item.kind] = (counts[item.kind] ?? 0) + 1;
      return counts;
    }, {});
    console.log(JSON.stringify({ ...result, verifiedAfterReopen, repeatInserted: repeat.inserted, kinds }));
  } finally { reopened.close(); }
}
copy().catch(error => {
  // Never serialize a subprocess, a schema error, or the records it may hold.
  const safe = ["The catalogue changed during the copy.", "Could not read the BB catalogue.", "Unexpected BB inventory.",
    "A destination credential differs. No items were overwritten.", "Credential verification failed.", "Check the credential name and account fields.",
    "Set PASEO_HOME to the target daemon and pass --copy."];
  console.error(safe.includes(error?.message) ? error.message : "Could not verify the vault copy.");
  process.exitCode = 1;
});
