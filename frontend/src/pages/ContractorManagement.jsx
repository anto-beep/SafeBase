import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Copy, Plus } from "@phosphor-icons/react";
import api from "@/lib/api";
import PageHeader from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { notify, fmtDate } from "@/lib/notify";
import { Field, Tabs, errText, inputCls } from "@/lib/usePolicy";
import { DateInput } from "@/components/DateInput";
import { RecordHistoryLog, RecordHistoryButton } from "@/components/RecordHistory";

const ORG_TYPES = ["01 Fire and Explosion Prevention Systems", "02 Plumbing and Drainage", "03 Heating Ventilating and Air Conditioning", "04 Roofing and Guttering", "05 Electrical", "06 Security Systems", "07 Utilities", "08 Transportation", "09 Construction", "10 Consultants", "11 Equipment Suppliers and Fitters", "12 Glass", "13 IT", "14 Waste Management", "15 Landscaping", "16 Cleaning", "17 Labour Hire", "18 Demolition", "19 Scaffolding", "20 Painting"];
const STAGES = [["details", "Details"], ["prequal", "Prequal"], ["verification", "Verification"], ["activity", "Activity"]];
const PREQ = [["whs_policy", "Has a written WHS policy"], ["insurance_current", "Public liability and workers compensation insurance current"], ["licences_current", "Trade licences current for all workers"], ["incident_history", "No notifiable incidents in the last three years"], ["swms_provided", "SWMS provided for high risk work"]];
const COLORS = ["var(--brand)", "#16a34a", "#d97706", "#dc2626", "#0891b2"];
const EMPTY = { business_name: "", contact_email: "", mobile: "", address: "", abn: "", location: "", main_contact: "", internal_contact: "", org_types: [] };

function Section({ title, children }) {
  return <section className="surface-card p-6 space-y-4"><h2 className="font-display text-[22px] font-semibold text-brand-800">{title}</h2>{children}</section>;
}

