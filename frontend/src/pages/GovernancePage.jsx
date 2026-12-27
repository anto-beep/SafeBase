import { fieldOptions } from "@/lib/fieldOptions";
import { useEffect, useState } from "react";
import { isRequired } from "@/lib/fieldRules";
import PersonField, { isPersonKey } from "@/components/PersonField";
import { Link, useParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Printer, SealCheck, WarningCircle } from "@phosphor-icons/react";
import api from "@/lib/api";
import PageHeader from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { notify, fmtDate } from "@/lib/notify";
import { Field, errText, inputCls } from "@/lib/usePolicy";
import { DateInput } from "@/components/DateInput";
import OtherSelect from "@/components/OtherSelect";
import { SiteInput } from "@/components/SiteInput";
import { RecordHistoryButton } from "@/components/RecordHistory";

const fail = (t) => (e) => notify("gap", t, errText(e));
const EM = <span className="text-ink-muted" aria-label="No data">—</span>;
const SERIES = ["#0369a1", "#047857", "#c2410c", "#be185d", "#3f6212", "#7c3aed"];

function useGet(url) {
  const [d, setD] = useState(null);
  const load = () => api.get(url).then((r) => setD(r.data)).catch(() => setD([]));
  useEffect(() => { load(); }, [url]); // eslint-disable-line react-hooks/exhaustive-deps
  return [d, load];
}

function Card({ title, children, testid, right }) {
  return (
    <section className="surface-card p-6 space-y-4" data-testid={testid}>
      <div className="flex items-center justify-between gap-3"><h2 className="font-display text-[20px] font-semibold text-brand-800">{title}</h2>{right}</div>
      {children}
    </section>
  );
}

function Stat({ label, value, testid }) {
  return <div className="rounded-xl border border-border-subtle bg-surface p-5" data-testid={testid}><p className="text-[14px] font-medium text-ink-secondary">{label}</p><p className="mt-2 font-mono text-[32px] leading-none text-ink">{value ?? EM}</p></div>;
}

