import type { Bot } from "../shared/bots";

export type HostBots = {
  hostId: string;
  hostLabel: string;
  bots: Bot[];
};

/** Merge per-host bot lists into one list tagged with the owning host. */
export function mergeHostBots(entries: HostBots[], selfId: string): Bot[] {
  const ordered = [...entries].sort((a, b) => {
    if (a.hostId === selfId) return -1;
    if (b.hostId === selfId) return 1;
    return a.hostLabel.localeCompare(b.hostLabel);
  });
  return ordered.flatMap(({ hostId, hostLabel, bots }) =>
    bots.map((bot) => ({ ...bot, hostId, hostLabel })));
}
