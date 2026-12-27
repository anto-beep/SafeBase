import axios from "axios";
import { toast } from "sonner";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;
export const VIEW_ONLY_MESSAGE = "Read only while your trial has ended. Choose a plan to edit.";

const api = axios.create({
  baseURL: API,
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("st_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  const actAs = localStorage.getItem("sb_act_as");
  if (actAs) config.headers["X-SB-Act-As"] = actAs;
  if ((config.url || "").includes("/auth/me/industry") || (config.url || "").includes("/auth/logout")) localStorage.removeItem("sb_act_as");
  return config;
});

// Backend names every successful add, edit or delete in X-SB-Confirm. Show it
// unless the screen already showed its own confirmation for the same action.
const toastIds = (t) => new Set((t.getToasts?.() || []).map((x) => x.id));
api.interceptors.request.use((config) => {
  if (["post", "put", "patch", "delete"].includes((config.method || "").toLowerCase())) {
    config._sbToastsBefore = toastIds(toast);
  }
  return config;
});

// Global handler for trial-expired write attempts. Backend returns 402 with
// {trial_expired: true, detail: "..."}. We surface a toast + redirect prompt
// so the user knows why the action was blocked.
api.interceptors.response.use(
  (r) => {
    const msg = r.headers?.["x-sb-confirm"];
    if (msg && !r.config?.silent) {
      const before = r.config._sbToastsBefore;
      setTimeout(() => {
        const pageToasted = before && [...toastIds(toast)].some((id) => !before.has(id));
        const undo = r.headers?.["x-sb-undo"];
        const action = undo ? { label: "Undo", onClick: () => api.post(undo, null, { silent: true }).then(() => { toast.success("Restored"); setTimeout(() => window.location.reload(), 700); }).catch(() => toast.error("That could not be undone")) } : undefined;
        if (!pageToasted || undo) toast.success(msg, { id: `confirm-${msg}`, duration: undo ? 8000 : 3500, action, style: { borderLeft: "4px solid var(--success)" }, className: "sb-toast-saved" });
      }, 450);
    }
    return r;
  },
  (err) => {
    const det = err?.response?.data?.detail;
    if (err?.response?.status === 403 && det?.error === "mfa_setup_required" && !window.location.pathname.startsWith("/mfa-setup")) {
      window.location.href = "/mfa-setup";
    }
    if ([402, 403].includes(err?.response?.status) && ["plan_required", "FEATURE_EXCLUDED"].includes(det?.error) && !err.config?.silent) {
      toast.warning(det.message, { id: `plan-${det.feature}`, duration: 7000, action: { label: "See plans", onClick: () => { window.location.href = "/dashboard/settings?tab=billing"; } } });
    }
    if ([402, 403].includes(err?.response?.status) && err.response.data?.trial_expired) {
      // Lazy-import to avoid circular deps
      import("sonner").then(({ toast }) => {
        toast.warning(VIEW_ONLY_MESSAGE, { id: "view-only", duration: 6000 });
      }).catch(() => {});
    }
    return Promise.reject(err);
  },
);

export default api;
