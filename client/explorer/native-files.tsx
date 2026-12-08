import * as PaseoClient from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import { Button } from "../kit";

type Layout = {
  open(target: { panelId: string; params?: { reveal: string } }, options: { placement: { type: "explorer" } }): unknown;
  explorer: { show(): void };
};
// The installed compiler SDK predates this public host API. Never import a private host bridge.
const useLayout = (PaseoClient as unknown as { useWorkspaceLayout?: (id: string) => Layout }).useWorkspaceLayout;
export function NativeProjectFiles({ theme, workspaceId, reveal, navigate, report }: {
  theme: PluginTheme; workspaceId: string; reveal: string; navigate(): void; report(message: string): void;
}) {
  // Export availability is constant for the lifetime of a loaded client bundle.
  if (!useLayout) return null;
  return <NativeFilesAction theme={theme} workspaceId={workspaceId} reveal={reveal} navigate={navigate} report={report} />;
}
function NativeFilesAction({ theme, workspaceId, reveal, navigate, report }: {
  theme: PluginTheme; workspaceId: string; reveal: string; navigate(): void; report(message: string): void;
}) {
  const layout = useLayout!(workspaceId);
  if (!layout || typeof layout.open !== "function" || typeof layout.explorer?.show !== "function") return null;
  return <Button theme={theme} label="Browse in Paseo" icon="FolderTree" onPress={() => {
    try {
      layout.open({ panelId: "paseo/files", ...(reveal ? { params: { reveal } } : {}) }, { placement: { type: "explorer" } });
      layout.explorer.show();
      navigate();
    } catch (error) { report(error instanceof Error ? error.message : "Native file browsing is unavailable on this host."); }
  }} />;
}
