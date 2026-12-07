import { z } from "zod";

export const kinds = ["secret", "ssh", "ftp", "login"] as const;
export const credentialLabel = z.object({ name: z.string().min(1).max(256), kind: z.enum(kinds) });
const access = z.record(z.string(), z.union([z.string(), z.number()]));
export const recordSchema = credentialLabel.extend({
  value: z.string().nullable(),
  access: access.nullable(),
  service: z.string().nullish(), description: z.string().nullish(), tags: z.array(z.string()).nullish(),
  createdAt: z.string(), updatedAt: z.string(),
});
export type Credential = z.infer<typeof recordSchema>;
export type Kind = Credential["kind"];
export const accessFields: Record<Kind, string[]> = {
  secret: ["value"], ssh: ["host", "port", "username", "privateKey", "passphrase", "fingerprint"],
  ftp: ["protocol", "host", "port", "username", "password", "root", "fingerprint"],
  login: ["url", "host", "username", "password"],
};
export function checkedRecord(raw: unknown): Credential {
  const parsed = recordSchema.safeParse(raw);
  if (parsed.success) {
    const item = parsed.data, a = item.access;
    const required = (v: unknown) => typeof v === "string" && v.length > 0;
    const port = Number.isInteger(a?.port) && Number(a?.port) >= 1 && Number(a?.port) <= 65535;
    if (item.kind === "secret" ? required(item.value) && a === null :
      item.value === null && a && required(a.username) && (
        item.kind === "login" ? required(a.password) && (required(a.url) || required(a.host)) :
        required(a.host) && port && (item.kind === "ssh" ? required(a.privateKey) :
          required(a.password) && ["ftp", "ftps", "sftp"].includes(String(a.protocol)))
      )) return item;
  }
  throw Error("Check the credential name and account fields.");
}