// Generic register: form from field list + table.
function Register({ path, fields, columns, title, testid, extra }) {
  const blank = Object.fromEntries(fields.map((f) => [f.key, ""]));
  const [f, setF] = useState(blank);
  const [rows, load] = useGet(`/gov/reg/${path}`);
  const save = async () => {
    const miss = fields.filter((x) => isRequired(x) && !String(f[x.key] || "").trim()).map((x) => x.label);
    if (miss.length) return notify("gap", "Complete the required fields", miss.join(", "));
    try { await api.post(`/gov/reg/${path}`, f); notify("saved", "Saved", ""); setF(blank); load(); } catch (e) { fail("Not saved")(e); }
  };
  return (
    <Card title={title} testid={testid}>
      <div className="grid md:grid-cols-2 gap-3">
        {fields.map((x) => (
          <Field key={x.key} label={x.label} required={isRequired(x)}>
            {x.type === "date" ? <DateInput value={f[x.key]} onChange={(e) => setF({ ...f, [x.key]: e.target.value })} data-testid={`${testid}-${x.key}`} />
              : x.options ? <OtherSelect value={f[x.key]} onChange={(v) => setF({ ...f, [x.key]: v })} options={x.options} testId={`${testid}-${x.key}`} />
                : /^(site_name|site|location|store)$/.test(x.key) ? <SiteInput value={f[x.key]} onChange={(v) => setF({ ...f, [x.key]: v })} testId={`${testid}-${x.key}`} className={inputCls} />
                : isPersonKey(x.key) || x.person ? <PersonField value={f[x.key]} onChange={(v) => setF({ ...f, [x.key]: v })} testId={`${testid}-${x.key}`} />
                : fieldOptions(x.key, x.type) ? <OtherSelect value={f[x.key]} onChange={(v) => setF({ ...f, [x.key]: v })} options={fieldOptions(x.key, x.type)} testId={`${testid}-${x.key}`} />
                  : <input className={inputCls} required={isRequired(x)} value={f[x.key]} onChange={(e) => setF({ ...f, [x.key]: e.target.value })} data-testid={`${testid}-${x.key}`} />}
          </Field>
        ))}
      </div>
      <Button onClick={save} data-testid={`${testid}-save`}>Save</Button>
      <div className="overflow-x-auto">
        <table className="w-full text-[15px]">
          <thead><tr className="text-left text-ink-secondary border-b border-border-subtle">{columns.map(([, l]) => <th key={l} className="py-2 pr-4 font-semibold">{l}</th>)}{extra && <th className="py-2 font-semibold">Status</th>}<th className="py-2 font-semibold">History</th></tr></thead>
          <tbody>
            {(rows || []).map((r) => <tr key={r.id} className="border-b border-border-subtle" data-testid={`${testid}-row-${r.id}`}>{columns.map(([k]) => <td key={k} className="py-2.5 pr-4">{/date/.test(k) ? fmtDate(r[k]) : r[k] || EM}</td>)}{extra && <td className="py-2.5">{extra(r)}</td>}<td className="py-2.5"><RecordHistoryButton type="any" id={r.id} /></td></tr>)}
            {rows && !rows.length && <tr><td colSpan={columns.length + 1} className="py-6 text-ink-muted">Nothing recorded yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function Psychosocial() {
  const [meta] = useGet("/gov/psy/hazards");
  const [surveys, load] = useGet("/gov/psy/surveys");
  const [trend] = useGet("/gov/psy/trend");
  const [res, setRes] = useState(null);
  const [nf, setNf] = useState({ title: "", period: "", work_groups: "", close_date: "" });
  const [ans, setAns] = useState({ sid: "", work_group: "", scores: {} });
  const create = () => api.post("/gov/psy/surveys", { ...nf, work_groups: nf.work_groups.split(",") }).then(() => { notify("saved", "Survey opened", ""); setNf({ title: "", period: "", work_groups: "", close_date: "" }); load(); }).catch(fail("Not saved"));
  const respond = () => api.post(`/gov/psy/surveys/${ans.sid}/respond`, ans).then(() => { notify("saved", "Thank you", "Your answers are stored without your name."); setAns({ sid: "", work_group: "", scores: {} }); load(); }).catch(fail("Not sent"));
  const survey = (surveys || []).find((s) => s.survey_id === ans.sid);
  const groups = [...new Set((trend || []).map((p) => p.work_group))];
  const periods = [...new Set((trend || []).map((p) => p.period))].map((period) => ({ period, ...Object.fromEntries((trend || []).filter((p) => p.period === period).map((p) => [p.work_group, p.exposure])) }));
  return (
    <div className="space-y-6">
      <div className="rounded-xl bg-brand-50 border border-brand-100 p-4 text-[15px] text-brand-900" data-testid="psy-suppression-note">Results for a work group with fewer than {meta?.suppression_threshold || 5} responses are never shown. Nobody, including the account owner, can lower that number or open an individual answer.</div>
      <Card title="Exposure trend by work group" testid="psy-trend">
        {periods.length ? (
          <div className="h-64"><ResponsiveContainer><LineChart data={periods}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="period" /><YAxis domain={[1, 5]} /><Tooltip /><Legend />{groups.map((g, i) => <Line key={g} dataKey={g} stroke={SERIES[i % SERIES.length]} strokeWidth={2} />)}</LineChart></ResponsiveContainer></div>
        ) : <p className="text-ink-muted">A trend appears once a work group has at least five responses.</p>}
      </Card>
      <div className="grid lg:grid-cols-2 gap-6">
        <Card title="Open a survey" testid="psy-new">
          <Field label="Survey title" required><input className={inputCls} value={nf.title} onChange={(e) => setNf({ ...nf, title: e.target.value })} data-testid="psy-new-title" /></Field>
          <Field label="Period" required><input className={inputCls} placeholder="For example Q1 2027" value={nf.period} onChange={(e) => setNf({ ...nf, period: e.target.value })} data-testid="psy-new-period" /></Field>
          <Field label="Close date" required hint="Everyone gets an email when the survey opens, and a reminder two days before it closes."><DateInput value={nf.close_date} onChange={(e) => setNf({ ...nf, close_date: e.target.value })} data-testid="psy-new-close" /></Field>
          <Field label="Work groups, separated by commas" required><input className={inputCls} value={nf.work_groups} onChange={(e) => setNf({ ...nf, work_groups: e.target.value })} data-testid="psy-new-groups" /></Field>
          <Button onClick={create} data-testid="psy-new-save">Open survey</Button>
        </Card>
        <Card title="Answer a survey" testid="psy-answer">
          <Field label="Survey" required><select className={inputCls} value={ans.sid} onChange={(e) => setAns({ ...ans, sid: e.target.value, work_group: "" })} data-testid="psy-answer-survey"><option value="">Choose</option>{(surveys || []).map((s) => <option key={s.survey_id} value={s.survey_id}>{s.title} ({s.period})</option>)}</select></Field>
          {survey && <>
            <Field label="Your work group" required><select className={inputCls} value={ans.work_group} onChange={(e) => setAns({ ...ans, work_group: e.target.value })} data-testid="psy-answer-group"><option value="">Choose</option>{survey.work_groups.map((g) => <option key={g}>{g}</option>)}</select></Field>
            <p className="text-[14px] text-ink-secondary">Rate each from 1, not a problem, to 5, a serious problem.</p>
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">{(meta?.hazards || []).map((h, i) => (
              <div key={h} className="flex items-center justify-between gap-3"><span className="text-[15px]">{h}</span>
                <div className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" onClick={() => setAns({ ...ans, scores: { ...ans.scores, [h]: n } })} className={`h-9 w-9 rounded-md border text-[14px] font-semibold ${ans.scores[h] === n ? "bg-brand text-ink-inverse border-brand" : "border-border-subtle"}`} data-testid={`psy-score-${i}-${n}`}>{n}</button>)}</div></div>
            ))}</div>
            <Button onClick={respond} data-testid="psy-answer-send">Send answers</Button>
          </>}
        </Card>
      </div>
      <Card title="Surveys" testid="psy-surveys">
        <ul className="divide-y divide-border-subtle">{(surveys || []).map((s) => <li key={s.survey_id} className="py-3 flex items-center gap-3"><span className="font-semibold">{s.title}</span><span className="text-ink-secondary">{s.period} · {s.responses} responses · {s.status === "open" ? `closes ${fmtDate(s.close_date)}` : "closed"}{s.reminders?.length ? ` · last reminder ${fmtDate(s.reminders[s.reminders.length - 1].at)}, ${s.reminders[s.reminders.length - 1].sent} of ${s.reminders[s.reminders.length - 1].attempted ?? "?"} emails delivered` : ""}</span>{s.status === "open" && <Button variant="outline" className="ml-auto" onClick={() => api.post(`/gov/psy/surveys/${s.survey_id}/remind`).then(() => { notify("saved", "Reminder sent", "Everyone in the account with an email address has been reminded."); setTimeout(load, 2500); }).catch(fail("Not sent"))} data-testid={`psy-remind-${s.survey_id}`}>Send Reminder Now</Button>}<Button variant="outline" className={s.status === "open" ? "" : "ml-auto"} onClick={() => api.get(`/gov/psy/surveys/${s.survey_id}/results`).then((r) => setRes(r.data)).catch(fail("Not available"))} data-testid={`psy-results-${s.survey_id}`}>See results</Button></li>)}</ul>
        {res && <div className="space-y-3" data-testid="psy-results">{res.groups.map((g) => (
          <div key={g.work_group} className="rounded-lg border border-border-subtle p-4"><p className="font-semibold">{g.work_group}</p>
            {g.suppressed ? <p className="text-ink-secondary mt-1" data-testid="psy-suppressed">Not shown. Fewer than {res.suppression_threshold} responses, so an individual could be identified.</p>
              : <div className="h-72 mt-2"><ResponsiveContainer><BarChart data={Object.entries(g.scores).map(([k, v]) => ({ k, v }))} layout="vertical" margin={{ left: 160 }}><XAxis type="number" domain={[0, 5]} /><YAxis type="category" dataKey="k" width={160} tick={{ fontSize: 13 }} /><Tooltip /><Bar dataKey="v" name="Average" fill="#0369a1" /></BarChart></ResponsiveContainer></div>}
          </div>))}</div>}
      </Card>
      <Register path="psy-consultations" title="Consultation record" testid="psy-consult" fields={[{ key: "topic", label: "What was consulted on", required: true }, { key: "who", label: "Who was consulted", required: true }, { key: "date", label: "Date", required: true, type: "date" }, { key: "what_they_said", label: "What they said", required: true }, { key: "what_changed", label: "What changed" }]} columns={[["date", "Date"], ["topic", "Topic"], ["who", "Who"], ["what_changed", "What changed"]]} />
      <Register path="psy-controls" title="Controls against the hierarchy" testid="psy-control" fields={[{ key: "hazard", label: "Psychosocial hazard", required: true, options: meta?.hazards || [] }, { key: "work_design_change", label: "Change to work design", required: true }, { key: "owner", label: "Control owner", required: true }, { key: "review_date", label: "Review date", type: "date" }]} columns={[["hazard", "Hazard"], ["work_design_change", "Change to work design"], ["owner", "Owner"], ["review_date", "Review date"]]} />
    </div>
  );
}

