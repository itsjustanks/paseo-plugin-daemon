import { expect, it } from "vitest";
import { diskCoverage, diskRecords } from "../shared/disk-records";
import type { BrowserEntry } from "../shared/disk-browser";
const row = (name: string, allocated: number, extra: Partial<BrowserEntry> = {}): BrowserEntry => ({ name, allocated, path: "/fixture/" + name, kind: "file", measured: true, partial: false, note: null, ...extra });
it("sorts raw allocated bytes, leaves unavailable allocations last in both directions and keeps input intact", () => {
  const rows = [row("large", 102400), row("small", 4096), row("denied", 0, {kind:"unavailable", partial:true})];
  expect(diskRecords(rows, "", {id:"allocated",direction:"asc"}).map(r=>r.name)).toEqual(["small","large","denied"]);
  expect(diskRecords(rows, "", {id:"allocated",direction:"desc"}).map(r=>r.name)).toEqual(["large","small","denied"]);
  expect(rows.map(r=>r.name)).toEqual(["large","small","denied"]);
});
it("searches only the provided page using names, paths, type, coverage and notes", () => {
  const entry = row("folder", 4096, { kind:"directory", measured:false, note:"Depth limit reached" });
  for (const term of [" FOLDER ","/fixture/", "directory", "metadata only", "depth limit"]) expect(diskRecords([entry],term,{id:"name",direction:"asc"})).toEqual([entry]);
  expect(diskRecords([entry],"another page",{id:"name",direction:"asc"})).toEqual([]);
  expect(diskCoverage(entry, true, true)).toBe("In progress · lower bound");
  expect(diskCoverage({...entry, partial:true}, true, true)).toBe("Lower bound");
});
