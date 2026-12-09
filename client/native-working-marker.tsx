import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, View } from "react-native";

function createMotion() {
  if (Platform?.OS !== "ios" && Platform?.OS !== "android") return null;
  try {
    const animation = Animated;
    const preferences = AccessibilityInfo;
    if (!animation?.View || typeof animation.Value !== "function" ||
      typeof animation.timing !== "function" || typeof animation.loop !== "function" ||
      typeof Easing?.bezier !== "function" || typeof preferences?.isReduceMotionEnabled !== "function" ||
      typeof preferences.addEventListener !== "function") return null;

    const progress = new animation.Value(0);
    const opacity = progress.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.48, 1] });
    const easing = Easing.bezier(0.42, 0, 0.58, 1);
    function createLoop() {
      // A single timing animation lets Animated.loop run the whole pulse on
      // the native driver, including the midpoint and every repeat.
      return animation.loop(animation.timing(progress, {
        toValue: 1, duration: 2400, easing, useNativeDriver: true, isInteraction: false,
      }));
    }
    return { Dot: animation.View, preferences, progress, opacity, createLoop };
  } catch {
    return null;
  }
}

export function NativeWorkingMarker({ color }: { color: string }) {
  const [motion] = useState(createMotion);

  useEffect(() => {
    if (!motion) return;
    const { preferences, progress, createLoop } = motion;
    let loop: ReturnType<typeof createLoop> | undefined;
    let subscribed = false;
    let changed = false;
    let latest: unknown;

    function stop() {
      if (!loop) return;
      const previous = loop;
      loop = undefined;
      try { previous.stop(); } finally { progress.setValue(0); }
    }
    function sync(reduced: unknown) {
      if (!subscribed) return;
      if (reduced !== false) {
        stop();
      } else if (!loop) {
        try {
          loop = createLoop();
          loop.start();
        } catch {
          stop();
        }
      }
    }

    let subscription: ReturnType<typeof preferences.addEventListener>;
    try {
      subscription = preferences.addEventListener("reduceMotionChanged", reduced => {
        changed = true;
        latest = reduced;
        sync(reduced);
      });
    } catch {
      return;
    }
    if (typeof subscription?.remove !== "function") return;

    subscribed = true;
    if (changed) sync(latest);
    else {
      // Subscribe first so a newer accessibility event wins over the query.
      try {
        void preferences.isReduceMotionEnabled().then(reduced => {
          if (!changed) sync(reduced);
        }, () => {});
      } catch {
        // A later accessibility event can still supply a known preference.
      }
    }
    return () => {
      subscribed = false;
      try { subscription.remove(); } finally { stop(); }
    };
  }, [motion]);

  const style = { width: 6, height: 6, borderRadius: 3, backgroundColor: color };
  const decorative = { accessible: false, "aria-hidden": true, importantForAccessibility: "no-hide-descendants", pointerEvents: "none" } as const;
  if (!motion) return <View {...decorative} style={style} />;
  const { Dot, opacity } = motion;
  return <Dot {...decorative} style={{ ...style, opacity }} />;
}