function PackEmail({ pack }) {
  const [to, setTo] = useState(pack.sent_to || "");
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const send = () => { setBusy(true); api.post(`/gov/packs/${pack.pack_id}/email`, { to }).then((r) => {
    setLink(r.data.link);
    if (r.data.email?.sent === false) notify("error", "The email did not send", "Copy the download link shown and send it to the inspector yourself.");
    else notify("saved", `Pack emailed to ${r.data.to}`, "The download link works for 30 days.");
  }).catch(fail("Not sent")).finally(() => setBusy(false)); };
  return (
    <span className="inline-flex gap-2" data-no-draft="1">
      <input className={`${inputCls} w-64`} type="email" placeholder="Inspector's email" value={to} onChange={(e) => setTo(e.target.value)} data-testid="pack-email-to" />
      <Button onClick={send} disabled={busy || !to.trim()} data-testid="pack-email-send">{busy ? "Sending…" : "Email Sealed Pack"}</Button>
      {link && <span className="inline-flex items-center gap-2 text-[13px]" data-testid="pack-email-link"><a href={link} target="_blank" rel="noreferrer" className="underline break-all max-w-xs">{link}</a>
        <Button variant="outline" onClick={() => navigator.clipboard?.writeText(link).then(() => notify("saved", "Link copied", "")).catch(() => {})} data-testid="pack-email-copy">Copy Link</Button></span>}
    </span>
  );
}

