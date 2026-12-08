import assert from "node:assert/strict";
import { test } from "node:test";

test("maps color picker coordinates to colors and restores the exact saved color", async () => {
  const { toHex, toHsv } = await import("../client/colors.ts");
  assert.equal(toHex({ hue: 0, saturation: 1, value: 1 }), "#FF0000");
  assert.equal(toHex({ hue: 120, saturation: 1, value: 1 }), "#00FF00");
  assert.equal(toHex({ hue: 240, saturation: 1, value: 1 }), "#0000FF");
  assert.equal(toHex({ hue: 180, saturation: 0, value: 1 }), "#FFFFFF");
  assert.equal(toHex({ hue: 90, saturation: 0.7, value: 0 }), "#000000");
  for (const color of ["#89D3AE", "#003514", "#727272", "#FF00FF"]) {
    assert.equal(toHex(toHsv(color)), color);
  }
});

test("outlines swatches only when their fill has less than 3:1 contrast against the surface", async () => {
  const { swatchOutline } = await import("../client/colors.ts");
  for (const fill of ["#83CBAC", "#F0D695", "#B2CF87", "#DAD4CB"]) {
    assert.equal(swatchOutline(fill, "#fff"), "#767676");
  }
  assert.equal(swatchOutline("#144A74", "#FFFFFF"), undefined);
  assert.equal(swatchOutline("#144A74", "#181B1A"), "#767676");
  assert.equal(swatchOutline("#83CBAC", "#181B1A"), undefined);
  assert.equal(swatchOutline("#949494", "#fff"), undefined);
  assert.equal(swatchOutline("#959595", "#fff"), "#767676");
});

test("chooses a higher contrast neutral when the default outline blends into the surface", async () => {
  const { swatchOutline } = await import("../client/colors.ts");
  assert.equal(swatchOutline("#888888", "#808080"), "#000000");
  assert.equal(swatchOutline("#606060", "#555555"), "#FFFFFF");
});

test("summary labels keep the muted tone while meeting normal text contrast on the surface", async () => {
  const { readableMuted } = await import("../client/colors.ts");
  assert.equal(readableMuted("#a1a5a4", "#fafafa", "#272a29"), "#a1a5a4");
  assert.equal(readableMuted("#71717a", "#1a1a1e", "#f4f4f5"), "#686871");
  assert.equal(readableMuted("#939393", "#ffffff", "#383838"), "#a9a9a9");
});
