import { createElement, useEffect, useMemo, useRef, type ReactNode } from "react";
import { PanResponder, Platform, Pressable, Text, View } from "react-native";
import { Icon } from "@getpaseo/plugin/client/react-native";
import type { PluginTheme } from "@getpaseo/plugin";

const dragType = "application/x-superpowers-pinned";
type Transfer = { types: readonly string[]; getData(type: string): string; setData(type: string, value: string): void; effectAllowed: string; dropEffect: string };
type DragEvent = { dataTransfer: Transfer; preventDefault(): void; stopPropagation(): void };

/** Accept only our own payload and currently pinned, host-qualified root refs. */
export function pinnedDrop(event: DragEvent, target: string, order: readonly string[], move: (source: string, target: string) => void) {
  if (!event.dataTransfer.types.includes(dragType)) return;
  const source = event.dataTransfer.getData(dragType);
  if (source === target || !order.includes(source) || !order.includes(target)) return;
  event.preventDefault(); event.stopPropagation(); move(source, target);
}

export type PinnedMeasurements = Map<string, { top: number; bottom: number; measure?(): void }>;
export function pinnedTarget(y: number, measurements: PinnedMeasurements) {
  for (const [key, bounds] of measurements) if (y >= bounds.top && y <= bounds.bottom) return key;
  return undefined;
}

/** Only the dedicated handle owns a pan responder; row taps/disclosures stay independent. */
export function PinnedReorder({ id, label = id, order, theme, disabled, move, measurements, children }: {
  id: string; label?: string; order: readonly string[]; theme: PluginTheme; disabled: boolean;
  move(source: string, target: string): void; measurements: PinnedMeasurements; children: ReactNode;
}) {
  const container = useRef<View>(null);
  const props = useRef({ id, order, disabled, move }); props.current = { id, order, disabled, move };
  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !props.current.disabled,
    onPanResponderGrant: () => { for (const bounds of measurements.values()) bounds.measure?.(); },
    onPanResponderRelease: (_event, gesture) => {
      const current = props.current, target = pinnedTarget(gesture.moveY, measurements);
      if (!current.disabled && Math.abs(gesture.dy) > 12 && target && current.order.includes(target)) current.move(current.id, target);
    },
    onPanResponderTerminationRequest: () => true,
  }), [measurements]);
  const index = order.indexOf(id);
  const measure = () => container.current?.measureInWindow((_x,y,_width,height) => measurements.set(id,{top:y,bottom:y+height,measure}));
  useEffect(() => { measure(); return () => { measurements.delete(id); }; }, [id, measurements]);
  const control = (direction: -1 | 1) => <Pressable accessibilityRole="button"
    accessibilityLabel={`Move pinned ${direction < 0 ? "up" : "down"}: ${label}`}
    accessibilityState={{disabled: disabled || !order[index+direction]}} disabled={disabled || !order[index+direction]}
    onPress={() => { const target=order[index+direction]; if(target) move(id,target); }}
    style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center",opacity:disabled || !order[index+direction] ? 0.35 : 1}}>
    <Icon name={direction < 0 ? "ChevronUp" : "ChevronDown"} size={16} color={theme.colors.foreground} />
  </Pressable>;
  const handle = <View {...(Platform.OS !== "web" ? responder.panHandlers : {})} accessibilityLabel={`Drag pinned: ${label}`} accessibilityHint="Drag to a pinned workspace, or use the adjacent move buttons."
    style={{minWidth:44,minHeight:44,alignItems:"center",justifyContent:"center"}}><Icon name="GripVertical" size={16} color={theme.colors.foregroundMuted} /></View>;
  const controls = <View style={{flexDirection:"row",alignItems:"center",paddingHorizontal:4}}>
    {Platform.OS === "web" ? createElement("div", {
      draggable: !disabled, "aria-label": `Drag pinned: ${label}`,
      onDragStart: (event: DragEvent) => { event.dataTransfer.setData(dragType,id); event.dataTransfer.effectAllowed="move"; event.stopPropagation(); },
    }, handle) : handle}
    <Text style={{flex:1,color:theme.colors.foregroundMuted,fontSize:12,lineHeight:16}}>{index+1} of {order.length}</Text>
    {control(-1)}{control(1)}
  </View>;
  const content = <View ref={container} onLayout={measure}>{children}{controls}</View>;
  return Platform.OS === "web" ? createElement("div", {
    onDragOver: (event: DragEvent) => { if (!disabled && event.dataTransfer.types.includes(dragType)) { event.preventDefault(); event.dataTransfer.dropEffect="move"; } },
    onDrop: (event: DragEvent) => { if (!disabled) pinnedDrop(event,id,order,move); },
  },content) : content;
}