function EvidencePacks() {
  const [defs] = useGet("/gov/packs/definitions");
  const [packs, load] = useGet("/gov/packs");
  const [f, setF] = useState({ pack: new URLSearchParams(window.location.search).get("pack") || "", date_from: "", date_to: "", audience: "", sent_to: "" });
  const [view, setView] = useState(null);
  const make = () => api.post("/gov/packs", f).then((r) => { setView(r.data); load(); notify("saved", "Pack generated and sealed", ""); }).catch(fail("Not generated"));
  const download = (p, kind) => api.get(`/gov/packs/${p.pack_id}/${kind}`, { responseType: "blob" }).then((r) => {
    const a = document.createElement("a"); a.href = URL.createObjectURL(r.data); a.download = `${p.pack}-${p.date_from}-${p.date_to}.${kind}`; a.click(); URL.revokeObjectURL(a.href);
  }).catch(fail("Download failed"));
  return (
    <div className="space-y-6">
      <Card title="Generate a pack" testid="pack-new">
        <div className="grid md:grid-cols-2 gap-3">
          <Field label="Pack" required><Select value={f.pack || undefined} onValueChange={(v) => setF({ ...f, pack: v })}><SelectTrigger className="h-11 rounded-md border-border-strong" data-testid="pack-type"><SelectValue placeholder="Choose" /></SelectTrigger><SelectContent>{(defs || []).map((d) => <SelectItem key={d.key} value={d.key} data-testid={`pack-type-${d.key}`}>{d.label}</SelectItem>)}</SelectContent></Select></Field>
          <Field label="Who it is for" required><input className={inputCls} value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })} data-testid="pack-audience" /></Field>
          <Field label="From date" required><DateInput value={f.date_from} onChange={(e) => setF({ ...f, date_from: e.target.value })} data-testid="pack-from" /></Field>
          <Field label="To date" required><DateInput value={f.date_to} onChange={(e) => setF({ ...f, date_to: e.target.value })} data-testid="pack-to" /></Field>
          <Field label="Site (leave blank for the whole account)" optional><SiteInput value={f.site || ""} onChange={(v) => setF({ ...f, site: v })} testId="pack-site" className={inputCls} /></Field>
          <Field label="Sent to (email)" optional><input className={inputCls} value={f.sent_to} onChange={(e) => setF({ ...f, sent_to: e.target.value })} data-testid="pack-sent-to" /></Field>
        </div>
        <Button onClick={make} data-testid="pack-generate">Generate and seal</Button>
      </Card>
      {view && (
        <article data-print-root className="surface-card p-8 print:shadow-none print:border-0 print:p-0 print:pt-[22mm] print:pb-[16mm]" data-testid="pack-view">
          <div className="hidden print:flex fixed top-0 left-0 right-0 h-[16mm] items-center justify-between border-b-2 border-brand-700 bg-white px-1" data-testid="pack-print-header">
            <span className="flex items-center gap-3">{view.logo_url && <img src={view.logo_url} alt="" className="h-9" />}<span className="font-display font-semibold text-[15px]">{view.business_name || "SafeBase"}</span></span>
            <span className="text-[13px] font-semibold text-brand-800">{view.label} · {fmtDate(view.date_from)} to {fmtDate(view.date_to)}</span>
          </div>
          <div className="hidden print:flex fixed bottom-0 left-0 right-0 h-[10mm] items-center justify-between border-t border-border-subtle bg-white px-1 text-[12px] text-ink-secondary" data-testid="pack-print-footer">
            <span>Sealed {view.seal} · Generated {fmtDate(view.generated_at)} by {view.generated_by}</span><span>Prepared with SafeBase</span>
          </div>
          <div className="flex items-start justify-between gap-4 border-b border-border-subtle pb-4">
            <div>{view.logo_url ? <img src={view.logo_url} alt={`${view.business_name} logo`} className="h-12 mb-2" /> : <p className="font-display text-[22px] font-semibold">{view.business_name || "Your business"}</p>}
              <h2 className="font-display text-[24px] font-semibold">{view.label}</h2>
              <p className="text-ink-secondary">For {view.audience} · {fmtDate(view.date_from)} to {fmtDate(view.date_to)} · {view.scope_label || "Whole account"}</p></div>
            <div className="flex flex-wrap gap-2 print:hidden">
              <Button onClick={() => download(view, "pdf")} data-testid="pack-download-pdf">Download Indexed PDF</Button>
              <Button variant="outline" onClick={() => download(view, "zip")} data-testid="pack-download-zip">Download ZIP of Records</Button>
              <PackEmail pack={view} />
              <Button variant="outline" onClick={() => window.print()} data-testid="pack-print"><Printer size={18} />Print at A4</Button>
            </div>
          </div>
          <ol className="mt-4 space-y-3">{view.sections.map((s, i) => (
            <li key={s.section} className="break-inside-avoid rounded-lg border border-border-subtle p-4 flex items-start gap-3" data-testid={`pack-section-${i}`}>
              {s.missing ? <WarningCircle size={22} weight="fill" className="text-warning shrink-0" /> : <SealCheck size={22} weight="fill" className="text-success shrink-0" />}
              <div><p className="font-semibold">{i + 1}. {s.section}</p><p className={s.missing ? "text-warning font-medium" : "text-ink-secondary"}>{s.note}</p></div>
            </li>))}</ol>
          <p className="mt-6 text-[14px] text-ink-secondary">Generated by {view.generated_by} on {fmtDate(view.generated_at)}{view.sent_to ? `, sent to ${view.sent_to}` : ""}. Seal {view.seal}.</p>
        </article>
      )}
      <Card title="Packs generated" testid="pack-list">
        <ul className="divide-y divide-border-subtle">{(packs || []).map((p) => <li key={p.pack_id} className="py-3 flex flex-wrap items-center gap-3"><span className="font-semibold">{p.label}</span><span className="text-ink-secondary">{p.audience} · {fmtDate(p.generated_at)} · {p.sections.filter((s) => s.missing).length} sections with no evidence</span><Button variant="outline" className="ml-auto" onClick={() => setView(p)} data-testid={`pack-open-${p.pack_id}`}>Open</Button><Button variant="outline" onClick={() => download(p, "pdf")} data-testid={`pack-pdf-${p.pack_id}`}>PDF</Button></li>)}
          {packs && !packs.length && <li className="py-4 text-ink-muted">No packs yet.</li>}</ul>
      </Card>
    </div>
  );
}

