import React from "react";
import ReactDOM from "react-dom/client";
import "@/index.css";
import "@/lib/tz";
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
if (localStorage.getItem("sb_embedded") === "1") document.documentElement.classList.add("sb-app");

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
