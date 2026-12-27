import { useEffect, useState } from "react";
import adminApi from "../lib/adminApi";

const when = (v) => (v ? new Date(v).toLocaleString("en-AU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");

function Shot({ id }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let u;
    adminApi.get(`/internal-admin/support/files/${id}`, { responseType: "blob" }).then((r) => { u = URL.createObjectURL(r.data); setUrl(u); }).catch(() => {});
    return () => u && URL.revokeObjectURL(u);
  }, [id]);
  if (!url) return <span className="text-[12px] text-gray-500">Loading file…</span>;
  return <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="Attached screenshot" className="h-24 rounded border border-gray-300 object-cover" /></a>;
}

function Detail({ t, statuses, onSaved }) {
  const [status, setStatus] = useState(t.status);
  const [text, setText] = useState("");
  const save = async () => { await adminApi.post(`/internal-admin/support/tickets/${t.ticket_id}`, { status, text }); setText(""); onSaved(); };
  return (
    <div className="border border-gray-300 rounded-lg p-5 bg-white space-y-3" data-testid="admin-support-detail">
      <div className="flex flex-wrap gap-2 items-center"><span className="font-mono font-semibold">{t.number}</span><span className="text-sm">{t.company} · {t.raised_by_name} ({t.raised_by_email}) · {t.contact_phone}</span>{t.priority_support && <span className="text-xs font-semibold border border-gray-800 px-2 rounded">Priority support</span>}</div>
      <h2 className="text-xl font-semibold">{t.subject}</h2>
      <p className="text-sm">{t.category} · {t.priority} priority · {t.area} · raised {when(t.created_at)}</p>
      <dl className="grid md:grid-cols-3 gap-3 text-sm">{[["What happened", t.description], ["Expected", t.expected], ["Steps", t.steps]].map(([k, v]) => <div key={k}><dt className="font-semibold">{k}</dt><dd className="whitespace-pre-wrap text-gray-700">{v}</dd></div>)}</dl>
      {t.attachments?.length > 0 && <div className="flex flex-wrap gap-2">{t.attachments.map((id) => <Shot key={id} id={id} />)}</div>}
      <ul className="space-y-2">{t.messages.map((m, i) => <li key={i} className={`rounded p-3 text-sm ${m.from_team ? "bg-blue-50" : "bg-gray-50"}`}><b>{m.by}</b> · {when(m.at)}<p className="whitespace-pre-wrap mt-1">{m.text}</p></li>)}</ul>
      <div className="flex flex-wrap gap-2 items-start">
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-10 border border-gray-400 rounded px-2" data-testid="admin-support-status">{statuses.map((s) => <option key={s}>{s}</option>)}</select>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="Reply to the customer" className="flex-1 min-w-[260px] border border-gray-400 rounded p-2" data-testid="admin-support-reply" />
        <button type="button" onClick={save} className="h-10 px-4 rounded bg-gray-900 text-white font-semibold" data-testid="admin-support-save">Save and notify</button>
      </div>
    </div>
  );
}

export default function AdminSupport() {
  const [data, setData] = useState({ tickets: [], statuses: [] });
  const [status, setStatus] = useState("");
  const [sel, setSel] = useState(null);
  const load = () => adminApi.get("/internal-admin/support/tickets", { params: { status } }).then((r) => setData(r.data));
  useEffect(() => { load(); }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
  const cur = data.tickets.find((t) => t.ticket_id === sel);
  return (
    <div className="space-y-4" data-testid="admin-support-page">
      <div className="flex items-center gap-3"><h1 className="text-2xl font-semibold">Support tickets</h1>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="ml-auto h-10 border border-gray-400 rounded px-2" data-testid="admin-support-filter"><option value="">Any status</option>{data.statuses.map((s) => <option key={s}>{s}</option>)}</select></div>
      <div className="grid lg:grid-cols-[380px_1fr] gap-4">
        <ul className="border border-gray-300 rounded-lg bg-white divide-y" data-testid="admin-support-list">
          {data.tickets.map((t) => (
            <li key={t.ticket_id}><button type="button" onClick={() => setSel(t.ticket_id)} className={`w-full text-left p-3 ${sel === t.ticket_id ? "bg-gray-100" : "hover:bg-gray-50"}`} data-testid={`admin-support-ticket-${t.ticket_id}`}>
              <span className="font-mono text-sm font-semibold">{t.number}</span> <span className="text-xs border px-1.5 rounded ml-1">{t.status}</span> <span className="text-xs ml-1">{t.priority}</span>
              <span className="block truncate">{t.subject}</span><span className="block text-xs text-gray-600">{t.company} · {when(t.updated_at)}</span>
            </button></li>
          ))}
          {!data.tickets.length && <li className="p-6 text-center text-gray-600">No tickets.</li>}
        </ul>
        {cur ? <Detail key={cur.ticket_id + cur.updated_at} t={cur} statuses={data.statuses} onSaved={load} /> : <p className="text-gray-600 p-6">Choose a ticket to read and reply.</p>}
      </div>
    </div>
  );
}