function LawFlag({ c, x, onDone }) {
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);
  const save = () => api.post(`/gov/law-changes/${c.change_id}/flags/${x.kind}/${x.record_id}/review`, { note }).then(() => { notify("saved", "Review recorded", `${x.label} checked against this change.`); onDone(); }).catch(fail("Not saved"));
  return (
    <li className="py-2.5" data-testid={`law-flag-${c.change_id}-${x.record_id}`}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-[12px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">{x.kind === "risk" ? "Risk" : "Document"}</span>
        <Link to={x.path} className="flex-1 min-w-[200px] font-semibold hover:underline">{x.label}</Link>
        <span className="text-[13px] text-ink-secondary">Last updated {fmtDate(x.last_updated)}</span>
        {!open && <Button variant="outline" onClick={() => setOpen(true)} data-testid={`law-flag-review-${c.change_id}-${x.record_id}`}>Record Review</Button>}
      </div>
      {open && <div className="mt-2 flex flex-wrap items-end gap-2" data-no-draft="1">
        <label className="flex-1 min-w-[240px] text-[13px] font-semibold">What you checked or changed<span className="req-tag">Required</span>
          <input className={`${inputCls} mt-1 font-normal`} value={note} onChange={(e) => setNote(e.target.value)} data-testid={`law-flag-note-${c.change_id}-${x.record_id}`} /></label>
        <Button onClick={save} data-testid={`law-flag-save-${c.change_id}-${x.record_id}`}>Save Review</Button>
        <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
      </div>}
    </li>
  );
}

function LawFlags({ c, onDone }) {
  return (
    <div className="mt-4 rounded-lg border-2 border-amber-300 bg-amber-50/60 p-4" data-testid={`law-flags-${c.change_id}`}>
      <p className="font-semibold text-[15px]">{c.flagged.length} of your records {c.flagged.length === 1 ? "was" : "were"} last updated before this change and may need review</p>
      <ul className="mt-1 divide-y divide-amber-200">{c.flagged.map((x) => <LawFlag key={`${x.kind}-${x.record_id}`} c={c} x={x} onDone={onDone} />)}</ul>
    </div>
  );
}

