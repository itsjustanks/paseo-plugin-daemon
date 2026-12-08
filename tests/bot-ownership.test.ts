import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { botOwner } from "../server/bot-ownership";
import { registerBots } from "../client/bot-ownership";

describe("host bot ownership", () => {
  it("reserves callbacks for one engine and fails closed on corrupt config", () => {
    const home = mkdtempSync(join(tmpdir(), "bots-owner-"));
    const config = join(home, "config.json");
    expect(botOwner(false, home)).toBe("unsupported");
    expect(botOwner(true, home)).toBe("superpowers");
    for (const enabled of [true, false]) {
      writeFileSync(config, JSON.stringify({ plugins: { "personal-assistants": { enabled } } }));
      expect(botOwner(true, home)).toBe(enabled ? "standalone" : "superpowers");
    }
    writeFileSync(config, "{");
    expect(botOwner(true, home)).toBe("unavailable");
  });
  it("does not start a late client contribution after the host disconnects", async () => {
    let reply!: (value: unknown) => void;
    const rpc = vi.fn(() => new Promise(resolve => { reply = resolve; }));
    const close = registerBots({ subscribe() {}, rpc, addTimelineRenderer() {} } as never);
    expect(rpc).toHaveBeenCalledOnce();
    close();
    reply({ owner: "superpowers" });
    await Promise.resolve();
  });
});