function Record({ c, onSaved, onClose }) {
  const [f, setF] = useState({ ...EMPTY, ...(c || {}) });
  const [pq, setPq] = useState(c?.prequal || {});
  const [other, setOther] = useState("");
  const stage = c?.stage || "details";
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (next) => {
    try {
      if (!c) { const r = await api.post("/contractors", f); notify("saved", `${f.business_name} added`, "Next, complete the pre-qualification."); onSaved(r.data); return; }
      const r = await api.patch(`/contractors/${c.contractor_id}`, { ...f, prequal: pq, stage: next || stage }); notify("saved", "Contractor saved", "Required fields are complete."); onSaved(r.data);
    } catch (e) { notify("gap", "Not saved", errText(e)); }
  };
  const verify = async (decision) => {
    const note = decision === "rejected" ? window.prompt("Why is this contractor rejected?") : "";
    try { await api.post(`/contractors/${c.contractor_id}/verify`, { decision, note }); notify("saved", `Contractor ${decision}`, ""); onSaved({ ...c, stage: "activity" }); } catch (e) { notify("gap", "Not verified", errText(e)); }
  };
  const toggle = (t) => setF({ ...f, org_types: f.org_types.includes(t) ? f.org_types.filter((x) => x !== t) : [...f.org_types, t] });
  return (
    <div className="space-y-5" data-testid="contractor-record">
      <div className="rounded-xl bg-brand-800 text-white p-6 flex items-center"><div><p className="font-display text-[26px] font-semibold">{c ? c.business_name : "New Contractor Record"}</p><p className="text-[15px] text-brand-100">Contractor documents, pre-qualification and verification</p></div><button type="button" className="ml-auto text-[15px] font-semibold underline" onClick={onClose}>Back To List</button></div>
      <ol className="flex flex-wrap gap-3" data-testid="contractor-stages">{STAGES.map(([k, l], i) => <li key={k} className={`flex items-center gap-2 h-11 pl-2 pr-4 rounded-full border-2 text-[15px] font-semibold ${stage === k ? "border-brand-700 bg-brand-700 text-white" : "border-brand-200 bg-brand-50 text-brand-800"}`}><span className={`w-7 h-7 rounded-full inline-flex items-center justify-center ${stage === k ? "bg-white text-brand-800" : "bg-brand-700 text-white"}`}>{i + 1}</span>{l}</li>)}</ol>
      <Section title="Location"><Field label="Location" required><input className={inputCls} value={f.location} onChange={set("location")} placeholder="e.g. Sydney, North Shore" data-testid="ctr-location" /></Field></Section>
      <Section title="Contractor Company Information">
        <Field label="Contractor organisation" required><input className={inputCls} value={f.business_name} onChange={set("business_name")} data-testid="ctr-org" /></Field>
        <Field label="ABN" required><input className={inputCls} value={f.abn} onChange={set("abn")} /></Field>
        <div><p className="text-[15px] font-semibold">Type of organisation <span className="req-tag">Required</span></p>
          <div className="mt-2 flex flex-wrap gap-2">{[...ORG_TYPES, ...f.org_types.filter((t) => !ORG_TYPES.includes(t))].map((t) => <label key={t} className={`inline-flex items-center gap-2 h-10 px-3 rounded-md border text-[14.5px] cursor-pointer ${f.org_types.includes(t) ? "border-brand-600 bg-brand-50 text-brand-800 font-semibold" : "border-border-subtle"}`}><input type="checkbox" checked={f.org_types.includes(t)} onChange={() => toggle(t)} data-testid={`ctr-type-${t.slice(0, 2)}`} />{t}</label>)}</div>
          <div className="mt-3 flex gap-2 max-w-md"><input className={inputCls} placeholder="Other type, add your own" value={other} onChange={(e) => setOther(e.target.value)} data-testid="ctr-type-other" /><Button variant="outline" disabled={!other.trim()} onClick={() => { setF({ ...f, org_types: [...f.org_types, other.trim()] }); setOther(""); }} data-testid="ctr-type-add"><Plus size={16} className="mr-1" />Add</Button></div>
        </div>
      </Section>
      <Section title="Contractor Contact Details">
        <div className="grid md:grid-cols-2 gap-4">
          <Field label="Physical address"><input className={inputCls} value={f.address} onChange={set("address")} /></Field>
          <Field label="Mobile number" required><input className={inputCls} value={f.mobile} onChange={set("mobile")} data-testid="ctr-mobile" /></Field>
          <Field label="Email address" required><input className={inputCls} value={f.contact_email} onChange={set("contact_email")} data-testid="ctr-email" /></Field>
        </div>
      </Section>
      <Section title="Key Personnel">
        <p className="text-[15px] text-ink-secondary">If insurances expire, details change or a review is due, who should be notified?</p>
        <div className="grid md:grid-cols-2 gap-4">
          <Field label="Internal contact"><input className={inputCls} value={f.internal_contact} onChange={set("internal_contact")} /></Field>
          <Field label="Main contact person (contractor)" required><input className={inputCls} value={f.main_contact} onChange={set("main_contact")} data-testid="ctr-main-contact" /></Field>
        </div>
      </Section>
      {c && <Section title="Pre-qualification">
        {PREQ.map(([k, l]) => <div key={k} className="flex flex-wrap items-center gap-3 border-b border-border-subtle pb-3"><span className="text-[15px] font-medium flex-1">{l}<span className="req-tag">Required</span></span>{["Yes", "No", "Not applicable"].map((o) => <label key={o} className="inline-flex items-center gap-1.5 text-[14.5px]"><input type="radio" name={k} checked={pq[k] === o} onChange={() => setPq({ ...pq, [k]: o })} data-testid={`pq-${k}-${o[0]}`} />{o}</label>)}</div>)}
      </Section>}
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => save()} data-testid="ctr-save">{c ? "Save" : "Create Contractor"}</Button>
        {c && stage !== "verification" && stage !== "activity" && <Button variant="outline" onClick={() => save("verification")} data-testid="ctr-send-verify">Send For Verification</Button>}
        {c && stage === "verification" && <><Button onClick={() => verify("approved")} data-testid="ctr-approve">Approve</Button><Button variant="outline" onClick={() => verify("rejected")}>Reject</Button></>}
      </div>
      {c?.activity && <Section title="Activity">{c.activity.slice().reverse().map((a, i) => <p key={i} className="text-[15px]">{fmtDate(a.at)} · {a.what} · {a.by}</p>)}</Section>}
      {c?.contractor_id && <RecordHistoryLog id={c.contractor_id} />}
    </div>
  );
}

