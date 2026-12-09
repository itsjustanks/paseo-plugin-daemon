import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { closeSync, constants, existsSync, fstatSync, fsyncSync, linkSync, lstatSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";
import { accessFields, checkedRecord, type Credential } from "../shared/vault-record";
import { redactSecrets } from "../shared/redaction";
import { paseoHome } from "./memories/env";

export function vaultPaths(home = paseoHome(), configuration = join(homedir(), ".paseo-tools", "vault-keys")) {
  const id = createHash("sha256").update(resolve(home)).digest("hex");
  return { database: join(home, "plugin-data", "daemon-link", "vault", "credentials.sqlite"), key: join(configuration, id + ".key") };
}

function checkPrivate(stat: NonNullable<ReturnType<typeof lstatSync>>, dir: boolean) {
  if ((dir ? !stat.isDirectory() : !stat.isFile() || stat.nlink !== 1) || stat.uid !== process.getuid?.() || (Number(stat.mode) & 0o077)) {
    throw Error("The vault requires owner-only files and directories.");
  }
}
function privateDirectory(path: string) {
  mkdirSync(path, { recursive: true, mode: 0o700 });
  checkPrivate(lstatSync(path), true);
}
function readKey(path: string) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    checkPrivate(fstatSync(fd), false);
    const key = readFileSync(fd);
    if (key.length !== 32) throw Error("Invalid vault key.");
    return key;
  } finally { closeSync(fd); }
}
function loadKey(path: string, databaseExists: boolean) {
  if (!existsSync(path) && !databaseExists) {
    // Publish only a complete key. Concurrent creators keep the first published key.
    const tmp = join(dirname(path), randomUUID() + ".tmp");
    const fd = openSync(tmp, "wx", 0o600);
    try {
      try { writeFileSync(fd, randomBytes(32)); fsyncSync(fd); } finally { closeSync(fd); }
      try { linkSync(tmp, path); } catch (err) { if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err; }
    } finally { unlinkSync(tmp); }
  }
  return readKey(path);
}

function sensitiveValues(record: Credential) {
  return [record.value, ...["password", "privateKey", "passphrase"].map(field => record.access?.[field])];
}

