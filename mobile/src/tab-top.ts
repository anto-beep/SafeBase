// Tapping a bottom tab always shows that screen from the top, after any unsaved form has been dealt with.
import { useEffect } from "react";
import { DeviceEventEmitter } from "react-native";

const EVENT = "sb-tab-top";
export const emitTabTop = (tab: string) => DeviceEventEmitter.emit(EVENT, tab);

export function useTabTop(tab: string | undefined, toTop: () => void) {
  useEffect(() => {
    if (!tab) return;
    const sub = DeviceEventEmitter.addListener(EVENT, (t: string) => { if (t === tab) setTimeout(toTop, 0); });
    return () => sub.remove();
  }, [tab, toTop]);
}

// Each embedded web screen registers a check that shows the same "unsaved changes" prompt as the web app.
type Guard = () => Promise<boolean>;
const guards = new Map<string, Set<Guard>>();

export function useLeaveGuard(tab: string | undefined, guard: Guard) {
  useEffect(() => {
    if (!tab) return;
    const set = guards.get(tab) || new Set<Guard>();
    set.add(guard);
    guards.set(tab, set);
    return () => { set.delete(guard); };
  }, [tab, guard]);
}

export async function askLeave(tab: string): Promise<boolean> {
  for (const g of guards.get(tab) || []) {
    if (!(await g())) return false;
  }
  return true;
}
// The embedded web screen reports sb_dirty:1 or sb_dirty:0 whenever a form gains or loses unsaved changes.
const dirtyTabs = new Set<string>();
export const setTabDirty = (tab: string | undefined, dirty: boolean) => { if (tab) { if (dirty) dirtyTabs.add(tab); else dirtyTabs.delete(tab); } };
export const isTabDirty = (tab: string) => dirtyTabs.has(tab) && (guards.get(tab)?.size || 0) > 0;

// One request/reply exchange with the embedded web screen. The web replies sb_leave_ok, sb_leave_stay, or sb_leave_wait while its prompt is open.
export function makeLeaveAsker(send: (id: string) => void) {
  const pending = new Map<string, { resolve: (ok: boolean) => void; waiting: boolean }>();
  const ask = () => new Promise<boolean>((resolve) => {
    const id = Math.random().toString(36).slice(2);
    pending.set(id, { resolve, waiting: false });
    send(id);
    setTimeout(() => { const p = pending.get(id); if (p && !p.waiting) { pending.delete(id); resolve(true); } }, 4000);
  });
  const reply = (data: unknown): "ok" | "stay" | null => {
    const m = typeof data === "string" ? /^sb_leave_(ok|wait|stay):(.+)$/.exec(data) : null;
    const p = m && pending.get(m[2]);
    if (!m || !p) return null;
    if (m[1] === "wait") { p.waiting = true; return null; }
    pending.delete(m[2]);
    p.resolve(m[1] === "ok");
    return m[1] as "ok" | "stay";
  };
  return { ask, reply };
}
