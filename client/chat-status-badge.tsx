import { useEffect, useRef, type ComponentRef } from "react";
import { Platform, Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { workingArcStyle } from "./working-arc-style";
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
  animate(frames: { transform: string }[], options: { duration: number; easing: string; iterations: number }): { cancel(): void };
};

export function ChatStatusBadge({ status, colors }: { status: ChatStatus; colors: PluginTheme["colors"] }) {
  const marker = useRef<ComponentRef<typeof View>>(null);
  const { id, color } = badgeStyles[status];

  useEffect(() => {
    // Animate only with a known motion preference; older runtimes retain the arc.
    if (status !== "Working" || Platform.OS !== "web") return;
    const node = marker.current as (Partial<WebMarker> & object) | null;
    const runtime = globalThis as typeof globalThis & { matchMedia?: (query: string) => MotionPreference };
    if (typeof node?.animate !== "function" || typeof runtime.matchMedia !== "function") return;
    const preference = runtime.matchMedia("(prefers-reduced-motion: no-preference)");
    if (typeof preference.addEventListener !== "function" || typeof preference.removeEventListener !== "function") return;

    let spin: ReturnType<WebMarker["animate"]> | undefined;
    function sync() {
      spin?.cancel();
      spin = preference.matches ? node?.animate?.(
        [{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }],
        { duration: 900, easing: "linear", iterations: Infinity }
      ) : undefined;
    }
    preference.addEventListener("change", sync);
    sync();
    return () => {
      preference.removeEventListener("change", sync);
      spin?.cancel();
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
        : <View ref={marker} style={status === "Working" ? workingArcStyle(colors[color]) : { width: 6, height: 6, borderRadius: 3, backgroundColor: colors[color] }} />}
      <Text numberOfLines={1} style={{ fontSize: 10, lineHeight: 14, fontWeight: "600", color: colors.foreground }}>
        {status}
      </Text>
    </View>
  );
}
