import { useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { PluginTheme } from "@getpaseo/plugin";
import { useRpc } from "@getpaseo/plugin/client";
import type { BrowserProject } from "../shared/project-browser";
import { renameProject } from "../shared/project-actions";
import { ChatContextMenu, type FocusTarget, type MenuAnchor } from "./chat-context-menu";
import { ProjectRow } from "./project-row";
import { Button, Field, HostIcon, Meta, SPACE } from "./kit";
export function ProjectIndexRow({
  theme,
  project,
  open,
  refresh,
}: {
  theme: PluginTheme;
  project: BrowserProject;
  open(section?: string): void;
  refresh(): Promise<unknown>;
}) {
  const rename = useRpc(renameProject);
  const [anchor, menu] = useState<MenuAnchor | null>(null);
  const [editing, edit] = useState(false);
  const [name, setName] = useState(project.name);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const pending = useRef(false);
  const trigger = useRef<FocusTarget | null>(null);
  const close = () => {
    menu(null);
    trigger.current?.focus?.();
  };
  const show = () => {
    if (trigger.current?.measureInWindow)
      trigger.current.measureInWindow((x, y, width, height) => menu({ x, y, width, height }));
    else menu({ x: 24, y: 120 });
  };
  async function save() {
    if (pending.current || !name.trim()) return;
    pending.current = true;
    setBusy(true);
    setMessage("");
    try {
      await rename({ projectId: project.id, expectedRoot: project.root, name: name.trim() });
      await refresh();
      edit(false);
      setMessage("Project display name updated.");
    } catch {
      setMessage(
        "Couldn’t confirm rename. Refresh projects before retrying; the folder path stays unchanged."
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <View
      {...{
        onContextMenu: (e: any) => {
          e.preventDefault();
          menu({ x: e.nativeEvent?.pageX ?? e.pageX ?? 24, y: e.nativeEvent?.pageY ?? e.pageY ?? 120 });
        },
        onKeyDown: (e: any) => {
          if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
            e.preventDefault();
            show();
          }
        },
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: SPACE.sm }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <ProjectRow
            theme={theme}
            title={project.name}
            detail={project.root}
            icon="Folder"
            press={() => open()}
          />
        </View>
        <Pressable
          ref={trigger as any}
          accessibilityRole="button"
          accessibilityLabel={`Actions for ${project.name}`}
          accessibilityState={{ expanded: !!anchor }}
          onPress={show}
          onLongPress={show}
          style={{ minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center" }}
        >
          {HostIcon ? (
            <HostIcon name="Ellipsis" size={18} color={theme.colors.foregroundMuted} />
          ) : (
            <Text>…</Text>
          )}
        </Pressable>
      </View>
      {anchor && (
        <ChatContextMenu
          dismissLabel="Dismiss project actions"
          title={project.name}
          anchor={anchor}
          colors={theme.colors}
          close={close}
          actions={[
            {
              label: "Open project",
              icon: "FolderOpen",
              run: () => {
                close();
                open();
              },
            },
            {
              label: "Rename project",
              icon: "Pencil",
              run: () => {
                close();
                setName(project.name);
                edit(true);
                setMessage("");
              },
            },
            {
              label: "Project skills",
              icon: "Sparkles",
              run: () => {
                close();
                open("Skills");
              },
            },
            {
              label: "MCP & connectors",
              icon: "Plug",
              run: () => {
                close();
                open("Connectors");
              },
            },
          ]}
        />
      )}
      {editing && (
        <View style={{ gap: SPACE.sm, padding: SPACE.sm }}>
          <Meta theme={theme}>
            Changes the Paseo display name. The registered folder and attached chats stay in place.
          </Meta>
          {busy ? (
            <Meta theme={theme}>{name}</Meta>
          ) : (
            <Field theme={theme} label="Project display name" value={name} onChangeText={setName} />
          )}
          <View style={{ flexDirection: "row", gap: SPACE.sm, flexWrap: "wrap" }}>
            <Button
              theme={theme}
              label="Save project name"
              icon="Check"
              busy={busy}
              disabled={!name.trim()}
              onPress={() => void save()}
            />
            <Button theme={theme} label="Cancel rename" disabled={busy} onPress={() => edit(false)} />
          </View>
        </View>
      )}
      {!!message && (
        <Text accessibilityLiveRegion="polite" style={{ color: theme.colors.foreground }}>
          {message}
        </Text>
      )}
    </View>
  );
}
