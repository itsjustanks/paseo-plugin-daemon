import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useRpc } from "@getpaseo/plugin/client";
import { useQueryClient } from "@tanstack/react-query";
import type { PluginTheme } from "@getpaseo/plugin";
import type { DirectorySort } from "../../shared/project-directory";
import type { BrowserJob } from "../../shared/disk-browser";
import { projectMeasure } from "../../shared/project-browser";
import { ExplorerAction } from "./chrome";

export function DirectoryTools({
  theme,
  projectId,
  path,
  base,
  sort,
  descending,
  change,
  compact,
}: {
  theme: PluginTheme;
  projectId: string;
  path: string;
  base: string[];
  sort: DirectorySort;
  descending: boolean;
  compact: boolean;
  change(sort: DirectorySort, descending: boolean): void;
}) {
  const measure = useRpc(projectMeasure),
    cache = useQueryClient();
  const [job, setJob] = useState<BrowserJob | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const latest = useRef<BrowserJob | null>(null),
    alive = useRef(true);
  function update(next: BrowserJob) {
    latest.current = next;
    if (alive.current) setJob(next);
    if (next.phase !== "running") void cache.invalidateQueries({ queryKey: base });
  }
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (latest.current?.phase === "running")
        void measure({ projectId, path, action: "cancel", id: latest.current.id }).catch(() => {});
    };
  }, []);
  useEffect(() => {
    if (job?.phase !== "running") return;
    const timer = setTimeout(() => {
      void measure({ projectId, path, action: "status", id: job.id })
        .then(update)
        .catch(() => setError("Measurement unavailable."));
    }, 500);
    return () => clearTimeout(timer);
  }, [job]);
  async function start() {
    if (busy || job?.phase === "running") return;
    setBusy(true);
    setError("");
    try {
      const next = await measure({ projectId, path, action: "start" });
      if (!alive.current) {
        if (next.phase === "running") void measure({ projectId, path, action: "cancel", id: next.id });
        return;
      }
      update(next);
    } catch {
      setError("Couldn’t measure this project directory.");
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  return (
    <View style={{ paddingHorizontal: 8, borderBottomWidth: 1, borderColor: theme.colors.border }}>
      <Text style={{ fontSize: 11, color: theme.colors.foregroundMuted }}>
        Folders first · sort all listed entries
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        {(["name", "size", "modified"] as const).map((value) => (
          <ExplorerAction
            key={value}
            theme={theme}
            compact={compact}
            label={`Sort by ${value}`}
            primary={sort === value}
            onPress={() => change(value, descending)}
          />
        ))}
        <ExplorerAction
          theme={theme}
          compact={compact}
          label={descending ? "Descending" : "Ascending"}
          onPress={() => change(sort, !descending)}
        />
      </View>
      <Text style={{ fontSize: 11, color: theme.colors.foregroundMuted }}>
        File sizes: logical bytes. Folder sizes: allocated bytes from the last explicit measurement, unknown
        until measured. Size sorting uses these values; partial totals are lower bounds.
      </Text>
      <ExplorerAction
        theme={theme}
        compact={compact}
        label="Measure directory sizes"
        disabled={busy || job?.phase === "running"}
        onPress={() => void start()}
      />
      <Text numberOfLines={1} style={{ fontSize: 11, color: theme.colors.foregroundMuted }}>
        {path || "Project root"}
      </Text>
      {job && (
        <Text accessibilityLiveRegion="polite" style={{ fontSize: 11, color: theme.colors.foregroundMuted }}>
          {job.phase} · {job.visited} entries{job.note ? ` · ${job.note}` : ""}
        </Text>
      )}
      {job?.phase === "running" && (
        <ExplorerAction
          theme={theme}
          compact={compact}
          label="Cancel measurement"
          onPress={() => {
            void measure({ projectId, path, action: "cancel", id: job.id })
              .then(update)
              .catch(() => setError("Couldn’t cancel measurement."));
          }}
        />
      )}
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: theme.colors.foregroundMuted, fontSize: 11 }}>
          {error}
        </Text>
      )}
    </View>
  );
}
