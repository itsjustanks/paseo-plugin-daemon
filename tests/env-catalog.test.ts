import { expect, it } from "vitest";
import { readEnvCatalogue } from "../server/env-catalog";

it("projects only names and kinds, even when BB adds fields", async () => {
  expect(await readEnvCatalogue(async () => JSON.stringify([{ name: "EXAMPLE", kind: "secret", maskedValue: "unused", value: "private" }]))).toEqual({ available: true, entries: [{ name: "EXAMPLE", kind: "secret" }] });
});
it("handles empty, unavailable or incompatible vaults", async () => {
  expect((await readEnvCatalogue(async () => "[]")).available).toBe(true);
  expect(await readEnvCatalogue(async () => "{}")).toEqual({ available: false, entries: [] });
});
