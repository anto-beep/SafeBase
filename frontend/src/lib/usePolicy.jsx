import { useEffect, useState } from "react";
import api from "@/lib/api";
import { titleCase } from "@/lib/titleCase";

let cache = null;

export function usePolicy() {
  const [p, setP] = useState(cache);
  useEffect(() => {
    if (cache) return;
    api.get("/policy/me").then((r) => { cache = r.data; setP(r.data); }).catch(() => setP({ can_edit: true, caps: [] }));
  }, []);
  return p || { can_edit: false, caps: [], loading: true };
}

export const resetPolicyCache = () => { cache = null; };

export const errText = (e, fallback = "Something went wrong. Try again.") => {
  const d = e?.response?.data?.detail;
  if (!d) return fallback;
  if (typeof d === "string") return d;
  if (Array.isArray(d)) return d.map((x) => String(x?.msg || "").replace(/^Value error, /, "") || `${(x?.loc || []).slice(-1)[0] || "Field"}: required`).join("; ") || fallback;
  return d.message || d.rule || fallback;
};

export function Field({ label, required, optional, hint, children, className = "" }) {
  if (required === undefined) required = !optional && !/(note|comment|remark|photo|file|attachment|optional|next review)/i.test(label || "");
  return (
    <label className={`block text-[15px] font-semibold ${className}`}>
      {titleCase(label)}{required && <span className="req-tag">Required</span>}
      <div className="mt-1.5">{children}</div>
      {hint && <span className="block mt-1 text-[14px] font-normal text-ink-secondary">{hint}</span>}
    </label>
  );
}

export function Tabs({ tabs, value, onChange, testid = "tabs" }) {
  return (
    <div className="flex flex-wrap gap-1 border-b border-border-subtle mb-6" role="tablist" data-testid={testid}>
      {tabs.map(([k, label]) => (
        <button key={k} type="button" role="tab" aria-selected={value === k} onClick={() => onChange(k)}
          className={`h-10 px-4 text-[14px] font-semibold border-b-2 -mb-px transition-colors duration-150 ${value === k ? "border-brand text-brand-700" : "border-transparent text-ink-muted hover:text-ink"}`}
          data-testid={`${testid}-${k}`}>{label}</button>
      ))}
    </div>
  );
}

export const inputCls = "w-full h-10 px-3 rounded-md border border-border-strong bg-surface text-[14px] focus:outline-none focus:ring-2 focus:ring-brand-300";
