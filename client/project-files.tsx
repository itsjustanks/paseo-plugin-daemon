import { useEffect, useState } from "react";
import {
  FlatList,
  Image,
  TextInput,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRpc } from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import {
  projectDirectory,
  projectFile,
  projectSearch,
  type BrowserProject,
} from "../shared/project-browser";
import { Button, Meta, SPACE, TYPE } from "./kit";
import { ProjectRow, ProjectRetry } from "./project-row";

import { ProjectFolderForm } from "./project-folder-form";
import { FileActions } from "./project-file-actions";
import { useOptionalPaseo } from "./ask";
import { listConnectorWorkspaces } from "./workspace-tree";

type Folder = { path: string; offset: number };
export function ProjectFiles({
  theme,
  project,
  hostId,
  openPanel,
}: {
  theme: PluginTheme;
  project: BrowserProject;
  hostId: string;
  openPanel?(workspaceId: string, panelId: string, path?: string): void;
}) {
  const readDir = useRpc(projectDirectory),
    readFile = useRpc(projectFile);
  const search = useRpc(projectSearch),
    cache = useQueryClient(),
    api = useOptionalPaseo();
  const [input, setInput] = useState(""),
    [query, setQuery] = useState(""),
    [notice, setNotice] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQuery(input.trim()), 220);
    return () => clearTimeout(timer);
  }, [input]);
  const workspaces = useQuery({
    queryKey: ["daemon-link", hostId, "connector-workspaces"],
    queryFn: () => listConnectorWorkspaces(api!),
    enabled: !!api && !!openPanel,
  });
  const workspace = workspaces.data?.find(
    (row) => row.projectId === project.id && row.directory === project.root
  );
  function launch(panel: string, path?: string) {
    if (!workspace || !openPanel) return;
    try {
      openPanel(workspace.id, panel, path);
    } catch (e) {
      setNotice(
        e instanceof Error
          ? e.message
          : "This panel is unavailable on the current host."
      );
    }
  }
  const matches = useQuery({
    queryKey: [
      "superpowers-project-files",
      hostId,
      project.id,
      "search",
      query,
    ],
    queryFn: () => search({ projectId: project.id, query }),
    enabled: !!query,
  });
  const [stack, setStack] = useState<Folder[]>([{ path: "", offset: 0 }]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [wide, setWide] = useState(false);
  const [creating, setCreating] = useState(false);
  const folder = stack[stack.length - 1];
  const inside = (name: string) =>
    folder.path ? folder.path + "/" + name : name;
  const base = ["superpowers-project-files", hostId, project.id];
  const list = useQuery({
    queryKey: [...base, "list", folder.path, folder.offset],
    queryFn: () => readDir({ projectId: project.id, ...folder }),
  });
  const preview = useQuery({
    queryKey: [...base, "preview", folder.path, fileName],
    enabled: fileName !== null,
    queryFn: () => readFile({ projectId: project.id, path: inside(fileName!) }),
  });
  const page = (offset: number) =>
    setStack((previous) => [...previous.slice(0, -1), { ...folder, offset }]);
  const narrowPreview = !wide && fileName !== null;
  function openMatch(path: string) {
    const parts = path.split("/"),
      file = parts.pop()!;
    setStack([
      { path: "", offset: 0 },
      ...parts.map((_, i) => ({
        path: parts.slice(0, i + 1).join("/"),
        offset: 0,
      })),
    ]);
    setInput("");
    setQuery("");
    setFileName(file);
  }
  function back() {
    setCreating(false);
    if (narrowPreview) setFileName(null);
    else {
      setStack((previous) => previous.slice(0, -1));
      setFileName(null);
    }
  }

  return (
    <View
      onLayout={(e) => setWide(e.nativeEvent.layout.width >= 760)}
      style={{ flex: 1, minHeight: 0, gap: SPACE.sm }}
    >
      <View
        style={{ flexDirection: "row", alignItems: "center", gap: SPACE.sm }}
      >
        <TextInput
          value={input}
          onChangeText={setInput}
          accessibilityLabel="Search project files"
          placeholder="Search project files…"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={256}
          placeholderTextColor={theme.colors.foregroundMuted}
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 44,
            color: theme.colors.foreground,
            borderWidth: 1,
            borderRadius: 8,
            borderColor: theme.colors.border,
            paddingHorizontal: SPACE.sm,
          }}
        />
        {workspace && openPanel && (
          <Button
            theme={theme}
            label="Folder explorer"
            icon="FolderTree"
            onPress={() => launch("folder/browser")}
          />
        )}
      </View>
      {!!notice && (
        <Text
          selectable
          accessibilityLiveRegion="polite"
          style={{ ...TYPE.secondary, color: theme.colors.foreground }}
        >
          {notice}
        </Text>
      )}
      {input.trim() ? (
        <FlatList
          keyboardShouldPersistTaps="handled"
          data={input.trim() === query ? matches.data?.paths ?? [] : []}
          keyExtractor={(path) => path}
          renderItem={({ item }) => (
            <ProjectRow
              theme={theme}
              title={item}
              icon="FileText"
              press={() => openMatch(item)}
            />
          )}
          ListEmptyComponent={
            <Meta theme={theme}>
              {matches.isError
                ? "File search failed."
                : matches.isFetching || input.trim() !== query
                ? "Searching…"
                : "No matching files"}
            </Meta>
          }
          ListFooterComponent={
            matches.data?.partial ? (
              <Meta theme={theme}>
                Partial results. Refine the file name or path.
              </Meta>
            ) : null
          }
        />
      ) : (
        <>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: SPACE.sm,
            }}
          >
            {(stack.length > 1 || narrowPreview) && (
              <Button
                theme={theme}
                label="Back"
                accessibilityLabel="Back to parent directory"
                icon="ArrowLeft"
                onPress={back}
              />
            )}
            <Text
              selectable
              numberOfLines={2}
              ellipsizeMode="middle"
              style={{
                ...TYPE.secondary,
                flex: 1,
                color: theme.colors.foregroundMuted,
              }}
            >
              {narrowPreview ? inside(fileName) : folder.path || project.root}
            </Text>
            {!narrowPreview && !creating && <Button theme={theme} label="New folder" icon="FolderPlus" onPress={() => setCreating(true)} />}
          </View>
          {creating && <ProjectFolderForm key={folder.path} theme={theme} projectId={project.id} parent={folder.path}
            close={() => setCreating(false)} created={(path) => {
              setCreating(false); setFileName(null); setNotice("Created " + path);
              setStack(previous => [...previous, {path, offset:0}]);
              void cache.invalidateQueries({queryKey:base});
            }} />}
          <View
            style={{
              flex: 1,
              minHeight: 0,
              flexDirection: wide ? "row" : "column",
              gap: SPACE.md,
            }}
          >
            {!narrowPreview && (
              <View
                style={{
                  flex: wide && fileName ? 0.8 : 1,
                  minHeight: 0,
                  minWidth: 0,
                }}
              >
                {list.isError ? (
                  <ProjectRetry
                    theme={theme}
                    label="Couldn’t open this directory."
                    retry={() => void list.refetch()}
                  />
                ) : (
                  <FlatList
                    data={list.data?.entries ?? []}
                    keyExtractor={(item) => item.name}
                    keyboardShouldPersistTaps="handled"
                    ListEmptyComponent={
                      <Meta theme={theme}>
                        {list.isPending ? "Loading files…" : "Empty directory"}
                      </Meta>
                    }
                    renderItem={({ item }) => (
                      <ProjectRow
                        theme={theme}
                        title={item.name}
                        selected={item.name === fileName}
                        icon={
                          item.kind === "folder"
                            ? "Folder"
                            : item.kind === "link"
                            ? "Link"
                            : "FileText"
                        }
                        detail={
                          item.kind === "link"
                            ? "Symbolic link"
                            : item.kind === "other"
                            ? "Special file"
                            : undefined
                        }
                        press={
                          item.kind === "file"
                            ? () => setFileName(item.name)
                            : item.kind === "folder"
                            ? () => {
                                setFileName(null);
                                setStack((previous) => [
                                  ...previous,
                                  { path: inside(item.name), offset: 0 },
                                ]);
                              }
                            : undefined
                        }
                      />
                    )}
                    ListFooterComponent={
                      list.data &&
                      (folder.offset > 0 || list.data.next !== null) ? (
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: SPACE.sm,
                          }}
                        >
                          <Button
                            theme={theme}
                            label="Previous"
                            disabled={!folder.offset}
                            onPress={() =>
                              page(Math.max(0, folder.offset - 100))
                            }
                          />
                          <Meta theme={theme}>
                            {folder.offset + 1}–
                            {folder.offset + list.data.entries.length} of{" "}
                            {list.data.total}
                          </Meta>
                          <Button
                            theme={theme}
                            label="Next"
                            disabled={list.data.next === null}
                            onPress={() => {
                              if (list.data?.next != null) page(list.data.next);
                            }}
                          />
                        </View>
                      ) : null
                    }
                  />
                )}
              </View>
            )}
            {fileName !== null && (
              <View
                style={{
                  flex: 1.2,
                  minHeight: 0,
                  minWidth: 0,
                  borderLeftWidth: wide ? 1 : 0,
                  borderColor: theme.colors.border,
                  paddingLeft: wide ? SPACE.md : 0,
                }}
              >
                {wide && (
                  <Text
                    accessibilityRole="header"
                    style={{
                      ...TYPE.item,
                      color: theme.colors.foreground,
                      marginBottom: SPACE.sm,
                    }}
                  >
                    {fileName}
                  </Text>
                )}
                {preview.isError ? (
                  <ProjectRetry
                    theme={theme}
                    label="Couldn’t open this file."
                    retry={() => void preview.refetch()}
                  />
                ) : preview.data ? (
                  <ScrollView keyboardShouldPersistTaps="handled">
                    <FileActions
                      key={inside(fileName)}
                      theme={theme}
                      path={inside(fileName)}
                      projectId={project.id}
                      revision={preview.data.revision}
                      text={preview.data.text}
                      openNative={
                        workspace && openPanel
                          ? () => launch("paseo/file", inside(fileName))
                          : undefined
                      }
                      changed={(removed, backup) => {
                        setNotice(
                          removed
                            ? "Removed " +
                                inside(fileName) +
                                (backup ? ". Recoverable copy: " + backup : "")
                            : "Saved " + inside(fileName)
                        );
                        if (removed) setFileName(null);
                        void cache.invalidateQueries({ queryKey: base });
                      }}
                    />

                    <Meta theme={theme}>
                      {preview.data.bytes.toLocaleString()} bytes
                      {preview.data.truncated ? " · First 64 KiB" : ""}
                    </Meta>
                    {preview.data.image ? (
                      <Image
                        accessibilityLabel={fileName}
                        source={{ uri: preview.data.image }}
                        resizeMode="contain"
                        style={{ width: "100%", height: 300 }}
                      />
                    ) : preview.data.text === null ? (
                      <Meta theme={theme}>{preview.data.message}</Meta>
                    ) : (
                      <Text
                        selectable
                        style={{
                          fontFamily: "monospace",
                          fontSize: 13,
                          lineHeight: 20,
                          color: theme.colors.foreground,
                          paddingVertical: SPACE.sm,
                        }}
                      >
                        {preview.data.text || "Empty file"}
                      </Text>
                    )}
                  </ScrollView>
                ) : (
                  <Meta theme={theme}>Loading file…</Meta>
                )}
              </View>
            )}
          </View>
        </>
      )}
    </View>
  );
}
