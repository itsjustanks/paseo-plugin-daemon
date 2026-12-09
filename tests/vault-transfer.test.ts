import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerVaultTransfers } from "../server/vault-transfer";
import { parseVaultTransfer } from "../server/vault-transfer-format";
import { Vault, vaultPaths } from "../server/vault";
import { applyVaultImport, issueVaultExport, previewVaultExport, previewVaultImport } from "../shared/vault-transfer";

// The same field shapes as BB Env Catalog's exportAll and access schemas.
const bbRecords = [
  { name: "API_KEY", kind: "secret", value: 'synthetic line\nwith "quotes" and \\n text', access: null, description: "Fixture", service: "Tests", tags: ["fixture"] },
  { name: "SSH_ACCOUNT", kind: "ssh", value: null, access: { host: "fixture.invalid", port: 22, username: "fixture", privateKey: "synthetic key\nline two\n", passphrase: "ssh fixture passphrase", fingerprint: "SHA256:fixture" } },
  { name: "SFTP_ACCOUNT", kind: "ftp", value: null, access: { protocol: "sftp", host: "files.invalid", port: 22, username: "fixture", password: "fixture ftp password", root: "/fixture", fingerprint: "SHA256:fixture2" } },
  { name: "SITE_LOGIN", kind: "login", value: null, access: { host: "login.invalid", url: "https://login.invalid", username: "fixture", password: "fixture login password" } },
];

function register() {
  const handlers = new Map<string, (input: unknown) => any>();
  registerVaultTransfers({ handle: (rpc: { name: string }, handler: (input: unknown) => any) => handlers.set(rpc.name, handler) } as never);
  return (rpc: { name: string }, input: unknown) => handlers.get(rpc.name)!(input);
}

const hostId = "fixture-owner";
const approved = { hostId, confirmed: true as const };
const exportChoice = { hostId, format: "json" as const };
const content = JSON.stringify(bbRecords);
let directory: string;
let call: ReturnType<typeof register>;
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "tools-vault-transfer-"));
  vi.stubEnv("HOME", directory);
  vi.stubEnv("PASEO_HOME", join(directory, "paseo"));
  call = register();
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); rmSync(directory, { recursive: true, force: true }); });

function inspect<T>(read: (vault: Vault) => T) {
  const vault = Vault.open();
  try { return read(vault); } finally { vault.close(); }
}

function importText(text: string, overwrite?: boolean) {
  const { revision } = call(previewVaultImport, { hostId, content: text });
  return call(applyVaultImport, { ...approved, content: text, revision, overwrite });
}

