import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { CheckCircle, XCircle } from "@phosphor-icons/react";
import api from "@/lib/api";

const P = [["present", "Present"], ["suitable", "Suitable"], ["operating", "Operating"], ["effective", "Effective"]];

function Mark({ el, markBase, onSaved }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(el.note || "");
  const save = (suitable) => api.post(`${markBase}/${el.key}`, { suitable, note }).then(() => { toast.success(suitable ? "Marked suitable" : "Suitable mark removed"); setOpen(false); onSaved(); }).catch((e) => toast.error(e?.response?.data?.detail || "Not saved"));
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="h-8 px-3 rounded-md border border-border-strong text-[13px] font-semibold" data-testid={`map-mark-${el.key}`}>{el.psoe.suitable ? "Edit Suitability" : "Confirm Suitable"}</button>;
  return (
    <div className="w-full mt-2 flex flex-wrap gap-2 items-end" data-no-draft="1">
      <label className="flex-1 text-[13px] font-semibold">How this fits your operation<span className="req-tag">Required</span><input className="mt-1 w-full h-9 px-2 rounded-md border border-border-strong font-normal" value={note} onChange={(e) => setNote(e.target.value)} data-testid={`map-note-${el.key}`} /></label>
      <button type="button" onClick={() => save(true)} className="h-9 px-3 rounded-md bg-brand text-white text-[13px] font-semibold" data-testid={`map-save-${el.key}`}>Mark Suitable</button>
      {el.psoe.suitable && <button type="button" onClick={() => save(false)} className="h-9 px-3 rounded-md border border-border-strong text-[13px] font-semibold" data-testid={`map-unmark-${el.key}`}>Remove</button>}
      <button type="button" onClick={() => setOpen(false)} className="h-9 px-3 rounded-md border border-border-strong text-[13px] font-semibold">Cancel</button>
    </div>
  );
}

function GapAction({ el, title, onSaved }) {
  const [busy, setBusy] = useState(false);
  if (el.action) return <Link to="/dashboard/capa" className="h-8 px-3 inline-flex items-center rounded-md border border-border-strong text-[13px] font-semibold" data-testid={`map-action-open-${el.key}`}>Action Open</Link>;
  const create = () => {
    setBusy(true);
    const due = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    api.post("/capa", { description: `${el.label}: ${el.gaps.join(". ")}.`, action_type: "corrective", priority: "medium", due_date: due, linked_entity_type: "evidence_map", linked_entity_id: el.key, linked_entity_label: `${title}, ${el.label}`, source: "evidence_map" }, { silent: true })
      .then(() => { toast.success("Corrective action created, due in 14 days"); onSaved(); })
      .catch((e) => toast.error(e?.response?.data?.detail || "Action not created"))
      .finally(() => setBusy(false));
  };
  return <button type="button" onClick={create} disabled={busy} data-skip-required className="h-8 px-3 rounded-md bg-danger text-white text-[13px] font-semibold disabled:opacity-60" data-testid={`map-create-action-${el.key}`}>{busy ? "Creating" : "Create Action"}</button>;
}

export function EvidenceMapView({ endpoint, markBase, eyebrow, title, packLabel, testid = "evidence-map", header }) {
  const [d, setD] = useState(null);
  const load = () => api.get(endpoint).then((r) => setD(r.data)).catch(() => setD({ outcomes: [], gaps: [] }));
  useEffect(() => { load(); }, [endpoint]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return <p className="p-8 text-ink-secondary">Loading…</p>;
  return (
    <div className="space-y-6" data-testid={testid}>
      <div className="border-b-2 border-border-strong pb-5 flex flex-wrap items-end gap-4">
        <div className="flex-1 min-w-0"><div className="label-eyebrow">{eyebrow}</div>
          <h1 className="font-display text-4xl font-semibold mt-1">{title}</h1>
          <p className="text-ink-secondary mt-1">{d.standard}. Each element is checked by the {d.method} method against your own records, so you see the gaps before the inspector does.</p></div>
        <Link to={`/dashboard/governance/evidence-packs${d.pack ? `?pack=${d.pack}` : ""}`} className="h-11 px-5 inline-flex items-center rounded-md bg-brand text-white font-semibold" data-testid="map-build-pack">{packLabel}</Link>
      </div>
      {header && header(d, load)}
      <div className={`rounded-xl border-2 p-4 ${d.ready ? "border-success bg-emerald-50" : "border-amber-300 bg-amber-50"}`} data-testid="map-summary">
        <p className="font-semibold text-[16px]">{!d.outcomes.length ? "Nothing to evidence for this setting." : d.ready ? "Every element has evidence that is Present, Suitable, Operating and Effective." : `${d.gaps.length} elements need work before an inspection.`}</p>
      </div>
      {d.outcomes.map((o) => (
        <section key={o.key} className="surface-card p-5" data-testid={`map-outcome-${o.key}`}>
          <div className="flex items-baseline justify-between gap-2"><h2 className="font-display text-[22px] font-semibold">{o.label}</h2><span className="font-semibold text-[15px]" data-testid={`map-score-${o.key}`}>{o.score} of {o.max} checks met</span></div>
          <ul className="mt-3 divide-y divide-border-subtle">{o.elements.map((el) => (
            <li key={el.key} className="py-3 flex flex-wrap items-center gap-3" data-testid={`map-el-${el.key}`}>
              <div className="min-w-[260px] flex-1"><Link to={el.path} className="font-semibold hover:underline">{el.label}</Link>
                <p className="text-[13px] text-ink-secondary">{el.records} records, {el.last_90_days} in the last 90 days{el.overdue ? `, ${el.overdue} need attention` : ""}{el.confirmed_by ? `. Suitable confirmed by ${el.confirmed_by}: ${el.note}` : ""}</p>
                {el.gaps.length > 0 && <p className="text-[13px] text-danger font-semibold mt-0.5" data-testid={`map-gaps-${el.key}`}>{el.gaps.join(". ")}.</p>}</div>
              <div className="flex gap-1.5">{P.map(([k, l]) => <span key={k} className={`inline-flex items-center gap-1 h-7 px-2 rounded-full text-[12px] font-semibold border ${el.psoe[k] ? "border-success text-success" : "border-danger text-danger"}`} data-testid={`map-${el.key}-${k}`}>{el.psoe[k] ? <CheckCircle size={14} weight="fill" /> : <XCircle size={14} weight="fill" />}{l}</span>)}</div>
              {el.gaps.length > 0 && <GapAction el={el} title={title} onSaved={load} />}
              <Mark el={el} markBase={markBase} onSaved={load} />
            </li>))}</ul>
        </section>
      ))}
    </div>
  );
}
