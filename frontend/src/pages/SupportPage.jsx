import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Lifebuoy, Plus, ChatsCircle, ArrowLeft } from "@phosphor-icons/react";
import { toast } from "sonner";
import api from "@/lib/api";
import { fmtDate } from "@/lib/notify";
import Attachments from "@/components/Attachments";
import { useFileUrl } from "@/components/shell/HeaderExtras";

const FIELDS = [
  ["subject", "Subject", "input", "A short summary, for example: Incident form will not save"],
  ["area", "Where in SafeBase", "input", "The screen or module, for example: Incidents, new report"],
  ["description", "What happened", "textarea", "Describe the problem or question in full"],
  ["expected", "What you expected", "textarea", "What should have happened instead"],
  ["steps", "Steps to reproduce", "textarea", "1. Open… 2. Click… 3. See…"],
  ["contact_phone", "Best phone number", "input", "So we can call if it is quicker"],
];
const STATUS_STYLE = { Open: "border-brand-700 text-brand-800", "In progress": "border-[#0369a1] text-[#0369a1]", "Waiting on you": "border-warning text-warning", Resolved: "border-success text-success", Closed: "border-border-strong text-ink-secondary" };

function Badge({ s }) {
  return <span className={`inline-flex items-center h-6 px-2.5 rounded-full border-2 text-[12px] font-semibold ${STATUS_STYLE[s] || ""}`}>{s}</span>;
}

function NewTicket({ meta, onDone }) {
  const [v, setV] = useState({ category: "", priority: "" });
  const [files, setFiles] = useState([]);
  const [err, setErr] = useState([]);
  const set = (k, x) => setV((p) => ({ ...p, [k]: x }));
  const submit = async (e) => {
    e.preventDefault();
    const missing = [...FIELDS.map((f) => f), ["category", "Category"], ["priority", "Priority"]].filter(([k]) => !String(v[k] || "").trim()).map(([, l]) => l);
    setErr(missing);
    if (missing.length) return;
    try {
      const r = await api.post("/support/tickets", { ...v, attachments: files }, { silent: true });
      toast.success(`Ticket ${r.data.number} raised. The SafeBase team will reply here.`);
      onDone(r.data.ticket_id);
    } catch (x) {
      const d = x.response?.data?.detail;
      toast.error(typeof d === "string" ? d : "The ticket could not be raised. Check the required fields and try again.");
    }
  };
  const field = "w-full rounded-md border border-border-strong bg-surface px-3 text-[15px] focus:outline-none focus:ring-2 focus:ring-brand-500";
  return (
    <form onSubmit={submit} noValidate className="rounded-2xl border border-border-subtle bg-surface p-6 md:p-8 space-y-5 shadow-sm" data-testid="support-new-form">
      <div>
        <h2 className="font-display font-semibold text-[22px]">Raise a support ticket</h2>
        <p className="text-ink-secondary text-[15px] mt-1">Every field is required so we can fix it first time.{meta?.priority_support && " Your Enterprise plan gets priority support."}</p>
      </div>
      {err.length > 0 && <div role="alert" className="rounded-md border-2 border-danger bg-danger-tint p-3 text-[14px]" data-testid="support-errors">Complete the required fields: {err.join(", ")}</div>}
      <div className="grid md:grid-cols-2 gap-4">
        {[["category", "Category", meta?.categories], ["priority", "Priority", meta?.priorities]].map(([k, l, opts]) => (
          <label key={k} className="block"><span className="label-eyebrow">{l} <span className="req-tag">Required</span></span>
            <select value={v[k]} onChange={(e) => set(k, e.target.value)} className={`${field} h-11 mt-1`} data-testid={`support-${k}`}><option value="">Choose…</option>{(opts || []).map((o) => <option key={o}>{o}</option>)}</select>
          </label>
        ))}
        {FIELDS.map(([k, l, type, ph]) => (
          <label key={k} className={`block ${type === "textarea" ? "md:col-span-2" : ""}`}><span className="label-eyebrow">{l} <span className="req-tag">Required</span></span>
            {type === "textarea" ? <textarea rows={3} value={v[k] || ""} onChange={(e) => set(k, e.target.value)} placeholder={ph} className={`${field} py-2 mt-1`} data-testid={`support-${k}`} />
              : <input value={v[k] || ""} onChange={(e) => set(k, e.target.value)} placeholder={ph} className={`${field} h-11 mt-1`} data-testid={`support-${k}`} />}
          </label>
        ))}
      </div>
      <Attachments recordType="support_ticket" onChange={setFiles} label="Screenshots" accept="image/*,.pdf,.mp4,.mov" testid="support-attachments" />
      <button type="submit" className="h-12 px-6 rounded-md bg-brand-800 text-white font-semibold text-[15px] hover:bg-brand-900" data-testid="support-submit">Send to SafeBase support</button>
    </form>
  );
}

