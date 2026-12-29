import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Platform } from "react-native";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";

import { api, ApiError, setApiToken } from "@/src/api";
import { storage } from "@/src/utils/storage";

WebBrowser.maybeCompleteAuthSession();

// Same key name the web app uses for its token (st_token).
const TOKEN_KEY = "st_token";
const AUTH_URL = "https://auth.emergentagent.com/";
const SESSION_RE = /[?#&]session_id=([^&#]+)/;
const USER_KEY = "sb_user";

export type User = { user_id: string; email: string; name?: string; role?: string; [k: string]: any };
type AuthState = {
  user: User | null | undefined; // undefined = loading
  token: string | null;
  loginEmail: (email: string, password: string) => Promise<void>;
  pendingMfa: { mfa_token: string; message?: string } | null;
  verifyMfa: (code: string) => Promise<void>;
  cancelMfa: () => void;
  refreshUser: () => Promise<void>;
  loginGoogle: () => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null | undefined>(undefined);
  const setUser = (u: User | null) => {
    setUserState(u);
    if (u) storage.setItem(USER_KEY, JSON.stringify(u));
    else storage.removeItem(USER_KEY);
  };
  const [token, setToken] = useState<string | null>(null);
  const usedSessions = useRef(new Set<string>());
  const [pendingMfa, setPendingMfa] = useState<{ mfa_token: string; message?: string } | null>(null);

  const saveToken = async (t: string | null) => {
    setApiToken(t);
    setToken(t);
    if (t) await storage.secureSet(TOKEN_KEY, t);
    else await storage.secureRemove(TOKEN_KEY);
  };

  const exchangeSession = useCallback(async (url: string | null) => {
    const m = url?.match(SESSION_RE);
    if (!m || usedSessions.current.has(m[1])) return false;
    usedSessions.current.add(m[1]);
    const r = await api<{ session_token: string; user: User; mfa_required?: boolean; mfa_token?: string }>("/auth/google-session", { method: "POST", body: { session_id: m[1] } });
    if (r.mfa_required && r.mfa_token) { setPendingMfa({ mfa_token: r.mfa_token }); setUser(null); return true; }
    await saveToken(r.session_token);
    setUser(await api<User>("/auth/me"));
    return true;
  }, []);

  useEffect(() => {
    (async () => {
      try {
        if (Platform.OS === "web" && typeof window !== "undefined") {
          const href = window.location.href;
          if (SESSION_RE.test(href)) {
            window.history.replaceState(window.history.state, "", window.location.pathname);
            if (await exchangeSession(href)) return;
          }
        } else if (await exchangeSession(await Linking.getInitialURL())) return;
        const stored = await storage.secureGet(TOKEN_KEY, null);
        if (!stored) { setUser(null); return; }
        setApiToken(String(stored));
        setToken(String(stored));
        setUser(await api<User>("/auth/me"));
        api<{ token: string }>("/auth/refresh", { method: "POST" }).then((r) => { if (r?.token) saveToken(r.token); }).catch(() => {});
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) { await saveToken(null); setUser(null); return; }
        // No signal on site: stay signed in with the last known profile so reports can be queued.
        const cached = await storage.getItem(USER_KEY, null);
        try { setUser(cached ? JSON.parse(String(cached)) : null); } catch { setUser(null); }
      }
    })();
    if (Platform.OS === "web") return;
    const sub = Linking.addEventListener("url", ({ url }) => { exchangeSession(url).catch(() => {}); });
    return () => sub.remove();
  }, [exchangeSession]);

  const loginEmail = async (email: string, password: string) => {
    const r = await api<{ token: string; user: User; mfa_required?: boolean; mfa_token?: string; message?: string }>("/auth/login", { method: "POST", body: { email: email.trim().toLowerCase(), password } });
    if (r.mfa_required && r.mfa_token) { setPendingMfa({ mfa_token: r.mfa_token, message: r.message }); return; }
    await saveToken(r.token);
    setUser(await api<User>("/auth/me"));
  };

  const verifyMfa = async (code: string) => {
    if (!pendingMfa) return;
    const r = await api<{ token: string }>("/auth/mfa/verify", { method: "POST", body: { mfa_token: pendingMfa.mfa_token, code: code.trim() } });
    await saveToken(r.token);
    setPendingMfa(null);
    setUser(await api<User>("/auth/me"));
  };
  const cancelMfa = () => setPendingMfa(null);
  const refreshUser = async () => { setUser(await api<User>("/auth/me")); };

  const loginGoogle = async () => {
    if (Platform.OS === "web") {
      const redirect = window.location.origin + "/";
      window.location.href = `${AUTH_URL}?redirect=${encodeURIComponent(redirect)}`;
      return;
    }
    const redirect = Linking.createURL("auth");
    let captured: string | null = null;
    const sub = Linking.addEventListener("url", ({ url }) => { captured = url; });
    try {
      const res = await WebBrowser.openAuthSessionAsync(`${AUTH_URL}?redirect=${encodeURIComponent(redirect)}`, redirect);
      const url = (res.type === "success" ? res.url : null) || captured || (await Linking.getInitialURL());
      await exchangeSession(url);
    } finally {
      sub.remove();
    }
  };

  const logout = async () => {
    try { await api("/auth/logout", { method: "POST" }); } catch {}
    await saveToken(null);
    setUser(null);
  };

  return <AuthContext.Provider value={{ user, token, loginEmail, loginGoogle, logout, pendingMfa, verifyMfa, cancelMfa, refreshUser }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext) as AuthState;
