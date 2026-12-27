import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import axios from "axios";
import { ShieldCheck, CheckCircle, XCircle, Copy, Clock } from "@phosphor-icons/react";
import { toast } from "sonner";
import api from "@/lib/api";
import { Field, showValue, fmtDateTime } from "@/components/forms/FormFields";
import { titleCase } from "@/lib/titleCase";
import Attachments from "@/components/Attachments";

const PUB = `${process.env.REACT_APP_BACKEND_URL}/api/public`;

export function PublicIncidentForm() {
  const { token } = useParams();
  const [meta, setMeta] = useState(null);
  const [data, setData] = useState({});
  const [err, setErr] = useState("");
  const [done, setDone] = useState(null);
  const [files, setFiles] = useState([]);
  const [up, setUp] = useState(0);
  const addFiles = async (list) => {
    for (const f of Array.from(list || [])) {
      const fd = new FormData(); fd.append("file", f);
      try {
        const r = await axios.post(`${PUB}/incident-files/${token}`, fd, { onUploadProgress: (e) => setUp(Math.round((e.loaded * 100) / (e.total || 1))) });
        setFiles((x) => [...x, r.data]);
      } catch (x) { toast.error(x.response?.data?.detail || `${f.name} could not be uploaded`); }
      setUp(0);
    }
  };
  useEffect(() => { axios.get(`${PUB}/incident-form/${token}`).then((r) => setMeta(r.data)).catch(() => setErr("This incident reporting link is not valid.")); }, [token]);
  const submit = async (e) => {
    e.preventDefault();
    try { const r = await axios.post(`${PUB}/incidents/${token}`, { data, file_ids: files.map((f) => f.file_id) }); setDone(r.data.number); }
    catch (x) { toast.error(x.response?.data?.detail || "Your report could not be sent"); }
  };
  if (err) return <main className="min-h-screen flex items-center justify-center p-6"><p className="text-danger font-semibold" data-testid="public-incident-invalid">{err}</p></main>;
  if (!meta) return <main className="min-h-screen flex items-center justify-center">Loading…</main>;
  return (
    <main className="min-h-screen bg-surface-sunken py-10 px-4" data-testid="public-incident-page">
      <div className="max-w-3xl mx-auto rounded-2xl bg-surface border border-border-subtle shadow-sm overflow-hidden">
        <header className="bg-[#1e1b4b] text-white p-6 flex items-center gap-3"><ShieldCheck size={28} weight="fill" aria-hidden="true" /><div><h1 className="font-display font-bold text-[26px]">Report an incident</h1><p className="text-brand-100">to {meta.organisation}. You do not need an account.</p></div></header>
        {done ? (
          <div className="p-8 text-center" data-testid="public-incident-done"><CheckCircle size={48} weight="fill" className="text-success mx-auto" aria-hidden="true" /><h2 className="mt-3 font-display text-[22px] font-semibold">Thank you. Your report {done} was sent.</h2><p className="text-ink-secondary mt-1">The safety manager will review it.</p></div>
        ) : (
          <form onSubmit={submit} noValidate className="p-6 md:p-8 space-y-6">
            {meta.form.sections.map((s) => (
              <section key={s.key} className="space-y-4"><h2 className="font-display font-semibold text-[20px]">{s.label}</h2>
                {s.fields.filter((f) => f.type !== "files" && !f.hidden).map((f) => <Field key={f.key} f={f} data={data} set={setData} people={[]} me={{}} />)}</section>))}
            <section className="space-y-2" data-testid="public-incident-files">
              <h2 className="font-display font-semibold text-[20px]">Photos or files</h2>
              <p className="text-[14px] text-ink-secondary">Optional. Photos, videos or PDF files up to 15 MB each.</p>
              <label className="inline-flex h-11 px-4 items-center rounded-md border-2 border-dashed border-border-strong font-semibold cursor-pointer">
                Choose files<input type="file" multiple accept="image/*,video/*,application/pdf" className="sr-only" onChange={(e) => addFiles(e.target.files)} data-testid="public-incident-file-input" /></label>
              {up > 0 && <p className="text-[13px]" role="status" data-testid="public-incident-upload-progress">Uploading {up}%</p>}
              {files.length > 0 && <ul className="space-y-1">{files.map((f) => <li key={f.file_id} className="flex items-center gap-2 text-[14px]" data-testid={`public-file-${f.file_id}`}>{f.filename}<button type="button" onClick={() => setFiles(files.filter((x) => x.file_id !== f.file_id))} className="underline text-[13px]">Remove</button></li>)}</ul>}
            </section>
            <button type="submit" className="h-12 px-6 rounded-md bg-brand-800 text-white font-semibold" data-testid="public-incident-submit">Send report</button>
          </form>
        )}
      </div>
    </main>
  );
}