function Shot({ f }) {
  const url = useFileUrl(f.file_id);
  const [big, setBig] = useState(false);
  if (!f.content_type?.startsWith("image/")) return <a href={url || "#"} target="_blank" rel="noreferrer" className="h-24 px-4 inline-flex items-center rounded-lg border border-border-strong text-[14px] underline">{f.filename}</a>;
  return (
    <>
      <button type="button" onClick={() => setBig(true)} className="rounded-lg border border-border-strong overflow-hidden hover:shadow-md" aria-label={`Enlarge ${f.filename}`} data-testid={`support-shot-${f.file_id}`}>{url ? <img src={url} alt={f.filename} className="h-24 w-36 object-cover" /> : <span className="h-24 w-36 inline-block" />}</button>
      {big && <div role="dialog" aria-modal="true" aria-label={f.filename} onClick={() => setBig(false)} className="fixed inset-0 z-[10000] bg-black/80 flex items-center justify-center p-6" data-testid="support-shot-viewer">
        <img src={url} alt={f.filename} className="max-h-full max-w-full rounded-lg" /><button type="button" onClick={() => setBig(false)} className="absolute top-4 right-4 h-10 px-4 rounded-md bg-white font-semibold" data-testid="support-shot-close">Close</button></div>}
    </>
  );
}

function TicketDetail({ id, onBack }) {
  const [t, setT] = useState(null);
  const [text, setText] = useState("");
  const load = () => api.get(`/support/tickets/${id}`).then((r) => setT(r.data));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!t) return <p className="text-ink-secondary">Loading ticket…</p>;
  const send = async () => { if (!text.trim()) return; await api.post(`/support/tickets/${id}/reply`, { text }, { silent: true }); toast.success("Reply sent"); setText(""); load(); };
  return (
    <div className="space-y-4" data-testid="support-detail">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-brand-700 font-semibold" data-testid="support-back"><ArrowLeft size={16} aria-hidden="true" />All tickets</button>
      <div className="rounded-2xl border border-border-subtle bg-surface p-6">
        <div className="flex flex-wrap items-center gap-3"><span className="font-mono font-semibold" data-testid="support-detail-number">{t.number}</span><Badge s={t.status} /><span className="text-[14px] text-ink-secondary">{t.category} · {t.priority} priority · {fmtDate(t.created_at)}</span></div>
        <h2 className="font-display font-semibold text-[22px] mt-2">{t.subject}</h2>
        <dl className="grid md:grid-cols-2 gap-4 mt-4 text-[15px]">{[["Where", t.area], ["What happened", t.description], ["Expected", t.expected], ["Steps", t.steps]].map(([k, val]) => <div key={k}><dt className="font-semibold">{k}</dt><dd className="whitespace-pre-wrap text-ink-secondary">{val}</dd></div>)}</dl>
        {t.files?.length > 0 && <div className="mt-4 flex flex-wrap gap-3" data-testid="support-shots">{t.files.map((f) => <Shot key={f.file_id} f={f} />)}</div>}
      </div>
      <div className="space-y-3">{t.messages.map((m, i) => (
        <div key={i} className={`rounded-xl p-4 border ${m.from_team ? "bg-brand-50 border-brand-200" : "bg-surface border-border-subtle"}`}><p className="text-[13px] font-semibold">{m.by} · {fmtDate(m.at)}</p><p className="mt-1 whitespace-pre-wrap">{m.text}</p></div>
      ))}</div>
      <div className="flex gap-2"><textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder="Add more detail or reply to the team" className="flex-1 rounded-md border border-border-strong p-3" data-testid="support-reply-text" />
        <button type="button" onClick={send} className="px-5 rounded-md bg-brand-800 text-white font-semibold" data-testid="support-reply-send">Send</button></div>
    </div>
  );
}

