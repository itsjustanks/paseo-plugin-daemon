import { actionPath } from "../../shared/project-file-actions";
/** Deliberately relative: do not reinterpret absolute, home, URL or parent paths. */
export function navigationPath(raw: string): string {
  let path = raw.trim();
  if (path === "." || path === "") return "";
  if (/^(?:[a-z][a-z0-9+.-]*:|[~/\\])/i.test(path)) throw Error("Enter a path relative to this project.");
  path = path.replace(/^(\.\/)+/, "").replace(/\/+$/, "");
  if (!path) return "";
  if (path.length > 4096 || !actionPath(path)) throw Error("Choose a project-relative path without parent segments, links or protected folders.");
  return path;
}
export const hiddenPath = (path: string) => path.split("/").some(part => part.startsWith("."));
