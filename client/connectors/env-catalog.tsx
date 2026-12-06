import { useRpc } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import React, { useState } from "react";
import { Text, View } from "react-native";
import { envCatalogue } from "../../shared/env-catalog";
import { Button, Field, useTokens } from "./ui";

export function EnvCatalogue({ hostId }: { hostId: string }) {
  const t = useTokens();
  const read = useRpc(envCatalogue);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(10);
  const list = useQuery({ queryKey: ["daemon-link", hostId, "env-catalog"], queryFn: () => read({}), staleTime: 60_000, retry: false });
  const rows = list.data?.entries.filter(row => (row.name + " " + row.kind).toLowerCase().includes(query.trim().toLowerCase())) ?? [];
  return <View style={{ gap: t.space.sm }}>
    {list.isPending ? <Text style={t.text.body}>Reading credential names…</Text> : list.data?.available ? <>
      <Field value={query} onChangeText={v => { setQuery(v); setLimit(10); }} placeholder="Find a credential by name or type" />
      {rows.slice(0, limit).map(row => <Text key={row.name} style={t.text.body}>{row.name} · {row.kind}</Text>)}
      {!rows.length && <Text style={t.text.body}>No matching credentials.</Text>}
      {rows.length > limit && <Button label="Show more" onPress={() => setLimit(limit + 10)} />}
    </> : <Text style={t.text.body}>BB Env Catalog is unavailable on this host.</Text>}
    <Button label="Refresh catalogue" onPress={() => { void list.refetch(); }} />
  </View>;
}