export default function SupportPage() {
  const [sp, setSp] = useSearchParams();
  const [meta, setMeta] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const view = sp.get("ticket") || sp.get("new");
  useEffect(() => { api.get("/support/meta").then((r) => setMeta(r.data)); }, []);
  useEffect(() => { api.get("/support/tickets", { params: { status, q } }).then((r) => setTickets(r.data.tickets)); }, [status, q, view]);
  return (
    <div className="space-y-6" data-testid="support-page">
      <header className="rounded-2xl bg-gradient-to-br from-[#0c4a6e] via-brand-800 to-brand-900 text-white p-6 md:p-8 flex flex-wrap items-center gap-4">
        <span className="w-12 h-12 rounded-xl bg-white/15 inline-flex items-center justify-center"><Lifebuoy size={26} weight="fill" aria-hidden="true" /></span>
        <div><h1 className="font-display font-bold text-[30px] leading-tight">Support</h1><p className="text-brand-100">Raise a ticket and follow every reply from the SafeBase team in one place.</p></div>
        {!sp.get("new") && <button type="button" onClick={() => setSp({ new: "1" })} className="ml-auto h-11 px-5 rounded-md bg-white text-brand-900 font-semibold inline-flex items-center gap-2" data-testid="support-new"><Plus size={16} aria-hidden="true" />New ticket</button>}
      </header>
      {sp.get("new") ? <NewTicket meta={meta} onDone={(id) => setSp({ ticket: id })} />
        : sp.get("ticket") ? <TicketDetail id={sp.get("ticket")} onBack={() => setSp({})} />
          : (
            <section className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4">
              <div className="flex flex-wrap gap-2">
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tickets" className="h-10 px-3 rounded-md border border-border-strong w-60" data-testid="support-search" />
                <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-10 px-3 rounded-md border border-border-strong" data-testid="support-status-filter"><option value="">Any status</option>{meta?.statuses.map((s) => <option key={s}>{s}</option>)}</select>
              </div>
              {!tickets.length ? <p className="py-10 text-center text-ink-secondary" data-testid="support-empty"><ChatsCircle size={28} className="mx-auto mb-2" aria-hidden="true" />No tickets yet. Raise one and we will reply here.</p> : (
                <ul className="divide-y divide-border-subtle" data-testid="support-list">{tickets.map((t) => (
                  <li key={t.ticket_id}><button type="button" onClick={() => setSp({ ticket: t.ticket_id })} className="w-full text-left grid md:grid-cols-[110px_1fr_140px_120px_110px] gap-2 py-3 px-2 rounded-md hover:bg-brand-50" data-testid={`support-ticket-${t.ticket_id}`}>
                    <span className="font-mono font-semibold">{t.number}</span><span className="truncate">{t.subject}</span><span className="text-[14px] text-ink-secondary">{t.category}</span><Badge s={t.status} /><span className="text-[14px] text-ink-secondary">{fmtDate(t.updated_at)}</span>
                  </button></li>))}</ul>
              )}
            </section>
          )}
    </div>
  );
}