function LawChanges() {
  const [rows, load] = useGet("/gov/law-changes");
  return (
    <div className="space-y-4" data-testid="law-changes">
      {(rows || []).map((c) => (
        <article key={c.change_id} className={`surface-card p-6 border-l-4 ${c.applies_to_you ? "border-l-brand-600" : "border-l-border-strong"}`} data-testid={`law-${c.change_id}`}>
          <div className="flex flex-wrap items-center gap-3"><span className="font-mono text-[14px] text-brand-700">From {fmtDate(c.effective)}</span><span className={`text-[14px] font-semibold px-2.5 py-0.5 rounded-full ${c.applies_to_you ? "bg-brand-50 text-brand-800" : "bg-surface-sunken text-ink-secondary"}`}>{c.applies_to_you ? "Applies to you" : "Not at your sites yet"}</span></div>
          <h3 className="mt-2 font-display text-[20px] font-semibold">{c.title}</h3>
          <p className="mt-2 text-[15px]"><span className="font-semibold">What it means for you. </span>{c.impact}</p>
          <p className="mt-1 text-[15px] text-ink-secondary"><span className="font-semibold text-ink">What SafeBase updated. </span>{c.safebase_did}</p>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-[14px] text-ink-secondary">Checked {fmtDate(c.checked_on)}
            {c.logged ? <span className="text-success font-medium" data-testid={`law-logged-${c.change_id}`}>Reviewed by {c.logged.reviewed_by} on {fmtDate(c.logged.reviewed_at)}</span>
              : <Button variant="outline" onClick={() => api.post(`/gov/law-changes/${c.change_id}/log`).then(load).catch(fail("Not saved"))} data-testid={`law-review-${c.change_id}`}>Mark reviewed</Button>}</div>
          {c.flagged?.length > 0 && <LawFlags c={c} onDone={load} />}
        </article>
      ))}
    </div>
  );
}

function BoardPack() {
  const [b] = useGet("/gov/board-pack");
  if (!b) return null;
  return (
    <div className="space-y-6" data-testid="board-pack">
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <Stat label="Notifiable events" value={b.notifiable_events} testid="board-notifiable" />
        <Stat label="High risk actions past due" value={b.high_risk_actions_overdue} testid="board-overdue" />
        <Stat label="Credential compliance rate" value={b.credential_compliance_rate == null ? null : `${b.credential_compliance_rate}%`} testid="board-credentials" />
        <Stat label="Regulator interactions" value={b.regulator_interactions} testid="board-regulator" />
        <Stat label="Corporate risks with no operational evidence" value={b.enterprise_risks_unsupported} testid="board-unsupported" />
      </div>
      <Card title="Psychosocial exposure trend" testid="board-psy">
        {b.psychosocial_trend.length ? <div className="h-56"><ResponsiveContainer><BarChart data={b.psychosocial_trend}><XAxis dataKey="period" /><YAxis domain={[0, 5]} /><Tooltip /><Bar dataKey="exposure" fill="#047857" /></BarChart></ResponsiveContainer></div> : <p className="text-ink-muted">No work group has five or more responses yet.</p>}
      </Card>
      <Button variant="outline" onClick={() => window.print()} data-testid="board-print"><Printer size={18} />Print board pack</Button>
    </div>
  );
}

function Environment() {
  const [fx] = useGet("/gov/emissions/factors");
  const [em, load] = useGet("/gov/emissions");
  const [f, setF] = useState({ activity: "", quantity: "", period: "", factor_override: "", scope: "1" });
  const custom = !!f.activity && !(fx || []).some((x) => x.key === f.activity);
  const add = () => api.post("/gov/emissions", f).then(() => { setF({ activity: "", quantity: "", period: "", factor_override: "", scope: "1" }); load(); }).catch(fail("Not saved"));
  return (
    <div className="space-y-6">
      <div className="grid sm:grid-cols-2 gap-4"><Stat label="Scope one, tonnes CO2-e" value={em?.rows?.length ? em.scope1_t : null} testid="env-scope1" /><Stat label="Scope two, tonnes CO2-e" value={em?.rows?.length ? em.scope2_t : null} testid="env-scope2" /></div>
      <Card title="Emissions calculator" testid="env-calc">
        <p className="text-[15px] text-ink-secondary">Scope one and two from activity data. Factors are approximate defaults; enter the current National Greenhouse Accounts factor to override. Scope three is not calculated and this is not assurance-grade reporting.</p>
        <div className="grid md:grid-cols-4 gap-3">
          <Field label="Activity" required><OtherSelect value={f.activity} onChange={(v) => setF({ ...f, activity: v })} options={(fx || []).map((x) => ({ value: x.key, label: x.label }))} testId="env-activity" /></Field>
          <Field label="Quantity" required><input className={inputCls} inputMode="decimal" value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} data-testid="env-qty" /></Field>
          <Field label="Period" required><input className={inputCls} placeholder="For example Nov 2026" value={f.period} onChange={(e) => setF({ ...f, period: e.target.value })} data-testid="env-period" /></Field>
          <Field label={custom ? "Emission factor, kg CO2-e per unit" : "Factor override, kg per unit"} required={custom} optional={!custom}><input className={inputCls} inputMode="decimal" value={f.factor_override} onChange={(e) => setF({ ...f, factor_override: e.target.value })} data-testid="env-factor" /></Field>
          {custom && <Field label="Scope" required><select className={inputCls} value={f.scope} onChange={(e) => setF({ ...f, scope: e.target.value })} data-testid="env-scope"><option value="1">Scope One, Direct</option><option value="2">Scope Two, Purchased Energy</option></select></Field>}
        </div>
        <Button onClick={add} data-testid="env-add">Add</Button>
        {em?.rows?.length > 0 && <table className="w-full text-[15px]"><thead><tr className="text-left text-ink-secondary border-b"><th className="py-2">Period</th><th>Activity</th><th>Scope</th><th>Quantity</th><th>t CO2-e</th></tr></thead><tbody>{em.rows.map((r) => <tr key={r.id} className="border-b border-border-subtle"><td className="py-2">{r.period}</td><td>{r.label}</td><td>{r.scope}</td><td>{r.quantity}</td><td className="font-mono">{r.t_co2e}</td></tr>)}</tbody></table>}
      </Card>
      <Register path="env-aspects" title="Aspects and impacts" testid="env-aspect" fields={[{ key: "aspect", label: "Aspect", required: true }, { key: "impact", label: "Impact", required: true }, { key: "site_name", label: "Site", required: true }, { key: "control", label: "Control" }]} columns={[["aspect", "Aspect"], ["impact", "Impact"], ["site_name", "Site"], ["control", "Control"]]} />
      <Register path="env-conditions" title="Licence and consent conditions" testid="env-cond" fields={[{ key: "condition", label: "Licence or consent condition", required: true }, { key: "expiry_date", label: "Expiry date", required: true, type: "date" }, { key: "authority", label: "Issuing authority" }]} columns={[["condition", "Condition"], ["authority", "Authority"], ["expiry_date", "Expiry date"]]} extra={(r) => r.expired ? <span className="text-danger font-semibold">Expired</span> : <span className="text-success font-semibold">Current</span>} />
      <Register path="env-waste" title="Waste tracking" testid="env-waste" fields={[{ key: "waste_type", label: "Waste type", required: true }, { key: "quantity", label: "Quantity", required: true }, { key: "date", label: "Date", required: true, type: "date" }, { key: "contractor", label: "Waste contractor" }]} columns={[["date", "Date"], ["waste_type", "Type"], ["quantity", "Quantity"], ["contractor", "Contractor"]]} />
    </div>
  );
}

