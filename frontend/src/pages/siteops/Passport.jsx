import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { CalendarCheck } from "@phosphor-icons/react";
import api from "@/lib/api";
import { CredentialUpload } from "@/components/worker/WorkerTools";

// Past ready-to-start check-ins, for the worker and their supervisor at audit time.
export function ReadyHistory({ workerId }) {
  const [d, setD] = useState(null);
  useEffect(() => { api.get(`/shift/ready/history${workerId ? `?worker_id=${workerId}` : ""}`).then((r) => setD(r.data)).catch(() => setD({ rows: [] })); }, [workerId]);
  return (
    <section className="rounded-lg border border-border-strong bg-surface p-5" data-testid="ready-history">
      <h2 className="font-display text-[20px] font-semibold flex items-center gap-2"><CalendarCheck size={20} aria-hidden="true" />Ready To Start History</h2>
      {d === null ? <div className="h-16 mt-2 rounded bg-surface-sunken animate-pulse" /> : d.rows.length === 0 ? <p className="mt-2 text-ink-secondary" data-testid="ready-history-empty">No check-ins in the last 90 days.</p> : (
        <table className="w-full mt-3 text-[14px]"><thead><tr className="text-left text-ink-secondary"><th className="py-1">Date</th><th>Time</th><th>How</th><th>Checks</th></tr></thead>
          <tbody>{d.rows.map((r) => (
            <tr key={r.date} className="border-t border-border-subtle" data-testid={`ready-history-${r.date}`}>
              <td className="py-2 font-mono">{r.date}</td><td>{r.at ? new Date(r.at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" }) : ""}</td>
              <td>{r.via === "sign_in" ? `Signed in${r.site ? ` at ${r.site}` : ""}` : "Ready check"}</td>
              <td>{r.items.length ? r.items.map((i) => `${i.label}: ${i.ok ? "yes" : "no"}`).join(", ") : "Cleared at the gate"}</td></tr>))}</tbody></table>)}
    </section>
  );
}

export default function Passport() {
  const [p, setP] = useState(null);
  const [pin, setPin] = useState("");
  const load = () => api.get("/siteops/passport").then((r) => setP(r.data)).catch(() => setP(false));
  useEffect(() => { load(); }, []);
  const savePin = async () => {
    try { await api.post("/siteops/pin", { pin }); setPin(""); toast.success("PIN saved for site devices"); load(); }
    catch (e) { toast.error(e?.response?.data?.detail?.message || e?.response?.data?.detail || "PIN not saved"); }
  };
  if (p === null) return <div className="h-60 rounded-lg bg-surface-sunken animate-pulse" />;
  if (p === false) return <p>Your passport could not be loaded.</p>;
  return (
    <div className="space-y-5 max-w-3xl" data-testid="passport-page">
      <section className="rounded-xl border-2 border-brand bg-surface p-6 flex flex-wrap gap-6 items-center" data-testid="passport-card">
        <div className="bg-white p-3 rounded-lg border border-border-subtle" data-testid="passport-qr">{p.qr_code ? <QRCodeSVG value={p.qr_code} size={148} /> : <p className="w-[148px] text-[13px]">No worker record yet</p>}</div>
        <div className="flex-1 min-w-[200px]">
          <h1 className="font-display text-[28px] font-bold" data-testid="passport-name">{p.name}</h1>
          <p className="text-[16px] text-ink-secondary">{[p.job_title, p.employer].filter(Boolean).join(" · ")}</p>
          <p className="text-[13px] font-mono mt-2 text-ink-secondary">{p.worker_id}</p>
          <p className="text-[14px] mt-2">Show this at a gate or a site device. Your credentials travel with you.</p>
        </div>
      </section>
      <section className="rounded-lg border border-border-strong bg-surface p-5" data-testid="passport-credentials">
        <div className="flex items-center justify-between gap-3 flex-wrap"><h2 className="font-display text-[20px] font-semibold">Credentials</h2><CredentialUpload onDone={load} /></div>
        {p.credentials.length === 0 ? <p className="mt-3">No credentials yet. Upload a photo of your licence or ticket and your supervisor will check it.</p> : (
          <ul className="mt-3 divide-y divide-border-subtle">{p.credentials.map((c) => (
            <li key={c.licence_id} className="py-3 flex flex-wrap items-center gap-3" data-testid={`passport-cred-${c.licence_id}`}>
              <div className="flex-1 min-w-[180px]"><p className="font-semibold">{String(c.type || "").replace(/_/g, " ")}</p><p className="text-[13px] text-ink-secondary" data-testid={`passport-prov-${c.licence_id}`}>{c.provenance.label}</p></div>
              <span className="text-[14px] font-semibold">{c.provenance.days_until_expiry == null ? "No expiry" : c.provenance.days_until_expiry < 0 ? "Expired" : `Expires ${c.expiry_date}`}</span></li>))}</ul>)}
      </section>
      <section className="rounded-lg border border-border-strong bg-surface p-5" data-testid="passport-pin">
        <h2 className="font-display text-[20px] font-semibold">Site Device PIN</h2>
        <p className="text-[14px] text-ink-secondary mt-1">{p.pin_set ? "Your PIN is set. You can change it here." : "Set a 4 to 6 digit PIN so you can sign in on a site device. It is yours alone and can never be a date of birth."}</p>
        <div className="mt-3 flex gap-2"><input type="password" inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className="h-12 w-40 px-3 rounded-md border border-border-strong font-mono" aria-label="New PIN" data-testid="passport-pin-input" />
          <button type="button" onClick={savePin} disabled={pin.length < 4} className="h-12 px-4 rounded-md bg-brand text-ink-inverse font-semibold disabled:opacity-50" data-testid="passport-pin-save">Save PIN</button></div>
      </section>
      <ReadyHistory />
    </div>
  );
}
