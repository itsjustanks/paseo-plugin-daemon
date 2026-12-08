import { useEffect, useRef, useState } from "react";
import { Modal, Platform, Pressable, Text, View, useWindowDimensions, ScrollView as NativeScrollView } from "react-native";
import { Icon } from "@getpaseo/plugin/client/react-native";
import * as HostUI from "@getpaseo/plugin/client/ui";
import type { PluginTheme } from "@getpaseo/plugin";

// The host added this wrapper after the oldest supported SDK.
const ScrollView = "ScrollView" in HostUI
  ? (HostUI as { ScrollView: typeof NativeScrollView }).ScrollView
  : NativeScrollView;

export type MenuAnchor = { x: number; y: number; width?: number; height?: number };
export type MenuAction = { label: string; icon: string; danger?: boolean; divider?: boolean; disabled?: boolean; run(): void };
export type FocusTarget = { focus?(): void; measureInWindow?(callback: (x: number, y: number, width: number, height: number) => void): void };

/** All positions are window coordinates, so a virtualized sidebar cannot clip the menu. */
export function menuPlacement(anchor: MenuAnchor, viewport: {width: number; height: number}, measuredHeight: number) {
  const margin = 12, width = Math.min(264, Math.max(0, viewport.width - margin * 2));
  const height = Math.min(measuredHeight, Math.max(0, viewport.height - margin * 2));
  const x = anchor.width === undefined ? anchor.x : anchor.x + anchor.width - width;
  const y = anchor.y + (anchor.height ?? 0);
  return {left: Math.max(margin, Math.min(x, viewport.width - width - margin)),
    top: Math.max(margin, Math.min(y, viewport.height - height - margin)), width, maxHeight: Math.max(0, viewport.height - margin * 2)};
}
export function menuKeyIndex(key: string, current: number, enabled: number[]) {
  if (!enabled.length) return current;
  if (key === "Home") return enabled[0];
  if (key === "End") return enabled[enabled.length - 1];
  const direction = key === "ArrowDown" ? 1 : key === "ArrowUp" ? -1 : 0;
  if (!direction) return current;
  return enabled[(enabled.indexOf(current) + direction + enabled.length) % enabled.length];
}

// SDK 0.20.2 exports no standalone dropdown/context menu primitive. This
// anchored fallback uses public host scrolling; header-menu descriptors cannot
// attach to arbitrary sidebar rows. Keep focus and dismissal in this boundary.
export function ChatContextMenu({title, anchor, actions, colors, error, close, dismissLabel = "Dismiss chat actions"}: {
  title: string; dismissLabel?: string; anchor: MenuAnchor; actions: MenuAction[]; colors: PluginTheme["colors"]; error?: string; close(): void;
}) {
  const viewport = useWindowDimensions();
  const [height, measure] = useState(actions.length * 44 + 58);
  const enabled = actions.flatMap((a,i) => a.disabled ? [] : [i]);
  const [focused, focus] = useState(enabled[0] ?? 0);
  const buttons = useRef<(FocusTarget | null)[]>([]);
  const placement = menuPlacement(anchor, viewport, height);
  const focusItem = (i: number) => { focus(i); buttons.current[i]?.focus?.(); };
  const enabledKey = enabled.join(",");
  useEffect(() => { buttons.current[focused]?.focus?.(); }, [focused, enabledKey]);
  const keyboard = (e: {key: string; repeat?: boolean; preventDefault(): void; stopPropagation(): void}) => {
    // RN Web's Pressable handles Enter but ignores Space for role=menuitem.
    if (e.key === " " || e.key === "Spacebar") {
      e.preventDefault(); e.stopPropagation();
      const action = actions[focused];
      if (!e.repeat && action && !action.disabled) action.run();
      return;
    }
    if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (["ArrowUp","ArrowDown","Home","End"].includes(e.key)) {
      e.preventDefault(); e.stopPropagation(); focusItem(menuKeyIndex(e.key,focused,enabled));
    }
  };
  return <Modal transparent visible animationType="none" onRequestClose={close} onShow={() => buttons.current[focused]?.focus?.()}>
    <View style={{flex: 1}}>
      <Pressable accessibilityRole="button" accessibilityLabel={dismissLabel} onPress={close} style={{position:"absolute",top:0,bottom:0,left:0,right:0}} />
      <View accessibilityRole="menu" accessibilityLabel={"Actions for " + title} accessibilityViewIsModal onAccessibilityEscape={close}
        {...(Platform.OS === "web" ? {onKeyDown: keyboard} : {})}
        style={{position:"absolute", ...placement, backgroundColor:colors.surface1, borderWidth:1, borderColor:colors.border,
          borderRadius:12, padding:4, shadowColor:"#000", shadowOpacity:0.22, shadowRadius:16, shadowOffset:{width:0,height:6}, elevation:12}}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:0}}>
          <View onLayout={e => measure(e.nativeEvent.layout.height + 10)}>
            <Text numberOfLines={1} ellipsizeMode="tail" style={{color:colors.foregroundMuted,fontSize:12,lineHeight:16,paddingHorizontal:10,paddingVertical:8}}>{title}</Text>
            {actions.map((action,i) => <View key={action.label}>
              {action.divider && <View style={{height:1,backgroundColor:colors.border,marginVertical:4}} />}
              <Pressable ref={node => { buttons.current[i] = node; }} accessibilityRole="menuitem" accessibilityLabel={action.label}
                disabled={action.disabled} accessibilityState={{disabled:!!action.disabled}} tabIndex={focused === i ? 0 : -1}
                onFocus={() => focus(i)} onHoverIn={() => focusItem(i)} onPress={action.run}
                style={({pressed}) => ({minHeight:44, paddingHorizontal:10,borderRadius:8,flexDirection:"row",alignItems:"center",gap:10,
                  opacity: action.disabled ? 0.5 : 1, backgroundColor:pressed || focused === i ? colors.surface2 : "transparent"})}>
                <Icon name={action.icon} size={16} color={action.danger ? colors.statusDanger : colors.foregroundMuted} />
                <Text style={{flex:1,flexShrink:1,fontSize:14,color:action.danger ? colors.statusDanger : colors.foreground}}>{action.label}</Text>
              </Pressable>
            </View>)}
            {!!error && <Text accessibilityRole="alert" style={{color:colors.statusDanger,padding:10}}>{error}</Text>}
          </View>
        </ScrollView>
      </View>
    </View>
  </Modal>;
}
