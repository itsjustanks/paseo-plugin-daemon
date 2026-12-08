import { z } from "zod";
export const directorySort = z.enum(["name", "size", "modified"]);
export type DirectorySort = z.infer<typeof directorySort>;
export const directoryEntry = z.object({
  name: z.string(),
  kind: z.enum(["folder", "file", "link", "other"]),
  bytes: z.number().nonnegative().optional(),
  modified: z.number().optional(),
  measuredAt: z.string().optional(),
  allocated: z.number().nonnegative().optional(),
  sizePartial: z.boolean().optional(),
});
export type DirectoryEntry = z.infer<typeof directoryEntry>;
export function sortDirectory(entries: DirectoryEntry[], sort: DirectorySort, descending: boolean) {
  const name = (a: DirectoryEntry, b: DirectoryEntry) =>
    a.name.localeCompare(b.name, "en") || (a.name < b.name ? -1 : Number(a.name > b.name));
  return [...entries].sort((a, b) => {
    const folders = Number(b.kind === "folder") - Number(a.kind === "folder");
    if (folders) return folders;
    if (sort === "name") return (descending ? -1 : 1) * name(a, b);
    const value = (row: DirectoryEntry) =>
      sort === "modified" ? row.modified : row.kind === "folder" ? row.allocated : row.bytes;
    const av = value(a),
      bv = value(b);
    if (av === undefined || bv === undefined)
      return Number(av === undefined) - Number(bv === undefined) || name(a, b);
    return (descending ? -1 : 1) * (av - bv) || name(a, b);
  });
}
