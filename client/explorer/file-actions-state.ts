import { withinPath, actionPath } from "../../shared/project-file-actions";
import type { ExplorerState } from "./state";
export const relocatePath = (path: string, source: string, destination: string) =>
  withinPath(path, source) ? destination + path.slice(source.length) : path;
export function relocateExplorer(state: ExplorerState, source: string, destination: string): ExplorerState {
  const map = (path: string) => relocatePath(path, source, destination);
  return {
    ...state,
    tabs: state.tabs.map(map),
    active: state.active ? map(state.active) : null,
    selected: map(state.selected),
    expanded: [
      ...new Set([
        ...state.expanded.map(map),
        ...destination
          .split("/")
          .slice(0, -1)
          .map((_, i) =>
            destination
              .split("/")
              .slice(0, i + 1)
              .join("/")
          ),
      ]),
    ],
  };
}
export function actionBlocked(status: Record<string, { dirty: boolean; busy: boolean }>, path: string) {
  return Object.entries(status).some(
    ([file, value]) => withinPath(file, path) && (value.dirty || value.busy)
  );
}
const MIME = "application/x-superpowers-project-path";
export function dragSource(event: any, scope: string, path: string) {
  event.dataTransfer?.setData(MIME, JSON.stringify({ scope, path }));
  if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
}
export function readDrop(event: any, scope: string, directory: string) {
  try {
    const value = JSON.parse(event.dataTransfer?.getData(MIME) || "null");
    if (value?.scope !== scope || typeof value.path !== "string" || !actionPath(value.path)) return null;
    const destination = [directory, value.path.split("/").pop()].filter(Boolean).join("/");
    return actionPath(destination) && value.path !== destination && !withinPath(destination, value.path)
      ? { path: value.path, destination }
      : null;
  } catch {
    return null;
  }
}