describe("owner Vault transfers", () => {
  it("imports the BB JSON shape, previews only labels and issues each export credential separately", () => {
    const preview = call(previewVaultImport, { hostId, content });
    expect(preview.entries).toEqual(bbRecords.map(({ name, kind }) => ({ name, kind, existing: false })));
    expect(JSON.stringify(preview)).not.toMatch(/fixture invalid|passphrase|synthetic line|\.invalid|Fixture/);
    expect(call(applyVaultImport, { ...approved, content, revision: preview.revision }))
      .toEqual({ added: 4, skipped: 0, overwritten: 0 });
    const review = call(previewVaultExport, exportChoice);
    expect(review).toEqual({ count: 4, revision: expect.any(String) });
    expect(inspect(vault => vault.history("API_KEY").map(entry => entry.action))).toEqual(["import"]);
    for (const input of [{ confirmed: false }, { confirmed: undefined }, { purpose: " " }, { purpose: undefined }])
      expect(() => call(issueVaultExport, { ...approved, ...exportChoice, revision: review.revision, purpose: "Synthetic export", ...input })).toThrow(/purpose/);
    expect(inspect(vault => vault.history("API_KEY").map(entry => entry.action))).toEqual(["import"]);

    const purpose = "Synthetic transfer to a test vault";
    const result = call(issueVaultExport, { ...approved, ...exportChoice, revision: review.revision, purpose });
    expect(JSON.parse(result.content)).toEqual([...bbRecords].sort((a, b) => a.name.localeCompare(b.name)));
    expect(Object.keys(result)).toEqual(["content"]);
    for (const { name } of bbRecords)
      expect(inspect(vault => vault.history(name))).toMatchObject([{ action: "issue", purpose }, { action: "import", purpose: null }]);
    vi.stubEnv("PASEO_HOME", join(directory, "separate-paseo"));
    expect(importText(result.content)).toEqual({ added: 4, skipped: 0, overwritten: 0 });
    expect(inspect(vault => vault.verify(parseVaultTransfer(result.content).map(row => ({
      ...row, createdAt: vault.revision(row.name)!, updatedAt: vault.revision(row.name)!,
    }))))).toBe(4);
  });

  it("parses normal .env paste, BB .env quoting, and BB packed accounts", () => {
    const plain = String.raw`# local fixture
export QUOTED="text with \"quotes\"\nnew line" # comment
MULTILINE='first line
second line'
LITERAL=a#b=c
BACKTICK=` + "`first\nsecond`";
    expect(parseVaultTransfer("\uFEFF" + plain.replace(/\n/g, "\r\n"))).toMatchObject([
      { name: "QUOTED", kind: "secret", value: 'text with "quotes"\nnew line', description: "local fixture" },
      { name: "MULTILINE", kind: "secret", value: "first line\nsecond line" },
      { name: "LITERAL", kind: "secret", value: "a#b=c" },
      { name: "BACKTICK", kind: "secret", value: "first\nsecond" },
    ]);
    const bbEnv = bbRecords.map(({ name, kind, value, access }) => {
      const raw = kind === "secret" ? value! : JSON.stringify({ v: 1, kind, access });
      return `# BB metadata [${kind}]\n${name}=${/[ \n"]/.test(raw) ? JSON.stringify(raw) : raw}`;
    }).join("\n");
    expect(importText(bbEnv)).toEqual({ added: 4, skipped: 0, overwritten: 0 });
    const review = call(previewVaultExport, { hostId, format: "env" });
    const { content: exported } = call(issueVaultExport, { ...approved, format: "env", purpose: "Synthetic .env transfer", revision: review.revision });
    expect(parseVaultTransfer(exported)).toMatchObject(bbRecords.map(({ name, kind, value, access }) => ({ name, kind, value, access }))
      .sort((a, b) => a.name.localeCompare(b.name)));
  });

  it("skips by default and preserves a credential’s creation date on explicitly approved overwrite", () => {
    expect(importText("API_KEY=fixture original").added).toBe(1);
    const initial = inspect(vault => vault.issue("API_KEY"));
    const incoming = "API_KEY=fixture updated\nADDED=fixture new";
    const preview = call(previewVaultImport, { hostId, content: incoming });
    expect(preview.entries.map((row: { existing: boolean }) => row.existing)).toEqual([true, false]);
    expect(() => call(applyVaultImport, { hostId, content: incoming, revision: preview.revision, overwrite: true })).toThrow(/confirm/);
    expect(call(applyVaultImport, { ...approved, content: incoming, revision: preview.revision }))
      .toEqual({ added: 1, skipped: 1, overwritten: 0 });
    expect(inspect(vault => vault.issue("API_KEY"))).toEqual(initial);
    expect(importText(incoming, true)).toEqual({ added: 0, skipped: 0, overwritten: 2 });
    const updated = inspect(vault => vault.issue("API_KEY"));
    expect(updated.value).toBe("fixture updated");
    expect(updated.createdAt).toBe(initial.createdAt);
    expect(updated.updatedAt > initial.updatedAt).toBe(true);
  });

  it("rejects changed content, host, expiry, a different registration and a concurrent writer", () => {
    const incoming = "UNCHANGED=fixture new\nRACE=fixture import";
    const { revision } = call(previewVaultImport, { hostId, content: incoming });
    const request = { ...approved, content: incoming, revision, overwrite: true };
    expect(() => call(applyVaultImport, { ...request, hostId: "other" })).toThrow(/review expired or changed/);
    expect(() => call(applyVaultImport, { ...request, content: incoming + " changed" })).toThrow(/review expired or changed/);
    expect(() => register()(applyVaultImport, request)).toThrow(/review expired or changed/);
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now + 11 * 60_000);
    expect(() => call(applyVaultImport, request)).toThrow(/review expired or changed/);
    clock.mockRestore();
    inspect(vault => vault.save(parseVaultTransfer("RACE=fixture concurrent")[0], null));
    expect(() => call(applyVaultImport, request)).toThrow(/review expired or changed/);
    expect(inspect(vault => vault.labels().map(row => row.name))).toEqual(["RACE"]);
    expect(inspect(vault => vault.history("UNCHANGED"))).toEqual([]);
  });

  it("requires a fresh export review after snapshot, format or host changes", () => {
    expect(call(previewVaultExport, exportChoice)).toEqual({ count: 0, revision: null });
    importText("ONLY=fixture one");
    const { revision } = call(previewVaultExport, exportChoice);
    const request = { ...approved, ...exportChoice, revision, purpose: "Synthetic export" };
    expect(() => call(issueVaultExport, { ...request, format: "env" })).toThrow(/review expired or changed/);
    expect(() => call(issueVaultExport, { ...request, hostId: "other" })).toThrow(/review expired or changed/);
    expect(() => register()(issueVaultExport, request)).toThrow(/review expired or changed/);
    vi.stubEnv("PASEO_HOME", join(directory, "other"));
    importText("ONLY=fixture one");
    expect(() => call(issueVaultExport, request)).toThrow(/review expired or changed/);
    vi.stubEnv("PASEO_HOME", join(directory, "paseo"));
    importText("NEW=fixture two");
    expect(() => call(issueVaultExport, request)).toThrow(/review expired or changed/);
    expect(inspect(vault => vault.history("ONLY").map(entry => entry.action))).toEqual(["import"]);
  });

  it("rejects an overwrite when an existing credential is replaced after review", () => {
    importText("EDITED=fixture original");
    const incoming = "ADDED=fixture pending\nEDITED=fixture replacement";
    const { revision } = call(previewVaultImport, { hostId, content: incoming });
    inspect(vault => {
      const edited = parseVaultTransfer("EDITED=fixture concurrent edit")[0];
      vault.save(edited, vault.revision(edited.name));
    });
    expect(() => call(applyVaultImport, { ...approved, content: incoming, revision, overwrite: true }))
      .toThrow(/review expired or changed/);
    expect(inspect(vault => vault.labels().map(row => row.name))).toEqual(["EDITED"]);
    expect(inspect(vault => vault.issue("EDITED").value)).toBe("fixture concurrent edit");
  });

  it("sanitizes invalid input errors and rolls back writes and audit rows on failure", () => {
    for (const value of ["[]", '[{"name":"BAD","value":"synthetic-invalid', "FIRST=synthetic-valid\nSECOND=\"synthetic-invalid", "A=first\nA=second"]) {
      expect(() => call(previewVaultImport, { hostId, content: value })).toThrow(/input|Duplicate|Add at least one/);
      expect(() => call(previewVaultImport, { hostId, content: value })).not.toThrow(/synthetic/);
    }
    expect(inspect(vault => vault.labels())).toEqual([]);
    const db = new DatabaseSync(vaultPaths().database);
    try {
      db.exec(`CREATE TRIGGER reject_second BEFORE INSERT ON credentials
        WHEN (SELECT count(*) FROM credentials) >= 1
        BEGIN SELECT RAISE(ABORT, 'synthetic database diagnostic'); END`);
      expect(() => importText("ONE=fixture one\nTWO=fixture two")).toThrow("No changes were saved");
      expect(inspect(vault => vault.labels())).toEqual([]);
      expect(inspect(vault => vault.history("ONE"))).toEqual([]);
      db.exec("DROP TRIGGER reject_second");
      importText("ONE=fixture one\nTWO=fixture two");
      const { revision } = call(previewVaultExport, exportChoice);
      db.exec(`CREATE TRIGGER reject_second_issue BEFORE INSERT ON journal
        WHEN new.action = 'issue' AND EXISTS (SELECT 1 FROM journal WHERE action = 'issue')
        BEGIN SELECT RAISE(ABORT, 'synthetic database diagnostic'); END`);
      expect(() => call(issueVaultExport, { ...approved, ...exportChoice, revision, purpose: "Synthetic rollback" })).toThrow("Could not export");
      expect(inspect(vault => vault.history("ONE").map(entry => entry.action))).toEqual(["import"]);
    } finally { db.close(); }
  });

  it("does not issue a partial export when the selected format cannot represent a name", () => {
    importText(JSON.stringify([{ name: "Name with spaces", value: "synthetic value" }, { name: "VALID", value: "synthetic value" }]));
    const { revision } = call(previewVaultExport, { hostId, format: "env" });
    expect(() => call(issueVaultExport, { ...approved, format: "env", revision, purpose: "Synthetic export" })).toThrow("require JSON export");
    expect(inspect(vault => vault.history("VALID").map(entry => entry.action))).toEqual(["import"]);
  });

  it("keeps any batch credential pasted into the purpose out of every issue audit", () => {
    importText(content);
    const { revision } = call(previewVaultExport, exportChoice);
    call(issueVaultExport, { ...approved, ...exportChoice, revision, purpose: "Copy fixture login password locally" });
    for (const { name } of bbRecords)
      expect(inspect(vault => vault.history(name))[0]).toMatchObject({ purpose: "[redacted]" });
  });
});
