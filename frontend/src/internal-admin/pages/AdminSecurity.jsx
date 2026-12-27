import { useEffect, useState } from "react";
import adminApi from "../lib/adminApi";

const when = (iso) => (iso ? new Date(iso).toLocaleString("en-AU") : "—");

function Row({ a, onDone }) {
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const resolve = async () => {
    try { await adminApi.post(`/internal-admin/security/alerts/${a.alert_id}/resolve`, { note }); onDone(); }
    catch (e) { setErr(e?.response?.data?.detail || "Not resolved"); }
  };
  return (
    <li className={`rounded-lg border p-4 ${a.resolved ? "border-slate-200 bg-white" : "border-red-300 bg-red-50"}`} data-testid={`admin-sec-alert-${a.alert_id}`}>
      <p className="font-semibold text-sm">{a.detail}</p>
      <p className="text-xs text-slate-500">{a.kind} · {when(a.created_at)}</p>
      {a.resolved ? <p className="mt-2 text-sm text-emerald-700">Resolved by {a.resolved_by}: {a.resolve_note}</p> : (
        <div className="mt-2 flex flex-wrap gap-2">
          <input className="flex-1 min-w-[200px] h-9 rounded border border-slate-300 px-2 text-sm" placeholder="Resolve note (required)" value={note} onChange={(e) => setNote(e.target.value)} data-testid={`admin-sec-note-${a.alert_id}`} />
          <button type="button" onClick={resolve} className="h-9 px-3 rounded bg-slate-900 text-white text-sm font-semibold" data-testid={`admin-sec-resolve-${a.alert_id}`}>Resolve</button>
          {err && <p className="w-full text-xs text-red-600">{err}</p>}
        </div>)}
    </li>
  );
}

export default function AdminSecurity() {
  const [d, setD] = useState(null);
  const load = () => adminApi.get("/internal-admin/security/alerts").then((r) => setD(r.data));
  useEffect(() => { load(); }, []);
  if (!d) return <p className="text-sm text-slate-500">Loading…</p>;
  return (
    <div className="space-y-8" data-testid="admin-security-page">
      <div><h1 className="text-2xl font-bold">Security Alerts</h1><p className="text-sm text-slate-500">Failed sign-in floods, locked accounts and new sign-ups across every business.</p></div>
      <section><h2 className="font-semibold mb-2">Alerts ({d.alerts.filter((a) => !a.resolved).length} open)</h2>
        {d.alerts.length ? <ul className="space-y-2">{d.alerts.map((a) => <Row key={a.alert_id} a={a} onDone={load} />)}</ul> : <p className="text-sm text-slate-500">No alerts.</p>}</section>
      <section><h2 className="font-semibold mb-2">Locked Accounts</h2>
        {d.locked.length ? <ul className="text-sm space-y-1">{d.locked.map((u) => <li key={u.user_id}>{u.name} · {u.email} · until {when(u.locked_until)}</li>)}</ul> : <p className="text-sm text-slate-500">None.</p>}</section>
      <section><h2 className="font-semibold mb-2">New Sign-Ups</h2>
        <div className="overflow-x-auto bg-white border border-slate-200 rounded-lg"><table className="w-full text-sm" data-testid="admin-sec-signups"><thead className="bg-slate-50 text-left"><tr>{["Name", "Email", "Joined", "Sign-up IP", "Last sign-in", "Last IP", "Status"].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr></thead>
          <tbody>{d.signups.map((u) => <tr key={u.user_id} className="border-t border-slate-100"><td className="px-3 py-2">{u.name}</td><td className="px-3 py-2">{u.email}</td><td className="px-3 py-2">{when(u.created_at)}</td><td className="px-3 py-2 font-mono">{u.signup_ip || "—"}</td><td className="px-3 py-2">{when(u.last_login_at)}</td><td className="px-3 py-2 font-mono">{u.last_login_ip || "—"}</td><td className="px-3 py-2">{u.subscription_status || "—"}</td></tr>)}</tbody></table></div></section>
    </div>
  );
}
