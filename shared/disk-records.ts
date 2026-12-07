import type { BrowserEntry } from "./disk-browser";
import { compareResource, matchesResource, type ResourceSort } from "./resource-table";
export type DiskSort = ResourceSort<"name" | "kind" | "allocated" | "coverage">;
export function diskCoverage(row: BrowserEntry, partialScope = false, measurement = false) {
  if (row.kind === "unavailable") return "Unavailable";
  if (row.partial) return "Lower bound";
  if (!row.measured && measurement) return "In progress · lower bound";
  if (!row.measured) return row.kind === "directory" ? "Metadata only" : "In progress";
  return partialScope ? "Measured · partial scope" : "Measured";
}
/** Filters/sorts only the supplied page/snapshot; never causes another filesystem read. */
export function diskRecords(entries: readonly BrowserEntry[], search: string, sort: DiskSort, partialScope = false, measurement = false) {
  return entries.filter(row => matchesResource(search, [row.name, row.path, row.kind, row.note, diskCoverage(row, partialScope, measurement)]))
    .sort((a, b) => {
      const value = (row: BrowserEntry) => sort.id === "coverage" ? diskCoverage(row, partialScope, measurement) : sort.id === "allocated" ? row.kind === "unavailable" ? null : row.allocated : row[sort.id];
      return compareResource(value(a), value(b), sort.direction) || a.name.localeCompare(b.name) || a.path.localeCompare(b.path);
    });
}
