import { useEffect, useState } from "react";
import { EnvelopeSimple, Bell, ChatText, ListMagnifyingGlass, DownloadSimple } from "@phosphor-icons/react";
import { toast } from "sonner";
import api from "@/lib/api";
import { DateInput } from "@/components/DateInput";
import { titleCase } from "@/lib/titleCase";

const TABS = [["emails", "Emails", EnvelopeSimple, "#0369a1"], ["notifications", "Notifications", Bell, "#4338ca"], ["sms", "SMS notifications", ChatText, "#047857"], ["system", "System logs", ListMagnifyingGlass, "#b45309"]];
const when = (v) => (v ? new Date(v).toLocaleString("en-AU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");

export default function SystemLogs() {
  const [tab, setTab] = useState("emails");
  const [f, setF] = useState({ q: "", status: "", date_from: "", date_to: "" });
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    const t = setTimeout(() => api.get("/system-logs", { params: { tab, ...f } }).then((r) => { setData(r.data); setErr(""); }).catch((e) => setErr(e.response?.data?.detail || "Could not load logs")), 200);
    return () => clearTimeout(t);
  }, [tab, f]);
  const exportCsv = async () => {
    try {
      const r = await api.get("/system-logs/export", { params: { tab, ...f }, responseType: "blob" });
      Object.assign(document.createElement("a"), { href: URL.createObjectURL(r.data), download: `system-logs-${tab}.csv` }).click();
    } catch (e) {
      const t = await e.response?.data?.text?.();
      toast.error((t && JSON.parse(t).detail?.message) || "Export is not available");
    }
  };
  const field = "h-10 px-3 rounded-md border border-border-strong bg-surface text-[14px]";
  if (err) return <p className="text-danger font-semibold" data-testid="system-logs-error">{err}</p>;
  return (
    <div className="space-y-5" data-testid="system-logs-page">
      <header><h1 className="font-display font-bold text-[30px]">System logs</h1><p className="text-ink-secondary">Every email, notification, text message and system event for your business, in one readable record.</p></header>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3" role="tablist">
        {TABS.map(([k, l, Icon, c]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setF((x) => ({ ...x, status: "" })); }}
            className={`text-left rounded-xl bg-surface p-4 transition-shadow hover:shadow-md ${tab === k ? "border-[3px]" : "border border-border-subtle"}`} style={tab === k ? { borderColor: c } : undefined} data-testid={`logs-tab-${k}`}>
            <span className="w-10 h-10 rounded-lg inline-flex items-center justify-center text-white" style={{ background: c }}><Icon size={20} weight="fill" aria-hidden="true" /></span>
            <p className="mt-2 font-semibold text-[15px]">{l}</p>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-2 rounded-xl border border-border-subtle bg-surface p-4">
        <input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Search" className={`${field} w-56`} aria-label="Search logs" data-testid="logs-search" />
        <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} className={field} aria-label="Status" data-testid="logs-status"><option value="">Any status</option>{(data?.statuses || []).map((s) => <option key={s} value={s}>{titleCase(String(s).replace(/_/g, " "))}</option>)}</select>
        <label className="text-[12px] text-ink-secondary">From<DateInput value={f.date_from} onChange={(e) => setF({ ...f, date_from: e.target.value })} className={`${field} block`} data-testid="logs-from" /></label>
        <label className="text-[12px] text-ink-secondary">To<DateInput value={f.date_to} onChange={(e) => setF({ ...f, date_to: e.target.value })} className={`${field} block`} data-testid="logs-to" /></label>
        <button type="button" onClick={exportCsv} className="ml-auto h-10 px-4 rounded-md border border-border-strong font-semibold text-[14px] inline-flex items-center gap-1.5" data-testid="logs-export"><DownloadSimple size={16} aria-hidden="true" />Export CSV</button>
      </div>
      {data?.note && <p className="rounded-md border-2 border-warning bg-warning-tint p-3 text-[14px]" data-testid="logs-note">{data.note}</p>}
      <div className="rounded-xl border border-border-subtle bg-surface overflow-x-auto">
        <table className="w-full text-[14px]" data-testid="logs-table">
          <thead><tr className="text-left border-b border-border-subtle bg-surface-sunken"><th className="p-3">When</th><th className="p-3">{tab === "system" ? "Who" : "To"}</th><th className="p-3">{tab === "system" ? "What" : "Subject"}</th><th className="p-3">Status</th><th className="p-3">Detail</th></tr></thead>
          <tbody>
            {data?.rows.map((r) => (
              <tr key={r.id} className="border-b border-border-subtle last:border-0 align-top" data-testid={`logs-row-${r.id}`}>
                <td className="p-3 whitespace-nowrap font-mono text-[13px]">{when(r.at)}</td><td className="p-3">{r.to}</td><td className="p-3">{titleCase(String(r.subject || ""))}</td>
                <td className="p-3"><span className="inline-flex px-2 h-6 items-center rounded-full border text-[12px] font-semibold">{titleCase(String(r.status || "").replace(/_/g, " "))}</span></td>
                <td className="p-3 text-ink-secondary max-w-[420px]">{r.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && !data.rows.length && <p className="p-8 text-center text-ink-secondary" data-testid="logs-empty">Nothing logged for these filters yet.</p>}
      </div>
    </div>
  );
}
