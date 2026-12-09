import { MAX_TRANSFER_BYTES, MAX_TRANSFER_RECORDS, type TransferFormat } from "../shared/vault-transfer";
import { checkedRecord, recordSchema, type Credential } from "../shared/vault-record";

const importRecord = recordSchema.omit({ createdAt: true, updatedAt: true }).partial({ value: true, access: true })
  .extend({ kind: recordSchema.shape.kind.default("secret") });
const envName = /^[a-zA-Z0-9_.-]+$/;
const assignment = /[ \t]*(?:export[ \t]+)?([a-zA-Z0-9_.-]+)[ \t]*=[ \t]*/y;

export class TransferInputError extends Error {}

function invalid(format: TransferFormat, position?: number): never {
  const where = position === undefined ? "" : format === "env" ? ` near line ${position}` : ` at entry ${position}`;
  throw new TransferInputError(`Check the ${format === "env" ? ".env" : "JSON"} input${where}.`);
}

function checkBytes(text: string) {
  if (Buffer.byteLength(text, "utf8") > MAX_TRANSFER_BYTES)
    throw new TransferInputError("The transfer exceeds the 2 MiB limit.");
}

function normalize(raw: unknown) {
  const item = importRecord.parse(raw);
  if (!item.name.trim()) throw Error("Missing credential name.");
  return checkedRecord({
    ...item, value: item.value ?? null, access: item.access ?? null, createdAt: "", updatedAt: "",
  });
}

function fromJson(text: string): Credential[] {
  let data: unknown;
  try { data = JSON.parse(text); } catch { invalid("json"); }
  if (!Array.isArray(data)) invalid("json");
  if (data.length > MAX_TRANSFER_RECORDS) throw new TransferInputError("Split the import into batches of up to 1,000 credentials.");
  return data.map((item, index) => {
    try { return normalize(item); } catch { return invalid("json", index + 1); }
  });
}

function envValue(name: string, value: string, comment: string | undefined) {
  const kind = comment?.match(/\[(ssh|ftp|login)\]$/)?.[1];
  if (kind && value.startsWith("{")) {
    // BB marks packed structured exports with the kind in a preceding comment.
    let packed;
    try { packed = JSON.parse(value); } catch { /* A plain .env secret can start with a brace. */ }
    if (packed?.v === 1 && packed.kind === kind)
      return normalize({ name, kind, access: packed.access, description: comment });
  }
  return normalize({ name, value, description: comment });
}

function unquote(value: string) {
  if (!value.startsWith('"')) return value.slice(1, -1);
  // BB uses JSON quoting. Dotenv also accepts actual newlines in double quotes.
  try { return JSON.parse(value) as string; }
  catch {
    return value.slice(1, -1).replace(/\\([nrt"\\])/g, (_, char: string) =>
      ({ n: "\n", r: "\r", t: "\t" })[char] ?? char);
  }
}

function quoteEnd(source: string, start: number) {
  const quote = source[start];
  for (let index = start + 1; index < source.length; index++) {
    if (source[index] === quote) return index + 1;
    if (quote === '"' && source[index] === "\\") index++;
  }
  return -1;
}

function fromEnv(text: string): Credential[] {
  const source = text.replace(/\r\n/g, "\n");
  const records: Credential[] = [];
  let comment: string | undefined;
  let position = 0;
  let line = 1;
  while (position < source.length) {
    let end = source.indexOf("\n", position);
    if (end === -1) end = source.length;
    const row = source.slice(position, end).trim();
    const startLine = line;
    if (row.startsWith("#")) comment = row.replace(/^#+\s*/, "").trim();
    else if (!row) comment = undefined;
    else {
      assignment.lastIndex = position;
      const match = assignment.exec(source);
      if (!match) invalid("env", line);
      const start = assignment.lastIndex;
      let value = source.slice(start, end);
      if (/^["'`]/.test(value)) {
        const literalEnd = quoteEnd(source, start);
        if (literalEnd === -1) invalid("env", line);
        const literal = source.slice(start, literalEnd);
        end = source.indexOf("\n", literalEnd);
        if (end === -1) end = source.length;
        if (!/^[ \t]*(?:#.*)?$/.test(source.slice(literalEnd, end))) invalid("env", line);
        value = unquote(literal);
        line += literal.split("\n").length - 1;
      } else {
        // A hash attached to an unquoted token is literal in BB exports.
        value = value.replace(/(?:^|[ \t]+)#.*$/, "").trim();
      }
      try { records.push(envValue(match[1]!, value, comment)); }
      catch { invalid("env", startLine); }
      if (records.length > MAX_TRANSFER_RECORDS) throw new TransferInputError("Split the import into batches of up to 1,000 credentials.");
      comment = undefined;
    }
    position = end + 1;
    line++;
  }
  return records;
}

export function parseVaultTransfer(text: string): Credential[] {
  checkBytes(text);
  const source = text.replace(/^\uFEFF/, "");
  const records = /^\s*[\[{]/.test(source) ? fromJson(source) : fromEnv(source);
  if (!records.length) throw new TransferInputError("Add at least one credential.");
  if (new Set(records.map(record => record.name)).size !== records.length)
    throw new TransferInputError("Duplicate credential names. Use each name once.");
  return records;
}

export function serializeVaultTransfer(records: Credential[], format: TransferFormat): string {
  if (records.length > MAX_TRANSFER_RECORDS)
    throw new TransferInputError("This vault exceeds the 1,000-credential transfer limit.");
  let content: string;
  if (format === "json") {
    content = JSON.stringify(records.map(({ name, kind, value, access, description, service, tags }) =>
      ({ name, kind, value, access, description, service, tags })), null, 2);
  } else {
    content = records.map(({ name, kind, value, access, description, service }) => {
      if (!envName.test(name)) throw new TransferInputError("Some credential names require JSON export.");
      const raw = kind === "secret" ? value! : JSON.stringify({ v: 1, kind, access });
      const metadata = description || kind !== "secret"
        ? `# ${[description || kind, service && `(${service})`, `[${kind}]`].filter(Boolean).join(" ").replace(/[\r\n]+/g, " ")}\n`
        : "";
      const escaped = /[\s"'#`\\]/.test(raw) ? JSON.stringify(raw) : raw;
      return `${metadata}${name}=${escaped}`;
    }).join("\n");
  }
  checkBytes(content);
  return content;
}
