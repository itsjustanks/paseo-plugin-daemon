import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
const target = z.object({
  projectId: z.string().min(1),
  root: z.string().min(1),
  path: z.string().min(1).max(4096),
});
export const projectActionInspect = defineRpc({
  name: "daemon-link.projects.action-inspect",
  input: target,
  output: z.object({ revision: z.string(), kind: z.enum(["file", "folder"]) }),
});
export const projectRelocate = defineRpc({
  name: "daemon-link.projects.relocate",
  input: target.extend({ destination: z.string().min(1).max(4096), expected: z.string().min(1) }),
  output: z.object({ path: z.string() }),
});
export const withinPath = (path: string, parent: string) => path === parent || path.startsWith(parent + "/");
export function actionPath(path: string) {
  return (
    !!path &&
    !path.startsWith("/") &&
    !/[\\\x00-\x1f]/u.test(path) &&
    path
      .split("/")
      .every(
        (part) =>
          !!part &&
          part !== "." &&
          part !== ".." &&
          ![".git", ".memories-backup"].includes(part.toLowerCase())
      )
  );
}
