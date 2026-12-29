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
    <div className="inline-flex max-w-full flex-wrap gap-1.5 p-1.5 mb-6 rounded-2xl bg-surface border border-border-subtle shadow-[0_16px_40px_-28px_rgba(49,46,129,0.5)]" role="tablist" data-testid={testid}>
      {tabs.map(([k, label]) => (
        <button key={k} type="button" role="tab" aria-selected={value === k} onClick={() => onChange(k)}
          className={`h-12 px-5 rounded-xl text-[15.5px] font-display font-semibold transition-[background-color,color,box-shadow,transform] duration-150 ${value === k ? "bg-gradient-to-br from-[#312e81] to-[#4338ca] text-white shadow-[0_10px_24px_-12px_rgba(67,56,202,0.9)] -translate-y-px" : "text-ink-secondary hover:bg-surface-sunken hover:text-ink"}`}
          data-testid={`${testid}-${k}`}>{label}</button>
      ))}
    </div>
  );
}

export const inputCls = "w-full h-10 px-3 rounded-md border border-border-strong bg-surface text-[14px] focus:outline-none focus:ring-2 focus:ring-brand-300";