function Visitors() {
  const [d, load] = useGet("/gov/visitors");
  const [f, setF] = useState({ name: "", company: "", phone: "", host_name: "", site_name: "", purpose: "", visitor_type: "visitor", induction_ack: false });
  const signIn = () => api.post("/gov/visitors/sign-in", f).then(() => { notify("saved", "Signed in", "The host has been told."); setF({ ...f, name: "", company: "", phone: "", purpose: "", induction_ack: false }); load(); }).catch(fail("Not signed in"));
  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <Card title="Sign in a visitor" testid="vis-form">
        <Field label="Visitor or contractor" required><OtherSelect value={f.visitor_type} onChange={(v) => setF({ ...f, visitor_type: v })} options={[{ value: "visitor", label: "Visitor" }, { value: "delivery", label: "Delivery" }, { value: "contractor", label: "Contractor" }]} testId="vis-type" /></Field>
        {[["name", "Visitor name"], ["company", "Company"], ["phone", "Mobile number"], ["host_name", "Host"], ["site_name", "Site"]].map(([k, l]) => <Field key={k} label={l} required>{k === "site_name" ? <SiteInput value={f[k]} onChange={(v) => setF((x) => ({ ...x, [k]: v }))} testId={`vis-${k}`} className={inputCls} /> : <input className={inputCls} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} data-testid={`vis-${k}`} />}</Field>)}
        <Field label="Purpose"><input className={inputCls} value={f.purpose} onChange={(e) => setF({ ...f, purpose: e.target.value })} data-testid="vis-purpose" /></Field>
        <label className="flex items-start gap-2 text-[15px]"><input type="checkbox" checked={f.induction_ack} onChange={(e) => setF({ ...f, induction_ack: e.target.checked })} className="mt-1 h-4 w-4" data-testid="vis-induction" />I have read the site induction: emergency exits, assembly point, PPE and who to report to.</label>
        <Button onClick={signIn} data-testid="vis-sign-in">Sign in</Button>
      </Card>
      <Card title={`Evacuation list, ${d?.on_site?.length || 0} on site`} testid="vis-evac" right={<Button variant="outline" onClick={() => window.print()} data-testid="vis-print"><Printer size={18} />Print</Button>}>
        <ul className="divide-y divide-border-subtle">{(d?.on_site || []).map((v) => <li key={v.id} className="py-3 flex items-center gap-3" data-testid={`vis-on-${v.id}`}><div><p className="font-semibold">{v.name}</p><p className="text-[14px] text-ink-secondary">{v.company} · {v.site_name} · host {v.host_name}</p></div><Button variant="outline" className="ml-auto" onClick={() => api.post(`/gov/visitors/${v.id}/sign-out`).then(load).catch(fail("Not signed out"))} data-testid={`vis-out-${v.id}`}>Sign out</Button></li>)}
          {d && !d.on_site.length && <li className="py-4 text-ink-muted">Nobody is signed in.</li>}</ul>
      </Card>
    </div>
  );
}

