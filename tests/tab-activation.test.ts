import { expect, it, vi } from "vitest";
import { tabActivation } from "../client/tab-activation";

const platform = vi.hoisted(() => ({ OS: "web" }));
vi.mock("react-native", () => ({ Platform: platform }));

it("selects on Space once and leaves Enter to the host press handler", () => {
  const select = vi.fn();
  const { onKeyDown, onPress } = tabActivation(select);
  const preventDefault = vi.fn();
  onKeyDown?.({ key: " ", preventDefault });
  onKeyDown?.({ key: " ", repeat: true, preventDefault });
  onKeyDown?.({ key: "Enter", preventDefault });
  expect(preventDefault).toHaveBeenCalledTimes(2);
  expect(select).toHaveBeenCalledOnce();
  onPress();
  expect(select).toHaveBeenCalledTimes(2);
});

it("uses only the native press handler on iOS", () => {
  platform.OS = "ios";
  try {
    const select = vi.fn();
    expect(tabActivation(select)).toEqual({ onPress: select });
  } finally {
    platform.OS = "web";
  }
});
