import { tabActivation } from "./tab-activation";
import React, { useEffect, useRef, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { HostIcon, TYPE, SPACE, RADIUS } from "./kit";
export type Destination<Id extends string> = { id: Id; label: string; icon: string };
type DestinationGroup<Id extends string> = { title: string; items: readonly Destination<Id>[] };
type NavigationProps<Id extends string> = {
  theme: PluginTheme;
  rail: boolean;
  active: Id;
  onSelect(id: Id): void;
  title: string;
  groups: readonly DestinationGroup<Id>[];
  renderRail?(items: readonly Destination<Id>[]): React.ReactNode;
};

export function DestinationNavigation<Id extends string>({
  theme, rail, active, onSelect, title, groups, renderRail,
}: NavigationProps<Id>) {
  const label = groups.flatMap(group => group.items).find(item => item.id === active)?.label ?? active;
  const [open, setOpen] = useState(false);
  const trigger = useRef<View>(null), first = useRef<View>(null), wasOpen = useRef(false);
  useEffect(() => {
    if (open || wasOpen.current) {
      const timer = setTimeout(() => ((open ? first : trigger).current as (View & { focus?(): void }) | null)?.focus?.(), 0);
      wasOpen.current = open;
      return () => clearTimeout(timer);
    }
  }, [open]);
  useEffect(() => { setOpen(false); }, [rail]);
  if (rail) return <View style={{ gap: SPACE.section }}>
    {groups.map(group => <View key={group.title} style={{ gap: SPACE.xs }}>
      <Text style={{ color: theme.colors.foregroundMuted, ...TYPE.small, fontWeight: "600", paddingHorizontal: SPACE.row }}>{group.title}</Text>
      {renderRail ? renderRail(group.items) : <View accessibilityRole="tablist" accessibilityLabel={`${title} navigation`}>
        {group.items.map(item => <Pressable key={item.id} accessibilityRole="tab" accessibilityLabel={item.label} accessibilityState={{ selected: item.id === active }} aria-selected={item.id === active} {...tabActivation(() => onSelect(item.id))}
          style={({ pressed }) => ({
            minHeight: 44, paddingHorizontal: SPACE.row, flexDirection: "row", alignItems: "center",
            gap: 10, borderRadius: 8,
            backgroundColor: item.id === active || pressed ? theme.colors.surface2 : "transparent",
          })}>
          {HostIcon && <HostIcon name={item.icon} size={16} color={item.id === active ? theme.colors.accent : theme.colors.foregroundMuted} />}
          <Text style={{...TYPE.secondary, color:item.id === active ? theme.colors.accent : theme.colors.foreground, fontWeight:item.id === active ? "600" : "400"}}>{item.label}</Text>
        </Pressable>)}
      </View>}
    </View>)}
  </View>;
  return <View style={{ paddingHorizontal: SPACE.md, paddingVertical: SPACE.xs, borderBottomWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface1 }}>
    <Pressable ref={trigger} accessibilityRole="button" accessibilityLabel={`${title} destination: ${label}`} {...({ "aria-haspopup": "dialog", "aria-expanded": open } as object)} onPress={() => setOpen(true)}
      style={({ pressed }) => ({ minHeight: 44, flexDirection: "row", alignItems: "center", gap: SPACE.sm, opacity: pressed ? 0.75 : 1 })}>
      <Text style={{ ...TYPE.secondary, color: theme.colors.foregroundMuted }}>{title}</Text>
      <Text accessibilityElementsHidden style={{ color: theme.colors.foregroundMuted }}>/</Text>
      <Text style={{ ...TYPE.control, flex: 1, color: theme.colors.foreground }}>{label}</Text>
      {HostIcon ? <HostIcon name="ChevronsUpDown" size={16} color={theme.colors.foregroundMuted} /> : <Text style={{ color: theme.colors.foreground }}>⌄</Text>}
    </Pressable>
    <Modal visible={open} transparent animationType="none" onRequestClose={() => setOpen(false)}>
      <Pressable accessibilityLabel="Dismiss destination picker" onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", padding: 16, justifyContent: "center", alignItems: "center" }}>
        <Pressable onPress={event => event.stopPropagation()} style={{ width: "100%", maxWidth: 440, maxHeight: "85%", backgroundColor: theme.colors.surface1, borderRadius: RADIUS.card, padding: SPACE.md }}>
          <Text accessibilityRole="header" style={{ color: theme.colors.foreground, ...TYPE.tabTitle, paddingBottom: SPACE.md }}>Choose a {title} destination</Text>
          <ScrollView>{groups.map(group => <View key={group.title} style={{ marginBottom: 16 }}>
            {groups.length > 1 && <Text style={{ color: theme.colors.foregroundMuted, ...TYPE.small, padding: SPACE.sm }}>{group.title}</Text>}
            {group.items.map(({ id, label, icon }) => (
              <Pressable key={id}
                ref={id === groups[0].items[0]?.id ? first : undefined}
                accessibilityRole="button" accessibilityLabel={label}
                {...({ "aria-current": id === active ? "page" : undefined } as object)}
                onPress={() => { setOpen(false); onSelect(id); }}
                style={{
                  minHeight: 44, paddingHorizontal: SPACE.row, flexDirection: "row",
                  alignItems: "center", gap: 10, borderRadius: 8,
                  backgroundColor: id === active ? theme.colors.surface2 : "transparent",
                }}>
                {HostIcon && <View style={{ width: 20, alignItems: "center" }}>
                  <HostIcon name={icon} size={16} color={theme.colors.foregroundMuted} />
                </View>}
                <Text style={{
                  ...TYPE.secondary, color: id === active ? theme.colors.accent : theme.colors.foreground,
                  fontWeight: id === active ? "600" : "400",
                }}>{label}{id === active ? " ✓" : ""}</Text>
              </Pressable>
            ))}
          </View>)}</ScrollView>
          <Pressable accessibilityRole="button" onPress={() => setOpen(false)} style={{ minHeight: 44, padding: 12 }}><Text style={{ color: theme.colors.accent }}>Cancel</Text></Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  </View>;
}
