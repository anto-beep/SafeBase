import React from "react";
import ReactDOM from "react-dom/client";
import "@/index.css";
import "@/lib/tz";
import { loadCatalogue } from "@/lib/pricing";
import App from "@/App";
import { toast } from "sonner";

const asText = (m) => (typeof m === "string" || React.isValidElement(m) ? m : Array.isArray(m) ? m.map((x) => x?.msg || String(x)).join("; ") : m?.message || m?.detail || String(m ?? ""));
["error", "success", "warning", "info", "message"].forEach((k) => { const orig = toast[k]; toast[k] = (m, o) => orig(asText(m), o); });

// The SafeBase phone app opens web screens with its sign-in token in the URL hash.
const appToken = window.location.hash.match(/[#&]sb_app_token=([^&]+)/);
if (appToken) {
  localStorage.setItem("st_token", decodeURIComponent(appToken[1]));
  localStorage.setItem("sb_embedded", "1");
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
}
// Inside the phone app the app's own bottom menu replaces the web one (see .sb-app in index.css).
// In-app navigation without a page reload, used by the phone app's bottom tabs.
window.__sbGo = (path) => { window.history.pushState({}, "", path); window.dispatchEvent(new PopStateEvent("popstate")); window.scrollTo({ top: 0, behavior: "instant" }); };
if (localStorage.getItem("sb_embedded") === "1") {
  document.documentElement.classList.add("sb-app");
  // Tapping a bottom tab in the app shows the screen from the top (Report goes back to a new form).
  window.addEventListener("message", (e) => {
    const d = e.data;
    if (d && d.type === "sb_home" && /^\/dashboard[\w/-]*$/.test(d.path || "") && window.location.pathname !== d.path) window.__sbGo(d.path);
    else if (d === "sb_scroll_top" || (d && d.type === "sb_home")) window.scrollTo({ top: 0, behavior: "instant" });
  });
}

const root = ReactDOM.createRoot(document.getElementById("root"));
const mount = () => root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
// Public pages quote from the live catalogue; wait briefly for it, never block the app on it.
Promise.race([loadCatalogue(process.env.REACT_APP_BACKEND_URL), new Promise((r) => setTimeout(r, 1500))]).then(mount);
