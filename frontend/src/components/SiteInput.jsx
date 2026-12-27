import { useEffect, useState } from "react";
import api from "@/lib/api";
import { Input } from "@/components/ui/input";


export function SiteInput({ value, onChange, onSite, testId = "site-input", className = "", required, placeholder = "Pick an existing site or type a new one", recentFrom }) {
  const [sites, setSites] = useState([]);
  const [recent, setRecent] = useState([]);
  useEffect(() => {
    if (!recentFrom) return;
    api.get(`/explore/${recentFrom.key}`, { params: { cols: recentFrom.field }, silent: true })
      .then((r) => setRecent([...new Set((r.data.rows || []).map((x) => x.values?.[recentFrom.field] || x.site).filter((v) => typeof v === "string" && v.trim()))]))
      .catch(() => {});
  }, [recentFrom?.key, recentFrom?.field]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const load = () => api.get("/sites", { silent: true }).then((r) => setSites(Array.isArray(r.data) ? r.data : (r.data.sites || r.data.items || []))).catch(() => {});
    load();
    window.addEventListener("sb:records-changed", load);
    window.addEventListener("focus", load);
    return () => { window.removeEventListener("sb:records-changed", load); window.removeEventListener("focus", load); };
  }, []);
  const change = (v) => {
    onChange(v);
    const s = sites.find((x) => x.name === v);
    if (s && onSite) onSite(s);
  };
  return (
    <>
      <Input list={`${testId}-list`} value={value || ""} onChange={(e) => change(e.target.value)} required={required} placeholder={placeholder} className={className} data-testid={testId} />
      <datalist id={`${testId}-list`}>
        {sites.map((s) => <option key={s.site_id} value={s.name}>{s.address || ""}</option>)}
        {recent.filter((r) => !sites.some((s) => s.name === r)).map((r) => <option key={`r-${r}`} value={r}>Used before</option>)}
      </datalist>
    </>
  );
}
