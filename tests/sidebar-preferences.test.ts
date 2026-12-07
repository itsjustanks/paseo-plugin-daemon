import { expect, it } from "vitest";
import { parseTucked, DEFAULT_TUCKED } from "../client/sidebar-preferences";
it("recovers invalid preferences and drops unknown or duplicate destinations", () => {
  expect(parseTucked(null)).toEqual(DEFAULT_TUCKED);
  expect(parseTucked("garbage")).toEqual(DEFAULT_TUCKED);
  expect(parseTucked('{}')).toEqual(DEFAULT_TUCKED);
  expect(parseTucked('["help","help","removed",2]')).toEqual(["help"]);
  expect(parseTucked('[]')).toEqual([]);
});
