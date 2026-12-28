// Offline outbox: incident reports and check-ins captured without signal are kept on the
// phone and sent when the connection returns. Each item carries a client_event_id so the
// backend never records the same report twice.
import { useEffect, useState } from "react";
import NetInfo from "@react-native-community/netinfo";

import { api, ApiError, NetworkError } from "@/src/api";
import { storage } from "@/src/utils/storage";

export type OutboxKind = "incident" | "checkin" | "swms_sign" | "prestart" | "defect" | "toolbox" | "inspection" | "capa_update" | "capa_close" | "signin";
export type OutboxItem = { id: string; kind: OutboxKind; title: string; path: string; method: string; payload: any; created_at: string; error?: string };

const INDEX_KEY = "sb_outbox_index";
const itemKey = (id: string) => `sb_outbox_${id}`;

type Listener = (items: OutboxItem[]) => void;
const listeners = new Set<Listener>();
let flushing = false;

export const newEventId = () => `evt_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

async function readIndex(): Promise<string[]> {
  const raw = await storage.getItem(INDEX_KEY, "[]");
  try { return JSON.parse(String(raw)); } catch { return []; }
}

export async function listOutbox(): Promise<OutboxItem[]> {
  const ids = await readIndex();
  const items = await Promise.all(ids.map(async (id) => {
    const raw = await storage.getItem(itemKey(id), null);
    try { return raw ? (JSON.parse(String(raw)) as OutboxItem) : null; } catch { return null; }
  }));
  return items.filter(Boolean) as OutboxItem[];
}

async function notify() {
  const items = await listOutbox();
  listeners.forEach((l) => l(items));
}

export async function enqueue(kind: OutboxKind, title: string, path: string, payload: any, method = "POST") {
  const item: OutboxItem = { id: payload.client_event_id || newEventId(), kind, title, path, method, payload, created_at: new Date().toISOString() };
  await storage.setItem(itemKey(item.id), JSON.stringify(item));
  await storage.setItem(INDEX_KEY, JSON.stringify([...(await readIndex()), item.id]));
  await notify();
}

export async function removeItem(id: string) {
  await storage.removeItem(itemKey(id));
  await storage.setItem(INDEX_KEY, JSON.stringify((await readIndex()).filter((x) => x !== id)));
  await notify();
}

// Send now if possible; keep it on the phone if there is no signal.
export async function sendOrQueue(kind: OutboxKind, title: string, path: string, payload: any, method = "POST"): Promise<"sent" | "queued"> {
  const net = await NetInfo.fetch();
  if (net.isConnected === false) { await enqueue(kind, title, path, payload, method); return "queued"; }
  try {
    await api(path, { method, body: payload });
    return "sent";
  } catch (e) {
    if (e instanceof NetworkError) { await enqueue(kind, title, path, payload, method); return "queued"; }
    throw e;
  }
}

export async function flushOutbox() {
  if (flushing) return;
  flushing = true;
  try {
    for (const item of await listOutbox()) {
      try {
        await api(item.path, { method: item.method || "POST", body: item.payload });
        await removeItem(item.id);
      } catch (e) {
        if (e instanceof NetworkError) break;
        if (e instanceof ApiError && e.status === 401) break;
        await storage.setItem(itemKey(item.id), JSON.stringify({ ...item, error: e instanceof Error ? e.message : "Not accepted" }));
      }
    }
  } finally {
    flushing = false;
    await notify();
  }
}

export function useOutbox() {
  const [items, setItems] = useState<OutboxItem[]>([]);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    listeners.add(setItems);
    listOutbox().then(setItems);
    const unsub = NetInfo.addEventListener((s) => {
      const on = s.isConnected !== false;
      setOnline(on);
      if (on) flushOutbox();
    });
    return () => { listeners.delete(setItems); unsub(); };
  }, []);
  return { items, online, flush: flushOutbox, remove: removeItem };
}
