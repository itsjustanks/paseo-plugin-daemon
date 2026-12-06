import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { cliPath, handleMcpLogin, handleMcpLoginCancel, handleMcpLoginComplete, handleMcpLoginStatus } from "../../server/connectors/mcpjson";
import { resetSearchPath } from "../../server/connectors/path";

// The headless host handles the callback from the user's browser. Use a fixture CLI with a real loopback listener.
it.skipIf(process.platform !== "linux")("finishes a sign-in on the selected account through the registered login handlers", async () => {
  const account = mkdtempSync(join(tmpdir(), "tools-login-"));
  const binary = join(account, "codex");
  writeFileSync(binary, "#!" + process.execPath + "\n" + `
const http = require("node:http");
const fs = require("node:fs");
if (process.argv.slice(2).join(" ") !== "mcp login fixture") process.exit(2);
const server = http.createServer((request, response) => {
  const ok = request.url === "/return?code=fixture";
  if (ok) fs.writeFileSync(process.env.CODEX_HOME + "/verified", "yes");
  response.writeHead(ok ? 200 : 400);
  response.end("done");
  server.close(() => process.exit(ok ? 0 : 2));
});
server.listen(0, "127.0.0.1", () => console.log("https://identity.example.invalid/authorize?redirect_uri=" +
  encodeURIComponent("http://127.0.0.1:" + server.address().port + "/return")));
`, { mode: 0o700 });
  vi.stubEnv("PATH", account + ":" + process.env.PATH);
  vi.stubEnv("DISPLAY", undefined);
  vi.stubEnv("WAYLAND_DISPLAY", undefined);
  resetSearchPath();
  let key = "";
  try {
    expect(cliPath("codex")).toBe(binary);
    const result = await handleMcpLogin({ provider: "codex", accountDir: account, account: "fixture", server: "fixture" }, {} as never);
    expect(result.ok).toBe(true);
    key = result.session!.key;
    expect(result.session!.state).toBe("waiting");
    const complete = await handleMcpLoginComplete({ key, redirectUrl: result.session!.callbackUrl + "?code=fixture" });
    expect(complete.ok).toBe(true);
    await vi.waitFor(async () => expect((await handleMcpLoginStatus()).sessions.find(s => s.key === key)?.state).toBe("done"));
    expect(readFileSync(join(account, "verified"), "utf8")).toBe("yes");
  } finally {
    if (key) await handleMcpLoginCancel({ key });
    resetSearchPath();
    rmSync(account, { recursive: true, force: true });
  }
}, 12_000);
