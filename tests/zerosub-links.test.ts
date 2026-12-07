import { expect, it } from "vitest";
import { zeroSubPath } from "../shared/zerosub-links";

it("links to the provider's registered accounts surface and host preference screen", () => {
  expect(zeroSubPath("mac/mini", "accounts")).toBe("/h/mac%2Fmini/plugin/zerosub/surface/accounts");
  expect(zeroSubPath("mac/mini", "preferences", "custom id")).toBe("/settings/hosts/mac%2Fmini/plugins/custom%20id/preferences");
});
