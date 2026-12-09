import { useEffect, useRef, type ComponentRef } from "react";
import { Platform, Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { NativeWorkingMarker } from "./native-working-marker";
import type { ChatStatus } from "./chat-sidebar-model";

const badgeStyles = {
  Idle: { id: "idle", color: "foregroundMuted" },
  Working: { id: "working", color: "accent" },
  Finished: { id: "finished", color: "statusSuccess" },
  "Needs input": { id: "needs-input", color: "statusWarning" },
  Error: { id: "error", color: "statusDanger" },
} as const satisfies Record<ChatStatus, { id: string; color: keyof PluginTheme["colors"] }>;

type MotionPreference = {
  matches: boolean;
  addEventListener(type: "change", listener: () => void): void;
  removeEventListener(type: "change", listener: () => void): void;
};
type WebMarker = {
  animate(frames: { opacity: number }[], options: { duration: number; easing: string; iterations: number }): { cancel(): void };
};

export function ChatStatusBadge({ status, colors }: { status: ChatStatus; colors: PluginTheme["colors"] }) {
  const marker = useRef<ComponentRef<typeof View>>(null);
  const { id, color } = badgeStyles[status];

  useEffect(() => {
    // Native and older web runtimes keep the same static marker.
    if (status !== "Working" || Platform.OS !== "web") return;
    const node = marker.current as (Partial<WebMarker> & object) | null;
    const runtime = globalThis as typeof globalThis & { matchMedia?: (query: string) => MotionPreference };
    if (typeof node?.animate !== "function" || typeof runtime.matchMedia !== "function") return;
    const preference = runtime.matchMedia("(prefers-reduced-motion: no-preference)");
    if (typeof preference.addEventListener !== "function" || typeof preference.removeEventListener !== "function") return;

    let pulse: ReturnType<WebMarker["animate"]> | undefined;
    function sync() {
      pulse?.cancel();
      pulse = preference.matches ? node?.animate?.(
        [{ opacity: 1 }, { opacity: 0.48 }, { opacity: 1 }],
        { duration: 2400, easing: "ease-in-out", iterations: Infinity }
      ) : undefined;
    }
    preference.addEventListener("change", sync);
    sync();
    return () => {
      preference.removeEventListener("change", sync);
      pulse?.cancel();
    };
  }, [status]);

  return (
    <View
      testID={`chat-status-badge-${id}`}
      accessible={false}
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      collapsable={false}
      pointerEvents="none"
      style={{
        flexDirection: "row", alignItems: "center", flexShrink: 0, gap: 4,
        paddingHorizontal: 5, paddingVertical: 1, borderRadius: 8,
        borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface0,
      }}
    >
      {status === "Working" && (Platform.OS === "ios" || Platform.OS === "android")
        ? <NativeWorkingMarker color={colors[color]} />
        : <View ref={marker} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors[color] }} />}
      <Text numberOfLines={1} style={{ fontSize: 10, lineHeight: 14, fontWeight: "600", color: colors.foreground }}>
        {status}
      </Text>
    </View>
  );
}
