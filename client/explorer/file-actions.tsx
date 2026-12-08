import { createElement, useRef, useState } from "react";
import { Platform, Pressable, Text, TextInput, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import { projectActionInspect, projectRelocate, actionPath } from "../../shared/project-file-actions";
import { copyToClipboard, Sheet } from "../feedback";
import { ExplorerAction } from "./chrome";
import { dragSource, readDrop } from "./file-actions-state";
export type FileActionTarget = { path: string; destination?: string };
export type FileActionControls = { scope: string; request(target: FileActionTarget): void; pending: boolean };
export function useProjectFileActions({
  projectId,
  root,
  hostId,
  blocked,
  changed,
}: {
  projectId: string;
  root: string;
  hostId: string;
  blocked(path: string): boolean;
  changed(source: string, destination: string): void;
}) {
  const inspect = useRpc(projectActionInspect),
    move = useRpc(projectRelocate);
  const [target, setTarget] = useState<FileActionTarget | null>(null),
    [error, setError] = useState(""),
    [pending, setPending] = useState(false);
  const busy = useRef(false),
    current = useRef(blocked);
  current.current = blocked;
  const controls: FileActionControls = {
    scope: JSON.stringify([hostId, projectId, root]),
    pending,
    request: (next) => {
      if (busy.current) return;
      setError("");
      setTarget(next);
    },
  };
  async function submit(destination: string) {
    if (!target || busy.current) return;
    if (current.current(target.path)) {
      setError("Save or close affected editors before moving. Your drafts are unchanged.");
      return;
    }
    busy.current = true;
    setPending(true);
    setError("");
    try {
      const input = { projectId, root, path: target.path },
        source = await inspect(input);
      if (current.current(target.path))
        throw Error("An affected editor changed. Save or close it before moving.");
      const result = await move({ ...input, destination, expected: source.revision });
      changed(target.path, result.path);
      setTarget(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The move failed. Your editors are unchanged.");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return {
    controls,
    target,
    error,
    submit,
    close: () => {
      if (!busy.current) setTarget(null);
    },
  };
}
export function FileActionDialog({
  theme,
  actions,
}: {
  theme: PluginTheme;
  actions: ReturnType<typeof useProjectFileActions>;
}) {
  const { target, pending } = { target: actions.target, pending: actions.controls.pending };
  return target ? (
    <ActionForm
      key={target.path + ":" + (target.destination ?? "")}
      theme={theme}
      target={target}
      pending={pending}
      error={actions.error}
      submit={actions.submit}
      close={actions.close}
    />
  ) : null;
}
function ActionForm({
  theme,
  target,
  pending,
  error,
  submit,
  close,
}: {
  theme: PluginTheme;
  target: FileActionTarget;
  pending: boolean;
  error: string;
  submit(path: string): Promise<void>;
  close(): void;
}) {
  const [destination, setDestination] = useState(target.destination ?? target.path),
    [mode, setMode] = useState<"rename" | "move">(target.destination ? "move" : "rename");
  const [copyStatus, setCopyStatus] = useState("");
  const parent = target.path.split("/").slice(0, -1).join("/"),
    name = destination.split("/").pop() ?? "";
  return (
    <Sheet
      open
      title="File and folder actions"
      onClose={close}
      busy={pending}
      colors={{
        surface: theme.colors.surface1,
        border: theme.colors.border,
        foreground: theme.colors.foreground,
      }}
    >
      <View style={{ padding: 16, gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text selectable style={{ flex: 1, minWidth: 0, color: theme.colors.foreground }}>{target.path}</Text>
          <ExplorerAction compact iconOnly theme={theme} icon="Copy" label="Copy relative path"
            onPress={async () => {
              const ok = await copyToClipboard(target.path, {verbatim: true});
              setCopyStatus(ok ? "Path copied." : "Select the path to copy it.");
            }} />
        </View>
        {copyStatus && <Text accessibilityLiveRegion="polite" style={{color: theme.colors.foregroundMuted}}>{copyStatus}</Text>}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <ExplorerAction
            compact
            theme={theme}
            label="Rename"
            onPress={() => {
              setMode("rename");
              setDestination(target.path);
            }}
            disabled={pending}
          />
          <ExplorerAction
            compact
            theme={theme}
            label="Move"
            onPress={() => setMode("move")}
            disabled={pending}
          />
        </View>
        <Text style={{ color: theme.colors.foregroundMuted }}>
          {mode === "rename"
            ? "Enter one new name."
            : "Enter the full destination path relative to this project, including the file or folder name. Destination folders must exist."}
        </Text>
        <TextInput
          accessibilityLabel={mode === "rename" ? "New name" : "Destination path"}
          autoFocus
          value={mode === "rename" ? name : destination}
          editable={!pending}
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={(text) =>
            setDestination(mode === "rename" ? [parent, text].filter(Boolean).join("/") : text)
          }
          onSubmitEditing={() => {
            if (
              actionPath(destination) &&
              destination !== target.path &&
              (mode !== "rename" || destination.split("/").slice(0, -1).join("/") === parent)
            )
              void submit(destination);
          }}
          style={{
            minHeight: 44,
            color: theme.colors.foreground,
            borderWidth: 1,
            borderColor: theme.colors.border,
            padding: 10,
          }}
        />
        {!!error && (
          <Text accessibilityRole="alert" style={{ color: theme.colors.statusDanger }}>
            {error}
          </Text>
        )}
        <ExplorerAction
          compact
          theme={theme}
          label="Apply move or rename"
          disabled={
            pending ||
            !actionPath(destination) ||
            destination === target.path ||
            (mode === "rename" && destination.split("/").slice(0, -1).join("/") !== parent)
          }
          onPress={() => void submit(destination)}
        />
        <ExplorerAction compact theme={theme} label="Cancel file action" disabled={pending} onPress={close} />
      </View>
    </Sheet>
  );
}
/** Wrap existing layout without taking ownership of row typography/sorting. */
export function FileActionRow({
  controls,
  path,
  folder,
  theme,
  compact = false,
  properties,
  children,
}: {
  controls?: FileActionControls;
  path: string;
  folder: boolean;
  compact?: boolean;
  theme: PluginTheme;
  children: React.ReactNode;
  properties?: () => void;
}) {
  const enabled = !!controls && actionPath(path),
    web =
      Platform.OS === "web" && enabled
        ? {
            draggable: !controls.pending,
            onDragStart: (e: any) => dragSource(e, controls.scope, path),
            onDragOver: (e: any) => {
              if (folder && !controls.pending) e.preventDefault();
            },
            onDrop: (e: any) => {
              e.preventDefault();
              e.stopPropagation();
              if (!folder || controls.pending) return;
              const value = readDrop(e, controls.scope, path);
              if (value) controls.request(value);
            },
            onContextMenu: (e: any) => {
              e.preventDefault();
              e.stopPropagation();
              controls.request({ path });
            },
            onKeyDown: (e: any) => {
              if (e.key === "F2" || e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
                e.preventDefault();
                e.stopPropagation();
                controls.request({ path });
              }
            },
          }
        : {};
  const content = (
    <>
      <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
      {properties && <ExplorerAction theme={theme} compact={compact} iconOnly icon="Info" label={`Properties for ${path}`} onPress={properties} />}
      {enabled && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`File actions for ${path}`}
          disabled={controls.pending}
          onPress={() => controls.request({ path })}
          onLongPress={() => controls.request({ path })}
          style={{
            minWidth: compact ? 44 : 26,
            minHeight: compact ? 36 : 26,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text style={{ color: theme.colors.foreground }}>⋯</Text>
        </Pressable>
      )}
    </>
  );
  return Platform.OS === "web" ? (
    createElement("div", { ...web, style: { display: "flex", alignItems: "center" } }, content)
  ) : (
    <View style={{ flexDirection: "row", alignItems: "center" }}>{content}</View>
  );
}
