import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, expect, it, vi } from "vitest";
import { registerEnvCatalogue } from "../server/env-catalog";
import { Vault, vaultPaths } from "../server/vault";
import { checkedRecord } from "../shared/vault-record";
import { envCatalogue, issueCredential, saveCredential, credentialHistory, removeCredential } from "../shared/env-catalog";

const base = () => ({ createdAt:"2026-01-01", updatedAt:"2026-01-02", description:"test", tags:["test"] });
const examples = [
  { name:"alpha", kind:"secret", value:"sample\nlong sample", access:null },
  { name:"beta", kind:"ssh", value:null, access:{host:"host.invalid",port:22,username:"user",privateKey:"example\nkey\n",passphrase:"sample passphrase",fingerprint:"test"} },
  { name:"gamma", kind:"ftp", value:null, access:{protocol:"sftp",host:"host.invalid",port:22,username:"user",password:"sample password",root:"/fixture"} },
  { name:"delta", kind:"login", value:null, access:{url:"https://example.invalid",username:"user",password:"sample password"} },
].map(e => checkedRecord({...base(), ...e}));
const dirs: string[] = [];
function directory() { const dir = mkdtempSync(join(tmpdir(),"tools-vault-test-")); dirs.push(dir); return dir; }
const paths = () => vaultPaths(directory(), join(directory(), "private"));
afterEach(() => { vi.unstubAllEnvs(); for (const d of dirs.splice(0)) rmSync(d,{recursive:true,force:true}); });

it("copies all account fields, reopens independently, protects files and emits only labels", () => {
  const path = paths(), first = Vault.open(path);
  try { expect(first.import(examples)).toEqual({inserted:4,unchanged:0,verified:4}); } finally { first.close(); }
  const other = Vault.open(path);
  try {
    expect(other.import(examples)).toEqual({inserted:0,unchanged:4,verified:4});
    for (const row of examples) expect(other.issue(row.name)).toEqual(row);
    expect(other.labels()).toEqual(examples.map(({name,kind})=>({name,kind})).sort((a,b)=>a.name.localeCompare(b.name)));
  } finally { other.close(); }
  for (const file of Object.values(path)) expect(statSync(file).mode & 0o777).toBe(0o600);
  const bytes = readFileSync(path.database);
  for (const token of ["sample password","alpha","sample passphrase","host.invalid"]) expect(bytes.includes(token)).toBe(false);
});
it("rolls back the entire import on conflicts and rejects stale edits", () => {
  const target = Vault.open(paths());
  try {
    target.import([examples[0]]);
    expect(() => target.import([examples[1],{...examples[0],value:"divergent"}])).toThrow(/differs/);
    expect(() => target.import([examples[2],examples[2]])).toThrow(/Duplicate/);
    expect(target.labels()).toHaveLength(1);
    const updated = {...examples[0],value:"updated"};
    target.save(updated, examples[0].updatedAt);
    expect(target.issue(updated.name).value).toBe("updated");
    expect(() => target.save(examples[0],examples[0].updatedAt)).toThrow(/changed/);
    expect(() => target.issue("no such item")).toThrow();
    expect(() => target.save({...examples[1], access:{}}, null)).toThrow();
  } finally { target.close(); }
});
it("refuses a wrong key, missing key, insecure files and modified ciphertext", () => {
  const path=paths(), vault=Vault.open(path);
  vault.import(examples); vault.close();
  const db=new DatabaseSync(path.database);
  db.exec("UPDATE credentials SET box=zeroblob(length(box))"); db.close();
  const reopened=Vault.open(path);
  try { expect(() => reopened.issue("alpha")).toThrow(); } finally { reopened.close(); }
  chmodSync(path.key,0o644);
  expect(() => Vault.open(path)).toThrow();
  chmodSync(path.key,0o600);
  writeFileSync(path.key,Buffer.alloc(32));
  expect(() => Vault.open(path)).toThrow(/does not match/);
  unlinkSync(path.key);
  expect(() => Vault.open(path)).toThrow();
  expect(existsSync(path.key)).toBe(false);
});
it("exposes native single-item operations and lists an empty host without creating its vault", () => {
  vi.stubEnv("HOME",directory()); vi.stubEnv("PASEO_HOME",directory());
  const handlers=new Map<string,Function>();
  registerEnvCatalogue({handle: (rpc:{name:string}, fn:Function)=>handlers.set(rpc.name,fn)} as never);
  const call=(rpc:{name:string}, args={})=>handlers.get(rpc.name)!(args);
  expect(call(envCatalogue)).toEqual({available:true,entries:[]});
  expect(existsSync(vaultPaths().database)).toBe(false);
  expect(call(saveCredential,{record:examples[0],expectedRevision:null})).toEqual({ok:true});
  expect(call(envCatalogue).entries).toEqual([{name:"alpha",kind:"secret"}]);
  expect(call(issueCredential,{name:"alpha",purpose:"Synthetic verification"}).value).toBe(examples[0].value);
  expect(()=>call(saveCredential,{record:examples[0],expectedRevision:null})).toThrow();
  expect(()=>call(issueCredential,{name:"absent",purpose:"Synthetic verification"})).toThrow();
  expect(call(credentialHistory,{name:"alpha",purpose:"Synthetic verification"}).map((entry:{action:string})=>entry.action)).toEqual(["issue","save"]);
  expect(call(credentialHistory,{name:"absent",purpose:"Synthetic verification"})).toEqual([]);
  expect(()=>call(removeCredential,{name:"alpha",expectedRevision:"stale"})).toThrow();
  const revision=call(issueCredential,{name:"alpha",purpose:"Synthetic verification"}).updatedAt;
  expect(call(removeCredential,{name:"alpha",expectedRevision:revision})).toEqual({ok:true});
  expect(call(envCatalogue).entries).toEqual([]);
  unlinkSync(vaultPaths().key);
  expect(call(envCatalogue).available).toBe(false);
});

it("requires an explicit issuance purpose and audits it without the credential value", () => {
  vi.stubEnv("HOME",directory()); vi.stubEnv("PASEO_HOME",directory());
  const handlers = new Map<string,Function>();
  registerEnvCatalogue({handle:(rpc:{name:string},fn:Function)=>handlers.set(rpc.name,fn)} as never);
  const call = (rpc:{name:string}, input:unknown) => handlers.get(rpc.name)!(input);
  call(saveCredential,{record:examples[0],expectedRevision:null});
  for (const input of [{name:"alpha"},{name:"alpha",purpose:" "},{names:["alpha"],purpose:"test"}])
    expect(() => call(issueCredential,input)).toThrow("explicit purpose");
  expect(call(issueCredential,{name:"alpha",purpose:`Test ${examples[0].value}`})).toEqual(expect.objectContaining({name:"alpha"}));
  const events = call(credentialHistory,{name:"alpha"});
  expect(events[0]).toMatchObject({action:"issue",purpose:"Test [redacted]"});
  expect(JSON.stringify(events)).not.toContain(examples[0].value);
  expect(call(envCatalogue,{query:"alp",kind:"secret"}).entries).toHaveLength(1);
  expect(call(envCatalogue,{kind:"ssh"}).entries).toHaveLength(0);
});
it("migrates historical audit rows without changing their actions", () => {
  const path = paths(), initial = Vault.open(path); initial.import([examples[0]]); initial.close();
  const db = new DatabaseSync(path.database);
  db.exec("ALTER TABLE journal DROP COLUMN purpose"); db.close();
  const migrated = Vault.open(path);
  try { expect(migrated.history("alpha")[0]).toMatchObject({action:"import",purpose:null}); }
  finally { migrated.close(); }
});
