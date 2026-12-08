import React, { createContext, useContext, useState } from "react";
import { Platform, Pressable, ScrollView, Text, View, type ViewStyle } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { Field, Meta, RADIUS, SPACE, TYPE } from "./kit";
import type { ResourceSort } from "../shared/resource-table";

const ResourceSemantics = createContext(false);

export interface ResourceColumn { id: string; label: string; weight?: number; width?: number; sortable?: boolean; compactInline?: boolean; numeric?: boolean }
/** Headers and cells must use the same sizing, including shrink behaviour. */
export function resourceColumnStyle(column: ResourceColumn): ViewStyle {
  return { flexBasis: column.width ?? 0, flexGrow: column.width ? 0 : column.weight ?? 1, flexShrink: column.width ? 0 : 1, minWidth: 0, maxWidth: "100%" };
}
/** Use the table's actual width: Hosts can also live inside a narrow side panel. */
export function ResourceTable({ compact, theme, header, children }: { compact: boolean; theme?: PluginTheme; header?(narrow: boolean): React.ReactNode; children(narrow: boolean): React.ReactNode }) {
  const [width, setWidth] = useState<number | null>(null);
  const narrow = compact || (width !== null && width < 760);
  const headingContent = header?.(narrow);
  const heading = headingContent ? <View style={{ backgroundColor: theme?.colors.surface2, paddingHorizontal: SPACE.row }}>{headingContent}</View> : null;
  const body = <View {...(header && Platform.OS === "web" ? { role: narrow ? "list" as const : "rowgroup" as const } : {})} style={{ paddingHorizontal: header ? SPACE.row : 0 }}>{children(narrow)}</View>;
  return <View {...(header && Platform.OS === "web" && !narrow ? { role: "table" as const } : {})} testID="resource-table" onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ minWidth: 0, width: "100%", ...(header && theme ? { borderWidth: 1, borderColor: theme.colors.border, borderRadius: RADIUS.control, overflow: "hidden", backgroundColor: theme.colors.surface1 } : {}) }}>
    <ResourceSemantics.Provider value={!!header}>
    {header && !narrow ? <ScrollView testID="resource-table-scroll" nestedScrollEnabled stickyHeaderIndices={[0]} style={{ maxHeight: 560, flexGrow: 0 }}>
      {heading}{body}
    </ScrollView> : <>{heading}{body}</>}
    </ResourceSemantics.Provider>
  </View>;
}
export function ResourceToolbar({ theme, label, search, onSearch, filters = [], filter = "all", onFilter, children }: {
  theme: PluginTheme; label: string; search: string; onSearch(text: string): void;
  filters?: readonly { id: string; label: string }[]; filter?: string; onFilter?(id: string): void; children?: React.ReactNode;
}) {
  return <View style={{ gap: SPACE.sm, minWidth: 0 }}>
    <Field fullWidth theme={theme} inputLabel={label} placeholder={label} value={search} onChangeText={onSearch} maxLength={120} clearLabel={`Clear ${label.toLowerCase()}`} />
    {filters.length ? <View {...(Platform.OS === "web" ? { role: "group" as const } : {})} accessibilityLabel={`${label} filters`} style={{ flexDirection: "row", flexWrap: "wrap", gap: SPACE.xs }}>
      {filters.map((item) => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Filter: ${item.label}`} accessibilityState={{ selected: item.id === filter }} aria-pressed={item.id === filter} disabled={!onFilter} onPress={() => onFilter?.(item.id)}
        style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: SPACE.row, borderRadius: RADIUS.control, borderWidth: 1, borderColor: item.id === filter ? theme.colors.accent : theme.colors.border, backgroundColor: item.id === filter ? theme.colors.surface2 : "transparent" }}>
        <Text style={{ ...TYPE.secondary, fontWeight: item.id === filter ? "600" : "400", color: item.id === filter ? theme.colors.accent : theme.colors.foreground }}>{item.label}</Text>
      </Pressable>)}
    </View> : null}
    {children}
  </View>;
}
export function ResourceHeader({ theme, columns, compact, sort, onSort }: { theme: PluginTheme; columns: readonly ResourceColumn[]; compact: boolean; sort?: ResourceSort<string>; onSort?(id: string): void }) {
  const visible = columns.filter(column => !compact || (column.sortable && onSort));
  if (!visible.length) return null;
  return <View {...(Platform.OS === "web" ? { role: compact ? "group" as const : "row" as const } : {})}
    accessibilityLabel={compact ? "Sort inventory" : undefined}
    style={{ flexDirection: "row", flexWrap: compact ? "wrap" : "nowrap", gap: SPACE.sm, alignItems: "center", paddingVertical: compact ? SPACE.xs : 0, borderBottomWidth: 1, borderColor: theme.colors.border }}>
    {compact ? <Text style={{ ...TYPE.small, color: theme.colors.foregroundMuted }}>Sort by</Text> : null}
    {visible.map((column) => {
      const active = sort && column.id === sort.id;
      const label = `${column.label}${active ? sort.direction === "desc" ? " ↓" : " ↑" : column.sortable && onSort ? " ↕" : ""}`;
      const style = compact ? { maxWidth: "100%" as const } : resourceColumnStyle(column);
      return <View key={column.id} {...(Platform.OS === "web" && !compact ? { role: "columnheader" as const, "aria-sort": active ? sort.direction === "desc" ? "descending" as const : "ascending" as const : "none" as const } : {})} style={style}>
        {column.sortable && onSort ? <Pressable accessibilityRole="button" accessibilityLabel={`Sort by ${column.label}${active ? `, ${sort.direction === "desc" ? "descending" : "ascending"}` : ""}`} accessibilityHint="Press to change sort direction" onPress={() => onSort(column.id)}
          style={{ minHeight: 44, justifyContent: "center", ...(compact ? { paddingHorizontal: SPACE.sm, borderWidth: 1, borderRadius: RADIUS.control, borderColor: active ? theme.colors.accent : theme.colors.border, backgroundColor: active ? theme.colors.surface1 : "transparent" } : {}) }}>
          <Text style={{ ...TYPE.secondary, fontWeight: active ? "600" : "400", textAlign: !compact && column.numeric ? "right" : "left", color: active ? theme.colors.accent : theme.colors.foregroundMuted }}>{label}</Text>
        </Pressable> : <Meta theme={theme}>{label}</Meta>}
      </View>;
    })}
  </View>;
}
export function ResourceCells({ theme, columns, compact, cells }: { theme: PluginTheme; columns: readonly ResourceColumn[]; compact: boolean; cells: Record<string, React.ReactNode> }) {
  const semantics = useContext(ResourceSemantics);
  return <View {...(semantics && Platform.OS === "web" ? { role: compact ? "listitem" as const : "row" as const } : {})} style={{ flexDirection: "row", flexWrap: compact ? "wrap" : "nowrap", gap: SPACE.sm, minWidth: 0 }}>
    {columns.map((column, index) => {
      const inline = compact && column.compactInline;
      const labelled = compact && index > 0;
      const beside = labelled && !inline;
      return <View key={column.id} {...(semantics && Platform.OS === "web" && !compact ? { role: "cell" as const } : {})}
        style={{ ...(compact ? { flexBasis: inline ? "28%" : "100%", flexGrow: inline ? 1 : 0, flexShrink: 0, minWidth: 0, maxWidth: "100%" } as ViewStyle : resourceColumnStyle(column)), flexDirection: beside ? "row" : "column", alignItems: !compact && column.numeric ? "flex-end" : "stretch", gap: SPACE.xs }}>
        {labelled ? <Text style={{ ...TYPE.small, color: theme.colors.foregroundMuted, ...(beside ? { width: 88, maxWidth: "30%", paddingTop: SPACE.hair } : {}) }}>{column.label}</Text> : null}
        <View style={{ minWidth: 0, ...(beside ? { flex: 1 } : {}) }}>{cells[column.id]}</View>
      </View>;
    })}
  </View>;
}
