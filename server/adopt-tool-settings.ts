// Paseo stores registered settings under the installation ID. Adopt the known Connectors and Memories state files.
import { linkSync, lstatSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { paseoHome } from "./connectors/settings";

export function adoptToolSettings(home = paseoHome()): void {
  const groups = [
    { owner: "paseo-memories", root: "plugin-settings", files: ["memories.json"] },
    { owner: "paseo-mcp", root: "plugin-settings", files: ["injection.json", "health.json", "promo.json", "catalog.json", "catalog.v1.json", "team-auth.json", "workspace-disabled.json"] },
    { owner: "paseo-mcp", root: "plugin-data", files: ["cache.json"] },
  ];
  for (const { owner, root, files } of groups) {
    const destination = join(home, root, "daemon-link");
    for (const name of files) {
      const source = join(home, root, owner, name);
      const stat = lstatSync(source, { throwIfNoEntry: false });
      if (!stat) continue;
      if (!stat.isFile()) throw new Error("Expected a regular connector state file: " + name);
      mkdirSync(destination, { recursive: true, mode: 0o700 });
      try {
        // Same volume, atomic and no-clobber. Both stores replace their files on update.
        linkSync(source, join(destination, name));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      }
    }
  }
}
