import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it, expect } from "vitest";
import { adoptToolSettings } from "../server/adopt-tool-settings";

it("adopts scoped settings before registration and preserves newer Tools settings on reactivation", () => {
  const home = mkdtempSync(join(tmpdir(), "tools-adoption-"));
  try {
    for (const [owner, name] of [["paseo-memories", "memories"], ["paseo-mcp", "workspace-disabled"]]) {
      const dir = join(home, "plugin-settings", owner);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, name + ".json"), name);
    }
    adoptToolSettings(home);
    const dir = join(home, "plugin-settings", "daemon-link");
    expect(readFileSync(join(dir, "memories.json"), "utf8")).toBe("memories");
    expect(readFileSync(join(dir, "workspace-disabled.json"), "utf8")).toBe("workspace-disabled");
    writeFileSync(join(dir, "update"), "new setting");
    renameSync(join(dir, "update"), join(dir, "memories.json"));
    adoptToolSettings(home);
    expect(readFileSync(join(dir, "memories.json"), "utf8")).toBe("new setting");
    expect(readFileSync(join(home, "plugin-settings", "paseo-memories", "memories.json"), "utf8")).toBe("memories");
  } finally { rmSync(home, { recursive: true, force: true }); }
});