function Charts({ rows }) {
  const byStage = STAGES.map(([k, l]) => ({ label: l, value: rows.filter((r) => (r.stage || "details") === k).length }));
  const soon = rows.filter((r) => r.next_expiry && new Date(r.next_expiry) < new Date(Date.now() + 90 * 864e5)).length;
  const expired = rows.reduce((n, r) => n + (r.expired_count || 0), 0);
  return (
    <div className="grid md:grid-cols-3 gap-4 mb-6" data-testid="contractor-charts">
      <div className="sb-figure rounded-xl p-5"><p className="font-semibold text-[17px]">Contractors By Stage</p><div className="h-44 mt-2"><ResponsiveContainer><BarChart data={byStage}><XAxis dataKey="label" tick={{ fontSize: 13 }} /><YAxis allowDecimals={false} tick={{ fontSize: 13 }} /><Tooltip /><Bar dataKey="value" fill="var(--brand)" radius={[6, 6, 0, 0]} /></BarChart></ResponsiveContainer></div></div>
      <div className="sb-figure rounded-xl p-5"><p className="font-semibold text-[17px]">Documents Expiring in 90 Days</p><p className="mt-4 font-display text-[64px] leading-none text-brand-800" data-testid="ctr-expiring">{soon}</p><p className="mt-2 text-[15px] text-danger font-semibold">{expired} already expired</p></div>
      <div className="sb-figure rounded-xl p-5"><p className="font-semibold text-[17px]">Verification Outcome</p><div className="h-44"><ResponsiveContainer><PieChart><Pie data={[{ name: "Approved", value: rows.filter((r) => r.verification?.decision === "approved").length }, { name: "Awaiting", value: rows.filter((r) => !r.verification).length }, { name: "Rejected", value: rows.filter((r) => r.verification?.decision === "rejected").length }]} dataKey="value" innerRadius={40} outerRadius={70}>{COLORS.map((c, i) => <Cell key={i} fill={COLORS[[1, 2, 3][i] ?? 0]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer></div></div>
    </div>
  );
}

function Reviews({ rows, reload }) {
  const [f, setF] = useState({ contractor_id: "", rating: "", review_date: new Date().toISOString().slice(0, 10), next_review: "", comments: "" });
  const save = async () => { if (!f.contractor_id) return notify("gap", "Choose a contractor", "Pick the contractor this review is for before saving."); try { await api.post(`/contractors/${f.contractor_id}/reviews`, f); notify("saved", "Review recorded", ""); reload(); } catch (e) { notify("gap", "Not saved", errText(e)); } };
  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <Section title="New Contractor Review">
        <Field label="Contractor" required><select className={inputCls} value={f.contractor_id} onChange={(e) => setF({ ...f, contractor_id: e.target.value })} data-testid="rev-contractor"><option value="">Choose</option>{rows.map((r) => <option key={r.contractor_id} value={r.contractor_id}>{r.business_name}</option>)}</select></Field>
        <Field label="Performance rating (1 to 5)" required><select className={inputCls} value={f.rating} onChange={(e) => setF({ ...f, rating: e.target.value })} data-testid="rev-rating"><option value="">Choose</option>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select></Field>
        <div className="grid grid-cols-2 gap-3"><Field label="Review date" required><DateInput className={inputCls} value={f.review_date} onChange={(e) => setF({ ...f, review_date: e.target.value })} /></Field><Field label="Next review"><DateInput className={inputCls} value={f.next_review} onChange={(e) => setF({ ...f, next_review: e.target.value })} /></Field></div>
        <Field label="Comments" required><textarea rows={3} className={`${inputCls} h-auto py-2`} value={f.comments} onChange={(e) => setF({ ...f, comments: e.target.value })} data-testid="rev-comments" /></Field>
        <Button onClick={save} data-testid="rev-save">Save Review</Button>
      </Section>
      <ul className="space-y-3">{rows.flatMap((r) => (r.reviews || []).map((v, i) => <li key={`${r.contractor_id}-${i}`} className="surface-card p-4 text-[15px]"><p className="font-semibold">{r.business_name} · rated {v.rating} of 5</p><p>{v.comments}</p><p className="text-ink-secondary">{fmtDate(v.review_date)} by {v.by}</p></li>))}</ul>
    </div>
  );
}

export default function ContractorManagement() {
  const [sp, setSp] = useSearchParams();
  const tab = sp.get("tab") || "manager";
  const [rows, setRows] = useState([]);
  const [cur, setCur] = useState(null);
  const load = () => api.get("/contractors").then((r) => setRows(r.data.contractors));
  useEffect(() => { load(); }, []);
  const copy = (t) => navigator.clipboard?.writeText(t).then(() => notify("saved", "Portal link copied", t));
  return (
    <div data-testid="contractor-management-page">
      <PageHeader title="Contractor Management" context="Every contractor, their documents, pre-qualification, verification and performance reviews in one place." />
      <Tabs value={tab} onChange={(t) => { setCur(null); setSp({ tab: t }); }} testid="ctr-tabs" tabs={[["manager", "Contractor Manager"], ["documents", "Contractor Documents"], ["review", "Contractor Review"]]} />
      {tab === "manager" && (cur ? <Record c={cur === "new" ? null : cur} onClose={() => { setCur(null); load(); }} onSaved={(c) => { setCur(c); load(); }} /> : <>
        <Charts rows={rows} />
        <div className="flex justify-end mb-3"><Button onClick={() => setCur("new")} data-testid="ctr-new"><Plus size={16} className="mr-1" />Add Contractor</Button></div>
        <div className="surface-card overflow-x-auto"><table className="w-full text-[15px]"><thead className="bg-brand-50 text-left"><tr>{["Contractor", "Location", "Stage", "People", "Next expiry", ""].map((h) => <th key={h} className="px-4 py-3 font-semibold text-brand-800">{h}</th>)}</tr></thead>
          <tbody>{rows.map((r) => <tr key={r.contractor_id} className="border-t border-border-subtle hover:bg-brand-50/40 cursor-pointer" onClick={() => setCur(r)} data-testid={`ctr-row-${r.contractor_id}`}><td className="px-4 py-3 font-semibold">{r.business_name}</td><td className="px-4 py-3">{r.location || "Not set"}</td><td className="px-4 py-3 capitalize">{r.stage || "details"}</td><td className="px-4 py-3">{r.people.length}</td><td className="px-4 py-3">{r.next_expiry ? fmtDate(r.next_expiry) : "None"}</td><td className="px-4 py-3"><button type="button" className="text-brand-700 font-semibold inline-flex items-center gap-1" onClick={(e) => { e.stopPropagation(); copy(r.link); }}><Copy size={16} />Portal</button></td></tr>)}</tbody></table>
          {rows.length === 0 && <p className="p-5 text-ink-secondary">No contractors yet.</p>}</div>
      </>)}
      {tab === "documents" && <div className="space-y-3" data-testid="ctr-documents">{rows.map((r) => <Section key={r.contractor_id} title={r.business_name}>{r.documents.length === 0 ? <p className="text-ink-secondary">No documents uploaded. Share the portal link so they upload their own.</p> : r.documents.map((d) => <p key={d.document_id} className={`text-[15px] ${d.expiry_date < new Date().toISOString().slice(0, 10) ? "text-danger font-semibold" : ""}`}>{d.doc_type} · {d.insurer || "Insurer not set"} · expires {fmtDate(d.expiry_date)}</p>)}</Section>)}</div>}
      {tab === "review" && <Reviews rows={rows} reload={load} />}
    </div>
  );
}
