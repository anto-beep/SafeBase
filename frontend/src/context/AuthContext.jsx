import { resetPolicyCache } from "@/lib/usePolicy";
import { createContext, useContext, useEffect, useState, useCallback } from "react";
import api from "@/lib/api";
import { setUserTz } from "@/lib/tz";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const checkAuth = useCallback(async (tries = 0) => {
    try {
      const r = await api.get("/auth/me");
      setUserTz(r.data?.timezone);
      setUser(r.data);
      if (localStorage.getItem("st_token")) api.post("/auth/refresh", null, { silent: true }).then((x) => x.data?.token && localStorage.setItem("st_token", x.data.token)).catch(() => {});
      setLoading(false);
    } catch (e) {
      // Only a real 401 signs people out; network blips and server restarts retry quietly.
      if (e?.response?.status !== 401 && tries < 10) { setTimeout(() => checkAuth(tries + 1), Math.min(2000 * (tries + 1), 10000)); return; }
      resetPolicyCache();
      setUser(null);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (window.location.hash?.includes("session_id=")) {
      setLoading(false);
      return;
    }
    checkAuth();
  }, [checkAuth]);

  const loginEmail = async (email, password) => {
    const r = await api.post("/auth/login", { email, password });
    if (r.data.mfa_required) return { mfa: r.data };
    localStorage.setItem("st_token", r.data.token);
    resetPolicyCache();
    setUserTz(r.data.user?.timezone);
    setUser(r.data.user);
    return r.data.user;
  };

  const verifyMfa = async (mfa_token, code) => {
    const r = await api.post("/auth/mfa/verify", { mfa_token, code });
    localStorage.setItem("st_token", r.data.token);
    resetPolicyCache();
    await checkAuth();
    return r.data.user;
  };

  const registerEmail = async (payload) => {
    const r = await api.post("/auth/register", payload);
    localStorage.setItem("st_token", r.data.token);
    resetPolicyCache();
    setUser(r.data.user);
    return r.data.user;
  };

  const logout = async () => {
    try { await api.post("/auth/logout"); } catch {}
    localStorage.removeItem("st_token");
    resetPolicyCache();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{
      user,
      loading,
      // Iter58, single canonical "is the user signed in?" boolean. Use
      // `isAuthenticated` (or the convenience hook in /hooks/useIsAuthenticated.js)
      // instead of reading `token` or `user` truthiness directly so that this
      // contract stays identical across web and mobile.
      isAuthenticated: !!user,
      loginEmail, verifyMfa, registerEmail, logout, setUser, checkAuth,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
