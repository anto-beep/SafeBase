// Read-through cache: show the last copy saved on the phone when there is no signal.
import { useCallback, useEffect, useState } from "react";

import { api, NetworkError } from "@/src/api";
import { storage } from "@/src/utils/storage";

const key = (path: string) => `sb_c_${path.replace(/[^A-Za-z0-9._-]/g, "_")}`;

export function useCached<T = any>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      const d = await api<T>(path);
      setData(d); setError(null); setStale(false);
      storage.setItem(key(path), JSON.stringify(d));
    } catch (e) {
      const c = await storage.getItem(key(path), null);
      if (c) { setData(JSON.parse(String(c))); setStale(true); setError(null); }
      else setError(e instanceof NetworkError ? "No connection and nothing saved on this phone yet." : e instanceof Error ? e.message : "Could not load");
    } finally { setLoading(false); }
  }, [path]);

  useEffect(() => { refresh(); }, [refresh]);
  return { data, error, stale, loading, refresh, setData };
}

// Which modules this person can use, from the same capabilities the web menu is built from.
export function useNavKeys() {
  const { data } = useCached<any>("/capabilities");
  const keys = new Set<string>();
  data?.nav?.forEach((g: any) => g.items.forEach((i: any) => keys.add(i.key)));
  return { caps: data, keys };
}