export class Vault {
  private constructor(private db: DatabaseSync, private key: Buffer) {}
  static open(paths = vaultPaths()): Vault {
    const sqlite = process.getBuiltinModule?.("node:sqlite") as typeof import("node:sqlite") | undefined;
    if (!sqlite) throw Error("The vault requires Node.js with node:sqlite.");
    privateDirectory(dirname(paths.key));
    privateDirectory(dirname(paths.database));
    const key = loadKey(paths.key, existsSync(paths.database));
    const fd = openSync(paths.database, constants.O_RDWR | constants.O_CREAT | constants.O_NOFOLLOW, 0o600);
    try { checkPrivate(fstatSync(fd), false); } finally { closeSync(fd); }
    const db = new sqlite.DatabaseSync(paths.database);
    try {
      db.exec(`PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;
        CREATE TABLE IF NOT EXISTS credentials (id TEXT PRIMARY KEY, box BLOB NOT NULL);
        CREATE TABLE IF NOT EXISTS journal (at TEXT NOT NULL, action TEXT NOT NULL, id TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS identity (singleton INTEGER PRIMARY KEY CHECK(singleton=1), verifier TEXT NOT NULL);`);
      const verifier = createHmac("sha256", key).update("tools-vault/key-check/v1").digest("hex");
      db.prepare("INSERT OR IGNORE INTO identity VALUES (1, ?)").run(verifier);
      if (db.prepare("SELECT verifier FROM identity").get()?.verifier !== verifier) throw Error("The key does not match this vault.");
      // Additive migration: preserve existing encrypted records and audit history.
      if (!db.prepare("PRAGMA table_info(journal)").all().some(column => column.name === "purpose"))
        db.exec("ALTER TABLE journal ADD COLUMN purpose TEXT");
      return new Vault(db, key);
    } catch (error) { db.close(); key.fill(0); throw error; }
  }
  close() { this.db.close(); this.key.fill(0); }
  private id(name: string) { return createHmac("sha256", this.key).update("name/v1/").update(name).digest("hex"); }
  private decode(id: string, raw: Uint8Array) {
    const box = Buffer.from(raw);
    const cipher = createDecipheriv("aes-256-gcm", this.key, box.subarray(0,12));
    cipher.setAAD(Buffer.from("tools-vault/v1/" + id));
    cipher.setAuthTag(box.subarray(12,28));
    return checkedRecord(JSON.parse(Buffer.concat([cipher.update(box.subarray(28)), cipher.final()]).toString("utf8")));
  }
  private lookup(name: string) {
    const id = this.id(name);
    const row = this.db.prepare("SELECT box FROM credentials WHERE id=?").get(id);
    return row && this.decode(id, row.box as Uint8Array);
  }
  private put(record: Credential) {
    const id = this.id(record.name), iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    cipher.setAAD(Buffer.from("tools-vault/v1/" + id));
    const body = Buffer.concat([cipher.update(JSON.stringify(record), "utf8"), cipher.final()]);
    this.db.prepare("INSERT OR REPLACE INTO credentials VALUES (?,?)").run(id, Buffer.concat([iv, cipher.getAuthTag(), body]));
  }
  private audit(action: string, name: string, purpose: string | null = null) {
    this.db.prepare("INSERT INTO journal (at,action,id,purpose) VALUES (?,?,?,?)").run(new Date().toISOString(), action, this.id(name), purpose);
  }
  private transaction<T>(fn: () => T) {
    this.db.exec("BEGIN IMMEDIATE");
    try { const result = fn(); this.db.exec("COMMIT"); return result; }
    catch (e) { this.db.exec("ROLLBACK"); throw e; }
  }
  history(name: string) {
    return this.db.prepare("SELECT at, action, purpose FROM journal WHERE id=? ORDER BY rowid DESC LIMIT 50")
      .all(this.id(name)).map(entry => ({ at: String(entry.at), action: String(entry.action), purpose: entry.purpose == null ? null : String(entry.purpose) }));
  }
  labels() {
    return this.db.prepare("SELECT id, box FROM credentials").all().map(row => {
      const { name, kind } = this.decode(String(row.id), row.box as Uint8Array);
      return { name, kind };
    }).sort((a,b) => a.name.localeCompare(b.name));
  }
  /** Opaque ciphertext identity; does not decode any credential fields. */
  ciphertextRevision(name: string) {
    const row = this.db.prepare("SELECT box FROM credentials WHERE id=?").get(this.id(name));
    return row ? createHash("sha256").update(row.box as Uint8Array).digest("hex") : null;
  }
  revision(name: string) { return this.lookup(name)?.updatedAt ?? null; }
  remove(name: string, revision: string | null) {
    this.transaction(() => {
      if (this.revision(name) !== revision) throw Error("Credential changed. Reopen it before saving.");
      this.db.prepare("DELETE FROM credentials WHERE id=?").run(this.id(name));
      this.audit("remove", name);
    });
  }
  issue(name: string, purpose?: string, expectedCiphertextRevision?: string, requestedField?: string) {
    return this.transaction(() => {
      if (expectedCiphertextRevision !== undefined && this.ciphertextRevision(name) !== expectedCiphertextRevision)
        throw Error("Credential changed before issuance.");
      const record = this.lookup(name);
      if (!record) throw Error("Credential unavailable.");
      if (requestedField !== undefined) {
        const value = requestedField === "value" ? record.value : record.access?.[requestedField];
        if (!accessFields[record.kind].includes(requestedField) || (typeof value !== "string" && typeof value !== "number")
          || (typeof value === "string" && Buffer.byteLength(value, "utf8") > 65536))
          throw Error("Credential field unavailable.");
      }
      let safePurpose = purpose ? redactSecrets(purpose.trim()).slice(0, 240) : null;
      // Also remove this record's known secrets, regardless of their token shape.
      for (const value of sensitiveValues(record))
        if (safePurpose && typeof value === "string" && value) safePurpose = safePurpose.split(value).join("[redacted]");
      this.audit("issue", name, safePurpose);
      return record;
    });
  }
  save(raw: unknown, revision: string | null) {
    const item = checkedRecord(raw);
    this.transaction(() => {
      const current = this.lookup(item.name);
      if ((current?.updatedAt ?? null) !== revision) throw Error("Credential changed. Reopen it before saving.");
      this.writeEdit(item, current, "save");
    });
  }
  private writeEdit(item: Credential, current: Credential | undefined, action: "save" | "import") {
    const timestamp = new Date(Math.max(Date.now(), (Date.parse(current?.updatedAt ?? "") || 0) + 1)).toISOString();
    this.put({ ...item, createdAt: current?.createdAt ?? timestamp, updatedAt: timestamp });
    this.audit(action, item.name);
  }
  previewTransferImport(names: string[]) {
    return this.transaction(() => names.map(name => this.ciphertextRevision(name)));
  }
  applyTransferImport(records: Credential[], overwrite: boolean, verify: (current: Array<string | null>) => void) {
    return this.transaction(() => {
      const revisions = records.map(record => this.ciphertextRevision(record.name));
      verify(revisions);
      let added = 0, skipped = 0, overwritten = 0;
      for (const [index, record] of records.entries()) {
        const exists = revisions[index] !== null;
        if (exists && !overwrite) { skipped++; continue; }
        this.writeEdit(record, exists ? this.lookup(record.name) : undefined, "import");
        if (exists) overwritten++; else added++;
      }
      return { added, skipped, overwritten };
    });
  }
  private transferExportRows() {
    return this.db.prepare("SELECT id, box FROM credentials ORDER BY id").all()
      .map(row => ({ id: String(row.id), box: row.box as Uint8Array }));
  }
  private transferExportRevision(rows: ReturnType<Vault["transferExportRows"]>) {
    const hash = createHash("sha256");
    for (const { id, box } of rows) hash.update(id).update(createHash("sha256").update(box).digest());
    return hash.digest("hex");
  }
  previewTransferExport() {
    const rows = this.transferExportRows();
    return { revision: this.transferExportRevision(rows), count: rows.length };
  }
  issueTransferExport(purpose: string, verify: (current: string) => void, serialize: (records: Credential[]) => string) {
    return this.transaction(() => {
      const rows = this.transferExportRows();
      verify(this.transferExportRevision(rows));
      const records = rows.map(({ id, box }) => this.decode(id, box)).sort((a, b) => a.name.localeCompare(b.name));
      const content = serialize(records);
      const cleanPurpose = purpose.trim();
      const containsSecret = records.some(record => sensitiveValues(record).some(value =>
        typeof value === "string" && value && cleanPurpose.includes(value)));
      const safePurpose = containsSecret ? "[redacted]" : redactSecrets(cleanPurpose).slice(0, 240);
      for (const record of records) this.audit("issue", record.name, safePurpose);
      return content;
    });
  }
  verify(records: Credential[]) {
    for (const record of records) {
      if (!isDeepStrictEqual(this.lookup(record.name), record)) throw Error("Credential verification failed.");
    }
    return records.length;
  }
  import(records: Credential[]) {
    return this.transaction(() => {
      let inserted = 0;
      const names = new Set<string>();
      for (const raw of records) {
        const item = checkedRecord(raw);
        if (names.has(item.name)) throw Error("Duplicate source entry.");
        names.add(item.name);
        const current = this.lookup(item.name);
        if (current && !isDeepStrictEqual(current, item)) throw Error("A destination credential differs. No items were overwritten.");
        if (!current) { this.put(item); this.audit("import", item.name); inserted++; }
      }
      return { inserted, unchanged: records.length - inserted, verified: this.verify(records) };
    });
  }
}