function AiLog() {
  const [rows, load] = useGet("/gov/ai-log");
  const review = (id, decision) => { const reason = decision === "overridden" ? window.prompt("Why was the AI output overridden?") || "" : ""; api.post(`/gov/ai-log/${id}/review`, { decision, reason }).then(load).catch(fail("Not saved")); };
  return (
    <Card title="AI assisted outputs" testid="ai-log">
      <p className="text-[15px] text-ink-secondary">Every AI assisted output with its inputs, model and time. A person reviews each one, and an AI output is never the only basis for a blocking decision.</p>
      <ul className="divide-y divide-border-subtle">{(rows || []).map((r) => (
        <li key={r.log_id} className="py-4" data-testid={`ai-row-${r.log_id}`}>
          <div className="flex flex-wrap items-center gap-3"><span className="font-semibold">{r.feature}</span><span className="text-[14px] text-ink-secondary">{r.model} · {fmtDate(r.created_at)}</span>
            {r.review ? <span className="ml-auto text-[14px] font-medium">{r.review.decision === "accepted" ? "Accepted" : "Overridden"} by {r.review.by}</span>
              : <span className="ml-auto flex gap-2"><Button variant="outline" onClick={() => review(r.log_id, "accepted")} data-testid={`ai-accept-${r.log_id}`}>Accept</Button><Button variant="outline" onClick={() => review(r.log_id, "overridden")} data-testid={`ai-override-${r.log_id}`}>Override</Button></span>}</div>
          <details className="mt-2"><summary className="cursor-pointer text-[14px] text-brand-700">Inputs and output</summary><p className="mt-2 text-[14px] whitespace-pre-wrap text-ink-secondary">{r.inputs}</p><p className="mt-2 text-[14px] whitespace-pre-wrap">{r.output}</p></details>
        </li>))}
        {rows && !rows.length && <li className="py-4 text-ink-muted">No AI assisted outputs yet.</li>}</ul>
    </Card>
  );
}

const MODULES = {
  psychosocial: ["Psychosocial risk", "Survey by work group, record consultation and control hazards by changing the work.", Psychosocial],
  "evidence-packs": ["Evidence packs", "A dated, sealed pack for each audience, saying plainly where a section has no evidence.", EvidencePacks],
  "board-pack": ["Board pack", "The measures a board asks for, each one traced to records that exist.", BoardPack],
  "law-changes": ["What changed", "Legislative changes for your industry and states, what each means for you and what SafeBase updated.", LawChanges],
  "enterprise-risk": ["Enterprise risk", "Corporate risks with appetite, treatment and an executive owner. A risk with no operational evidence shows as unsupported.", () => (
    <Register path="enterprise-risks" title="Enterprise risk register" testid="erisk" fields={[{ key: "title", label: "Risk title", required: true }, { key: "executive_owner", label: "Executive owner", required: true }, { key: "appetite", label: "Risk appetite", required: true, options: ["Averse", "Minimal", "Cautious", "Open"] }, { key: "treatment", label: "Treatment plan", required: true }, { key: "review_date", label: "Review date", type: "date" }]}
      columns={[["title", "Risk"], ["executive_owner", "Owner"], ["appetite", "Appetite"], ["treatment", "Treatment"]]} extra={(r) => r.supported ? <span className="text-success font-semibold">Supported by {r.linked_count} risks</span> : <span className="text-warning font-semibold">Unsupported</span>} />)],
  environment: ["Environment", "Aspects and impacts, licence conditions, waste and scope one and two emissions.", Environment],
  quality: ["Quality", "Non-conformances and customer complaints, with containment, root cause and a corrective action raised automatically.", () => (
    <Register path="quality-ncrs" title="Non-conformance register" testid="ncr" fields={[{ key: "title", label: "What went wrong", required: true }, { key: "category", label: "Category", required: true, options: ["Product", "Service", "Supplier", "Customer complaint", "Process"] }, { key: "containment", label: "Containment", required: true }, { key: "root_cause", label: "Root cause" }, { key: "disposition", label: "Disposition" }, { key: "supplier", label: "Supplier" }]}
      columns={[["title", "Non-conformance"], ["category", "Category"], ["containment", "Containment"], ["root_cause", "Root cause"]]} extra={(r) => <span className="capitalize">{r.status}</span>} />)],
  visitors: ["Visitors", "Sign-in with a visitor induction, host alerts and the evacuation list. Contractors go through the contractor flow.", Visitors],
  "ai-log": ["AI decision log", "Every AI assisted output, reviewable and overridable by a person.", AiLog],
};

export default function GovernancePage() {
  const { module } = useParams();
  const m = MODULES[module];
  if (!m) return <p className="p-8">This page does not exist.</p>;
  const [title, ctx, Comp] = m;
  return (
    <div className="space-y-6" data-testid={`gov-${module}`}>
      <PageHeader title={title} context={ctx} />
      <Comp />
    </div>
  );
}
