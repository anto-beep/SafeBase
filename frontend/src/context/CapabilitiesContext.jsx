import { createContext, useCallback, useContext, useEffect, useState } from "react";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

const CapabilitiesContext = createContext({ caps: null, reload: () => {} });

export function CapabilitiesProvider({ children }) {
  const { user } = useAuth();
  const [caps, setCaps] = useState(null);

  const reload = useCallback(async () => {
    try {
      const r = await api.get("/capabilities");
      setCaps(r.data);
    } catch {
      setCaps((c) => c || { nav: [], modules: [], search_items: [], account: {}, can_write: true });
    }
  }, []);

  useEffect(() => { if (user) reload(); }, [user, reload]);
  useEffect(() => {
    if (!user) return undefined;
    const id = setInterval(reload, 60000);
    return () => clearInterval(id);
  }, [user, reload]);

  return <CapabilitiesContext.Provider value={{ caps, reload, setCaps }}>{children}</CapabilitiesContext.Provider>;
}

export const useCapabilities = () => useContext(CapabilitiesContext);

export function findModule(caps, pathname) {
  if (!caps?.modules) return null;
  let best = null;
  for (const m of caps.modules) {
    const p = m.path.split("?")[0];
    const hit = p === "/dashboard" ? pathname === p : pathname === p || pathname.startsWith(`${p}/`);
    if (hit && (!best || p.length > best.path.split("?")[0].length || (!best.allowed && m.allowed && p.length === best.path.split("?")[0].length))) best = m;
  }
  return best;
}
