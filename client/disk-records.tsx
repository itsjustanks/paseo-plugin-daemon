import React, { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import type { BrowserEntry } from "../shared/disk-browser";
import { diskCoverage, diskRecords, type DiskSort } from "../shared/disk-records";
import { SPACE } from "./design";
import { formatSize } from "../shared/disk";
import { nextResourceSort } from "../shared/resource-table";
import { Button, useTokens } from "./ui";

const columns = [
  { id: "name", title: "Name", flex: 3 },
  { id: "kind", title: "Type", flex: 1 },
  { id: "allocated", title: "Allocated", flex: 1.5 },
  { id: "coverage", title: "Coverage", flex: 2 },
] as const;

export function DiskRecords({ entries, partialScope, measurement = false, onOpen }: { entries: readonly BrowserEntry[]; partialScope: boolean; measurement?: boolean; onOpen(path: string): void }) {
  const t = useTokens();
  const [width, setWidth] = useState(0), [search, setSearch] = useState("");
  const [sort, setSort] = useState<DiskSort>({ id: "allocated", direction: "desc" });
  const compact = t.compact || width > 0 && width < 720;
  const rows = diskRecords(entries, search, sort, partialScope, measurement);
  return <View accessibilityLabel="Disk records" testID="disk-records" onLayout={event => setWidth(event.nativeEvent.layout.width)} style={{ minWidth: 0, gap: 8, backgroundColor: t.color.surface0 }}>
    <TextInput accessibilityLabel="Search disk records on this page" placeholder="Search names, types, paths or notes" value={search} onChangeText={setSearch} maxLength={120} autoCapitalize="none" autoCorrect={false} placeholderTextColor={t.color.muted} style={[t.text.body, { minHeight: 44, padding: 8, borderWidth: 1, borderColor: t.color.border, borderRadius: 8 }]} />
    {!!search && <Button label="Clear record search" onPress={() => setSearch("")} />}
    <Text accessibilityLiveRegion="polite" style={t.text.caption}>{rows.length} of {entries.length} records · Search and sorting apply only to this page or measured snapshot.</Text>
    <View accessibilityLabel="Disk record sort columns" style={{ flexDirection: "row", flexWrap: compact ? "wrap" : "nowrap", gap: 8, backgroundColor: t.color.surface2, padding: 8 }}>
      {columns.map(column => <Pressable key={column.id} accessibilityRole="button" accessibilityLabel={`Sort by ${column.title}${sort.id === column.id ? `, ${sort.direction === "asc" ? "ascending" : "descending"}` : ""}`} accessibilityHint="Press to change sort direction" onPress={() => setSort(previous => nextResourceSort(previous, column.id))} style={{ minHeight: 44, justifyContent: "center", ...(compact ? { paddingHorizontal: 8 } : { flex: column.flex, minWidth: 0 }) }}>
        <Text style={[t.text.label, { color: sort.id === column.id ? t.color.accent : t.color.muted }]}>{column.title}{sort.id === column.id ? sort.direction === "asc" ? " ↑" : " ↓" : ""}</Text>
      </Pressable>)}
    </View>
    {!rows.length && <Text style={t.text.body}>{entries.length ? "No matching records on this page. Clear search or use another page." : "No records in this page or snapshot."}</Text>}
    {rows.map(row => {
      const values = { name: row.name, kind: row.kind, allocated: row.kind === "unavailable" ? "Unavailable" : formatSize(row.allocated), coverage: diskCoverage(row, partialScope, measurement) };
      return <View key={row.path} testID="disk-record-row" style={{ padding: SPACE.row, borderBottomWidth: 1, borderColor: t.color.border, gap: 8 }}>
        <View style={{ flexDirection: "row", flexWrap: compact ? "wrap" : "nowrap", gap: 8 }}>
          {columns.map(column => <View key={column.id} style={compact ? { flexBasis: column.id === "name" ? "100%" : "40%", flexGrow: 1, minWidth: 0 } : { flex: column.flex, minWidth: 0 }}>
            {compact && <Text style={t.text.label}>{column.title}</Text>}
            <Text selectable style={column.id === "name" ? t.text.bodyStrong : t.text.body}>{values[column.id]}</Text>
          </View>)}
        </View>
        {!!row.note && <Text selectable style={t.text.caption}>Note: {row.note}</Text>}
        <Text selectable style={t.text.mono}>{row.path}</Text>
        {row.kind === "directory" && <View style={{ alignSelf: "flex-start", maxWidth: "100%" }}><Button label={`Open ${row.name}`} onPress={() => onOpen(row.path)} /></View>}
      </View>;
    })}
  </View>;
}
