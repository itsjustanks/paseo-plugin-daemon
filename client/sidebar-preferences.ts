import { useSyncExternalStore } from "react";
import { TAB_IDS, type TabId } from "../shared/tabs";
const KEY = "daemon-link.sidebar.tucked.v1";
export const DEFAULT_TUCKED: readonly TabId[] = ["processes", "connections", "connectors", "skills", "memories", "help", "enhancements"];
export function parseTucked(raw: string | null): readonly TabId[] {
  if (raw === null) return DEFAULT_TUCKED;
  try { const value: unknown = JSON.parse(raw); return Array.isArray(value) ? TAB_IDS.filter(id => value.includes(id)) : DEFAULT_TUCKED; } catch { return DEFAULT_TUCKED; }
}
type Storage = { getItem(key: string): string | null; setItem(key: string, value: string): void };
function storage() { return (globalThis as { localStorage?: Storage }).localStorage; }
let tucked: readonly TabId[] = (() => { try { return parseTucked(storage()?.getItem(KEY) ?? null); } catch { return DEFAULT_TUCKED; } })();
const listeners = new Set<() => void>();
export function setTucked(next: readonly TabId[]) {
  tucked = TAB_IDS.filter(id => next.includes(id));
  try { storage()?.setItem(KEY, JSON.stringify(tucked)); } catch { /* Session preferences still work when storage is unavailable. */ }
  listeners.forEach(notify => notify());
}
export function useTucked() { return useSyncExternalStore(notify => { listeners.add(notify); return () => { listeners.delete(notify); }; }, () => tucked); }
