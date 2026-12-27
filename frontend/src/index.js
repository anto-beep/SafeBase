import React from "react";
import ReactDOM from "react-dom/client";
import "@/index.css";
import "@/lib/tz";
import App from "@/App";
import { toast } from "sonner";

const asText = (m) => (typeof m === "string" || React.isValidElement(m) ? m : Array.isArray(m) ? m.map((x) => x?.msg || String(x)).join("; ") : m?.message || m?.detail || String(m ?? ""));
["error", "success", "warning", "info", "message"].forEach((k) => { const orig = toast[k]; toast[k] = (m, o) => orig(asText(m), o); });

const root = ReactDOM.createRoot(document.getElementById("root"));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
