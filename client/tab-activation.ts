import { Platform } from "react-native";

type KeyEvent = { key: string; repeat?: boolean; currentTarget?: {
  closest?(selector: string): { querySelectorAll(selector: string): ArrayLike<{ focus(): void }> } | null;
}; preventDefault(): void };

/** React Native Web handles Enter for a tab, but leaves Space to scroll the page. */
export function tabActivation(select: () => void, navigate?: (event: KeyEvent) => void) {
  if (Platform.OS !== "web") return { onPress: select };
  return {
    onPress: select,
    onKeyDown(event: KeyEvent) {
      if (event.key !== " " && event.key !== "Spacebar") {
        navigate?.(event);
        return;
      }
      event.preventDefault();
      if (!event.repeat) select();
    },
  };
}
