import { useEffect, useState } from "react";
import { ShieldWarning, LockSimpleOpen } from "@phosphor-icons/react";
import { toast } from "sonner";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";

const when = (iso) => (iso ? new Date(iso).toLocaleString("en-AU", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "Never");

function Alert({ a, onDone }) {
  const [note, setNote] = useState("");
  const resolve = async () => {
    try { await api.post(`/security/alerts/${a.alert_id}/resolve`, { note }); toast.success("Alert resolved"); onDone(); }
    catch (e) { toast.error(e?.response?.data?.detail || "Not resolved"); }
  };
  return (
    <li className={`rounded-xl border p-4 ${a.resolved ? "border-border-subtle bg-surface" : "border-red-300 bg-red-50"}`} data-testid={`sec-alert-${a.alert_id}`}>
      <p className="font-semibold text-[15px]">{a.detail}</p>
      <p className="text-[13px] text-ink-secondary">{when(a.created_at)}</p>
      {a.resolved ? <p className="mt-2 text-[14px] text-success">Resolved by {a.resolved_by}: {a.resolve_note}</p> : (
        <div className="mt-3 flex flex-wrap gap-2">
          <input className="flex-1 min-w-[220px] h-10 rounded-md border border-border-strong px-3 text-[14px]" placeholder="What did you do? (required)" value={note} onChange={(e) => setNote(e.target.value)} data-testid={`sec-alert-note-${a.alert_id}`} />
          <Button onClick={resolve} data-testid={`sec-alert-resolve-${a.alert_id}`}>Submit and Resolve</Button>
        </div>)}
    </li>
  );
}

export default function SecurityAlerts() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  const [scan, setScan] = useState(null);
  useEffect(() => { api.get("/upload-scanner/status").then((r) => setScan(r.data)).catch(() => {}); }, []);
  const load = () => api.get("/security/alerts").then((r) => setD(r.data)).catch((e) => setErr(e?.response?.data?.detail || "Could not load"));
  useEffect(() => { load(); }, []);
  const unlock = async (u) => { await api.post(`/security/unlock/${u.user_id}`); toast.success(`${u.name || u.email} unlocked`); load(); };
  if (err) return <p className="p-6 text-[15px]" data-testid="sec-alerts-error">{err}</p>;
  if (!d) return <div className="h-24 rounded-lg bg-surface-sunken animate-pulse" />;
  return (
    <div className="space-y-6" data-testid="security-alerts-page">
      <div className="border-b border-border pb-5">
        <h1 className="font-display text-4xl font-semibold flex items-center gap-3"><ShieldWarning size={32} className="text-danger" aria-hidden="true" />Security Alerts</h1>
        <p className="text-muted-foreground mt-2">Failed sign-in floods, locked accounts and sign-in activity for the people in your business.</p>
      </div>
      {scan && <p className={`rounded-lg border-2 px-4 py-3 text-[15px] font-semibold ${scan.full_scanner ? "border-emerald-300 bg-emerald-50 text-emerald-900" : "border-amber-300 bg-amber-50 text-amber-900"}`} data-testid="sec-scanner-status">Upload virus scanning: {scan.full_scanner ? `Full antivirus scan on every file (${scan.detail})` : scan.detail}</p>}
      <section className="space-y-3">
        <h2 className="font-display text-[22px] font-semibold">Alerts ({d.alerts.filter((a) => !a.resolved).length} open)</h2>
        {d.alerts.length ? <ul className="space-y-2">{d.alerts.map((a) => <Alert key={a.alert_id} a={a} onDone={load} />)}</ul> : <p className="text-[15px] text-ink-secondary" data-testid="sec-alerts-empty">No security alerts. Nothing unusual has happened.</p>}
      </section>
      <section className="space-y-3" data-testid="sec-locked">
        <h2 className="font-display text-[22px] font-semibold">Locked Accounts</h2>
        {d.locked.length ? <ul className="space-y-2">{d.locked.map((u) => <li key={u.user_id} className="rounded-xl border border-amber-300 bg-amber-50 p-4 flex flex-wrap items-center gap-3"><div className="flex-1"><p className="font-semibold">{u.name || u.email}</p><p className="text-[13px] text-ink-secondary">Locked until {when(u.locked_until)}</p></div><Button variant="outline" onClick={() => unlock(u)} data-testid={`sec-unlock-${u.user_id}`}><LockSimpleOpen className="mr-2" />Unlock</Button></li>)}</ul> : <p className="text-[15px] text-ink-secondary">No locked accounts.</p>}
      </section>
      <section className="space-y-3">
        <h2 className="font-display text-[22px] font-semibold">People and Sign-In Activity</h2>
        <div className="surface-card overflow-x-auto"><table className="w-full text-[14px]" data-testid="sec-people"><thead className="bg-surface-sunken text-left"><tr>{["Person", "Joined", "Last Sign-In", "Last IP", "Two-Step"].map((h) => <th key={h} className="px-4 py-2 font-semibold">{h}</th>)}</tr></thead>
          <tbody>{d.people.map((p) => <tr key={p.email} className="border-t border-border-subtle"><td className="px-4 py-2"><p className="font-semibold">{p.name}</p><p className="text-ink-muted">{p.email}</p></td><td className="px-4 py-2">{when(p.joined)}</td><td className="px-4 py-2">{when(p.last_sign_in)}</td><td className="px-4 py-2 font-mono">{p.last_ip || "—"}</td><td className="px-4 py-2">{p.two_step ? "On" : "Off"}</td></tr>)}</tbody></table></div>
      </section>
      {d.failed_sign_ins.length > 0 && <section className="space-y-2"><h2 className="font-display text-[22px] font-semibold">Recent Failed Sign-Ins</h2><ul className="text-[14px] space-y-1">{d.failed_sign_ins.map((f, i) => <li key={i}>{when(f.at)} · {f.email} · {f.ip}</li>)}</ul></section>}
    </div>
  );
}
