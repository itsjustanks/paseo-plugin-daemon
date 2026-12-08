/** Project-relative paths only; server RPCs remain the authority for confinement. */
export const parentPath = (path: string) => path.split("/").slice(0, -1).join("/");
export const childPath = (parent: string, name: string) => parent ? `${parent}/${name}` : name;
export const fileName = (path: string) => path.split("/").pop() || path;
export function ancestors(path: string): string[] {
  const parts = path.split("/");
  return ["", ...parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join("/"))];
}
export const filesKey = (host: string, project: string, root: string) => ["superpowers-project-files", host, project, root];
export interface ExplorerState { tabs: string[]; active: string | null; selected: string; expanded: string[] }
export const initialState = (): ExplorerState => ({ tabs: [], active: null, selected: "", expanded: [""] });
export function openFile(state: ExplorerState, path: string): ExplorerState {
  return { ...state, tabs: state.tabs.includes(path) ? state.tabs : [...state.tabs, path], active: path,
    selected: parentPath(path), expanded: [...new Set([...state.expanded, ...ancestors(path)])] };
}
export function closeFile(state: ExplorerState, path: string): ExplorerState {
  const index = state.tabs.indexOf(path), tabs = state.tabs.filter(tab => tab !== path);
  return { ...state, tabs, active: state.active === path ? tabs[Math.min(index, tabs.length - 1)] ?? null : state.active };
}
// Metadata only, never file contents. Bounded session memory supports leaving/revisiting Files.
const sessions = new Map<string, ExplorerState>();
export const recall = (key: string) => sessions.get(key) ?? initialState();
export function remember(key: string, state: ExplorerState) {
  sessions.delete(key); sessions.set(key, state);
  if (sessions.size > 20) sessions.delete(sessions.keys().next().value!);
}
export function fileIcon(path: string): string {
  if (/\.(png|jpe?g|gif|svg|webp|ico)$/i.test(path)) return "Image";
  if (/\.(tsx?|jsx?|py|rs|go|c|cpp|h|css|html|sh)$/i.test(path)) return "FileCode";
  if (/\.(json|ya?ml|toml)$/i.test(path)) return "Braces";
  return "FileText";
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}
