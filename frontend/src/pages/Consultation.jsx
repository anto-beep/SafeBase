import { useEffect, useState } from "react";
import { toast } from "sonner";
import api from "@/lib/api";
import { Field, inputCls } from "@/lib/usePolicy";
import { fmtDate } from "@/lib/notify";

const err = (e, d) => (typeof e?.response?.data?.detail === "string" ? e.response.data.detail : d);

function Record({ c, onDone }) {
  const [f, setF] = useState({ ...c, attendees_text: (c.attendees || []).join(", ") });
  const [name, setName] = useState("");
  const locked = !!c.signed_off_at;
  const save = () => api.patch(`/consultations/${c.consultation_id}`, { ...f, attendees: f.attendees_text.split(",").map((x) => x.trim()).filter(Boolean) });
  const saveDraft = () => save().then(() => toast.success("Draft saved")).catch((e) => toast.error(err(e, "Not saved")));
  const sign = () => save().then(() => api.post(`/consultations/${c.consultation_id}/signoff`, { name })).then(() => { toast.success("Signed off and locked. It now appears in evidence packs."); onDone(); }).catch((e) => toast.error(err(e, "Not signed off")));
  return (
    <section className="surface-card p-5 space-y-3" data-testid={`consult-${c.consultation_id}`}>
      <div className="flex flex-wrap items-center gap-2"><h3 className="font-display text-[20px] font-semibold flex-1">{c.title}</h3>
        <span className={`h-7 px-3 inline-flex items-center rounded-full text-[13px] font-semibold border ${locked ? "border-success text-success" : "border-warning text-warning"}`}>{locked ? `Signed off by ${c.signed_off_by}, ${fmtDate(c.signed_off_at)}` : "Awaiting sign-off"}</span></div>
      <p className="text-[13px] text-ink-secondary">From a {c.source === "toolbox" ? "toolbox talk" : "meeting"} on {fmtDate(c.date)}</p>
      <fieldset disabled={locked} className="grid md:grid-cols-2 gap-3">
        <Field label="Attendees (comma separated)" required><input className={inputCls} value={f.attendees_text} onChange={(e) => setF({ ...f, attendees_text: e.target.value })} data-testid={`consult-attendees-${c.consultation_id}`} /></Field>
        <Field label="Matters discussed" required><textarea className={`${inputCls} h-20 py-2`} value={f.matters_discussed} onChange={(e) => setF({ ...f, matters_discussed: e.target.value })} data-testid={`consult-matters-${c.consultation_id}`} /></Field>
        <Field label="Views of workers" required><textarea className={`${inputCls} h-20 py-2`} value={f.worker_views} onChange={(e) => setF({ ...f, worker_views: e.target.value })} data-testid={`consult-views-${c.consultation_id}`} /></Field>
        <Field label="Decisions and how worker views were taken into account" required><textarea className={`${inputCls} h-20 py-2`} value={f.decisions} onChange={(e) => setF({ ...f, decisions: e.target.value })} data-testid={`consult-decisions-${c.consultation_id}`} /></Field>
        <Field label="Follow up and reporting back" optional className="md:col-span-2"><input className={inputCls} value={f.follow_up} onChange={(e) => setF({ ...f, follow_up: e.target.value })} data-testid={`consult-followup-${c.consultation_id}`} /></Field>
      </fieldset>
      {!locked && (
        <div className="flex flex-wrap items-end gap-2 justify-end" data-no-draft="1">
          <button type="button" onClick={saveDraft} className="h-10 px-4 rounded-md border border-border-strong font-semibold" data-testid={`consult-save-${c.consultation_id}`}>Save Draft</button>
          <label className="text-[14px] font-semibold">Your full name<span className="req-tag">Required</span><input className={`${inputCls} block mt-1 w-64`} value={name} onChange={(e) => setName(e.target.value)} data-testid={`consult-name-${c.consultation_id}`} /></label>
          <button type="button" onClick={sign} className="h-10 px-5 rounded-md bg-brand text-white font-semibold" data-testid={`consult-sign-${c.consultation_id}`}>Sign Off Record</button>
        </div>
      )}
    </section>
  );
}

export default function Consultation() {
  const [src, setSrc] = useState([]);
  const [recs, setRecs] = useState([]);
  const load = () => { api.get("/consultations/sources").then((r) => setSrc(r.data)).catch(() => {}); api.get("/consultations").then((r) => setRecs(r.data)).catch(() => {}); };
  useEffect(() => { load(); }, []);
  const make = (s) => api.post(`/consultations/from/${s.source}/${s.source_id}`).then(() => { toast.success("Consultation record created. Complete it and sign off."); load(); }).catch((e) => toast.error(err(e, "Not created")));
  return (
    <div className="space-y-6" data-testid="consultation-page">
      <div className="border-b-2 border-border-strong pb-5"><div className="label-eyebrow">People</div><h1 className="font-display text-4xl font-semibold mt-1">Consultation Records</h1>
        <p className="text-ink-secondary mt-1">Turn a toolbox talk or meeting into a signed record of consulting workers, as the WHS Act expects. Signed records are included in evidence packs.</p></div>
      <section className="surface-card p-5" data-testid="consult-sources">
        <h2 className="font-display text-[20px] font-semibold">Toolbox Talks and Meetings</h2>
        <ul className="mt-2 divide-y divide-border-subtle">{src.slice(0, 30).map((s) => (
          <li key={`${s.source}-${s.source_id}`} className="py-2 flex flex-wrap items-center gap-3 text-[14px]"><span className="font-semibold flex-1">{s.title}</span><span className="text-ink-secondary">{s.source === "toolbox" ? "Toolbox talk" : "Meeting"} · {fmtDate(s.date)} · {s.attendees} attendees</span>
            {s.has_record ? <span className="text-success font-semibold">Record made</span> : <button type="button" onClick={() => make(s)} className="h-8 px-3 rounded-md bg-brand text-white font-semibold" data-testid={`consult-make-${s.source_id}`}>Make Consultation Record</button>}</li>))}
          {!src.length && <li className="py-2 text-ink-secondary">No toolbox talks or meetings yet.</li>}</ul>
      </section>
      {recs.map((c) => <Record key={c.consultation_id} c={c} onDone={load} />)}
    </div>
  );
}
