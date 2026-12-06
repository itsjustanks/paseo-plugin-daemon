// Imported before each test file. Connector discovery otherwise defaults to the machine's real account directories.
import { afterAll, expect, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

if (expect.getState().testPath?.includes("/connectors/tests/")) {
  const directory = mkdtempSync(join(tmpdir(), "tools-connector-suite-"));
  vi.stubEnv("HOME", directory);
  for (const key of ["PASEO_HOME", "AGENT_LINK_HOME", "AGENT_AUTH_HOME", "CLAUDE_CONFIG_DIR", "CODEX_HOME"]) vi.stubEnv(key, undefined);
  afterAll(() => { vi.unstubAllEnvs(); rmSync(directory, { recursive: true, force: true }); });
}
