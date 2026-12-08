import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
export const projectReadme = defineRpc({
  name: "daemon-link.projects.readme",
  input: z.object({ projectId: z.string().min(1) }),
  output: z.object({ path: z.string().nullable() }),
});
export function rootReadme(entries: { name: string; kind: string }[]) {
  const files = entries.filter((e) => e.kind === "file");
  return (
    files.find((e) => e.name === "README.md")?.name ??
    files
      .filter((e) => e.name.toLowerCase() === "readme.md")
      .map((e) => e.name)
      .sort()[0] ??
    null
  );
}