function Review({ rec, onDone }) {
  const [reason, setReason] = useState("");
  const act = async (decision) => {
    try { const r = await api.post(`/public-incidents/${rec.public_id}/review`, { decision, reason }, { silent: true }); toast.success(decision === "approve" ? `Approved and added to Incidents as ${r.data.incident_id}` : "Rejected and kept in the register"); onDone(); }
    catch (e) { toast.error(e.response?.data?.detail || "Could not save the review"); }
  };
  return (
    <div className="flex flex-wrap gap-2 mt-3">
      <button type="button" onClick={() => act("approve")} className="h-10 px-4 rounded-md bg-success text-white font-semibold inline-flex items-center gap-1" data-testid={`pub-approve-${rec.public_id}`}><CheckCircle size={16} aria-hidden="true" />Approve</button>
      <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason, needed to reject" className="h-10 px-3 rounded-md border border-border-strong flex-1 min-w-[200px]" data-testid={`pub-reason-${rec.public_id}`} />
      <button type="button" onClick={() => act("reject")} className="h-10 px-4 rounded-md border-2 border-danger text-danger font-semibold inline-flex items-center gap-1" data-testid={`pub-reject-${rec.public_id}`}><XCircle size={16} aria-hidden="true" />Reject</button>
    </div>
  );
}

export default function PublicIncidentsPage() {
  const [rows, setRows] = useState([]);
  const [status, setStatus] = useState("");
  const [link, setLink] = useState("");
  const load = () => api.get("/public-incidents", { params: { status } }).then((r) => setRows(r.data.incidents));
  useEffect(() => { load(); }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { api.get("/public-incidents/link").then((r) => setLink(`${window.location.origin}${r.data.path}`)); }, []);
  return (
    <div className="space-y-5" data-testid="public-incidents-page">
      <header><h1 className="font-display font-bold text-[30px]">Public incidents</h1><p className="text-ink-secondary">Reports from people without a SafeBase login. Approving one adds it to Incidents; every report stays here for your records.</p></header>
      <div className="rounded-xl border border-border-subtle bg-surface p-4 flex flex-wrap items-center gap-3"><span className="font-semibold">Public reporting link</span><code className="text-[13px] bg-surface-sunken px-2 py-1 rounded break-all" data-testid="public-incident-link">{link}</code>
        <button type="button" onClick={() => { navigator.clipboard?.writeText(link); toast.success("Link copied"); }} className="h-9 px-3 rounded-md border border-border-strong font-semibold inline-flex items-center gap-1" data-testid="public-incident-copy"><Copy size={14} aria-hidden="true" />Copy</button></div>
      <div className="flex gap-2">{[["", "All"], ["pending", "Pending"], ["approved", "Approved"], ["rejected", "Rejected"]].map(([k, l]) => <button key={k} type="button" onClick={() => setStatus(k)} aria-pressed={status === k} className={`h-9 px-3 rounded-full text-[14px] ${status === k ? "bg-brand-800 text-white font-semibold" : "border border-border-strong"}`} data-testid={`pub-filter-${k || "all"}`}>{l}</button>)}</div>
      <ul className="space-y-3">{rows.map((r) => (
        <li key={r.public_id} className="rounded-xl border border-border-subtle bg-surface p-5" data-testid={`pub-row-${r.public_id}`}>
          <div className="flex flex-wrap items-center gap-2"><span className="font-mono font-semibold">{r.number}</span>
            <span className="inline-flex items-center gap-1 h-6 px-2 rounded-full border-2 text-[12px] font-semibold">{r.status === "pending" ? <Clock size={12} aria-hidden="true" /> : r.status === "approved" ? <CheckCircle size={12} aria-hidden="true" /> : <XCircle size={12} aria-hidden="true" />}{titleCase(r.status)}</span>
            <span className="text-[13px] text-ink-secondary">{fmtDateTime(r.created_at)}</span></div>
          <p className="mt-2 font-semibold">{r.data.description}</p>
          <p className="text-[14px] text-ink-secondary">{r.data.reporter_name} ({showValue(r.data.reporter_type)}) · {r.data.date} {r.data.time} · {r.data.location}</p>
          {r.reason && <p className="text-[14px] mt-1">Reason: {r.reason}</p>}
          {r.data.files?.length > 0 && <div className="mt-3"><Attachments recordType="public_incident" recordId={r.public_id} label="Photos and files from the reporter" testid={`pub-files-${r.public_id}`} /></div>}
          {r.status === "pending" && <Review rec={r} onDone={load} />}
        </li>))}</ul>
      {!rows.length && <p className="text-center text-ink-secondary py-10" data-testid="pub-empty">No public incidents yet.</p>}
    </div>
  );
}
