import { useEffect, useState } from "react";

type AgentWork = { status?: string; backgroundWork?: { count: number } };

export function hasActiveWork(agent: AgentWork) {
  return agent.status === "running" || (agent.backgroundWork?.count ?? 0) > 0;
}

export function smartFolderGroups(agent: { status?: string; lastActivityAt?: string; backgroundWork?: {count:number} }) {
  return [...(hasActiveWork(agent) ? ["working-now"] : []),
    ...(agent.status === "error" && agent.lastActivityAt ? ["failed-activity:"+agent.lastActivityAt] : [])];
}

/** Current raw failure plus activity on that same failed chat, as in BB's saved rule.
 * Never substitute unread, attention, creation time or another chat's activity. */
export function failedToday(activity: string | undefined, now = Date.now()) {
  if (!activity) return false;
  const time = Date.parse(activity), midnight = new Date(now);
  midnight.setHours(0,0,0,0);
  return Number.isFinite(time) && time >= midnight.getTime() && time <= now;
}
export function nextLocalMidnight(now: number) {
  const next = new Date(now); next.setHours(24,0,0,0); return next.getTime();
}
export function useFolderClock() {
  const [now, update] = useState(Date.now);
  useEffect(() => {
    const refresh = () => update(Date.now());
    const timer = setTimeout(refresh, Math.max(1,nextLocalMidnight(now)-Date.now()));
    const lifecycle = globalThis as {
      addEventListener?(type: "focus", listener: () => void): void;
      removeEventListener?(type: "focus", listener: () => void): void;
    };
    lifecycle.addEventListener?.("focus", refresh);
    return () => {
      clearTimeout(timer);
      lifecycle.removeEventListener?.("focus", refresh);
    };
  },[now]);
  return now;
}
