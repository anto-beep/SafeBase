import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ClipboardText, NotePencil } from "@phosphor-icons/react";
import api from "@/lib/api";
import { useFileUrl } from "@/components/shell/HeaderExtras";

function Photo({ id }) {
  const url = useFileUrl(id);
  return url ? <a href={url} target="_blank" rel="noreferrer"><img src={url} alt="Site from the last shift" className="h-24 w-24 object-cover rounded-md border border-border-subtle" data-testid={`handover-photo-${id}`} /></a> : <div className="h-24 w-24 rounded-md bg-surface-sunken animate-pulse" />;
}

const card = "bg-surface border border-border-subtle rounded-lg p-5 sm:p-6 shadow-xs";
const inp = "mt-1 w-full px-3 py-2 rounded-md border border-border-strong bg-surface font-normal text-[15px]";
const err = (e) => toast.error(e?.response?.data?.detail?.message || (typeof e?.response?.data?.detail === "string" ? e.response.data.detail : "That did not work"));
const when = (iso) => new Date(iso).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function Note({ h, children }) {
  return (
    <div className="rounded-md border border-border-subtle p-4" data-testid={`handover-${h.handover_id}`}>
      <p className="text-[13px] text-ink-secondary">{h.site_name} · {h.author_name} · {when(h.created_at)}</p>
      <p className="mt-1 text-[16px] leading-6 whitespace-pre-wrap">{h.note}</p>
      {h.open_issues && <p className="mt-2 text-[15px]"><span className="font-semibold text-warning">Still Open: </span>{h.open_issues}</p>}
      {h.crew_notes && <p className="mt-1 text-[15px]"><span className="font-semibold">Crew: </span>{h.crew_notes}</p>}
      {(h.photo_ids || []).length > 0 && <div className="mt-2 flex flex-wrap gap-2">{h.photo_ids.map((id) => <Photo key={id} id={id} />)}</div>}
      {children}
    </div>
  );
}

// Shown first on the supervisor dashboard: what the last supervisor on your sites left for you.
export function LastShift() {
  const [rows, setRows] = useState([]);
  const load = useCallback(() => api.get("/handovers/latest").then((r) => setRows(r.data)).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  if (!rows.length) return null;
  const seen = async (id) => { try { await api.post(`/handovers/${id}/seen`); load(); } catch (e) { err(e); } };
  return (
    <section className="rounded-lg border-2 border-[#fbbf24] bg-[#fef7e0] p-5 sm:p-6" data-testid="last-shift">
      <h2 className="font-display text-[20px] font-semibold flex items-center gap-2"><ClipboardText size={22} weight="duotone" />From The Last Shift</h2>
      <div className="mt-3 space-y-3 bg-surface rounded-md">{rows.map((h) => (
        <Note key={h.handover_id} h={h}><button type="button" onClick={() => seen(h.handover_id)} className="mt-3 h-10 px-4 rounded-md bg-brand text-ink-inverse text-[14px] font-semibold" data-testid={`handover-seen-${h.handover_id}`}>Got It</button></Note>))}</div>
    </section>
  );
}

export function HandoverForm() {
  const [sites, setSites] = useState([]);
  const [f, setF] = useState({ site_id: "", note: "", open_issues: "", crew_notes: "", photo_ids: [] });
  const [up, setUp] = useState(false);
  const addPhotos = async (files) => {
    setUp(true);
    try {
      const ids = [];
      for (const file of [...files].slice(0, 6 - f.photo_ids.length)) { const fd = new FormData(); fd.append("file", file); fd.append("purpose", "handover"); ids.push((await api.post("/files", fd)).data.file_id); }
      setF((x) => ({ ...x, photo_ids: [...x.photo_ids, ...ids] }));
    } catch (e) { err(e); } finally { setUp(false); }
  };
  const [open, setOpen] = useState(false);
  useEffect(() => { api.get("/sites").then((r) => { setSites(r.data); if (r.data.length === 1) setF((x) => ({ ...x, site_id: r.data[0].site_id })); }).catch(() => {}); }, []);
  const save = async () => {
    try { await api.post("/handovers", f); toast.success("Handover saved. The next supervisor sees it first"); setF({ ...f, note: "", open_issues: "", crew_notes: "", photo_ids: [] }); setOpen(false); } catch (e) { err(e); }
  };
  return (
    <section className={card} data-testid="handover-form">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-display text-[20px] font-semibold">End Of Day Handover</h2><p className="text-[14px] text-ink-secondary">Leave a note for the next supervisor on site. Owners and safety managers can read it too.</p></div>
        {!open && <button type="button" onClick={() => setOpen(true)} className="h-11 px-4 rounded-md bg-brand text-ink-inverse font-semibold inline-flex items-center gap-2" data-testid="handover-start"><NotePencil size={18} />Write Handover</button>}
      </div>
      {open && <div className="mt-4 grid gap-3">
        <label className="text-[14px] font-semibold">Site<select className={`${inp} h-11`} value={f.site_id} onChange={(e) => setF({ ...f, site_id: e.target.value })} data-testid="handover-site"><option value="">Choose a site</option>{sites.map((s) => <option key={s.site_id} value={s.site_id}>{s.name}</option>)}</select></label>
        <label className="text-[14px] font-semibold">What Happened Today<textarea rows={3} className={inp} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Work done, hazards, visitors, deliveries" data-testid="handover-note" /></label>
        <label className="text-[14px] font-semibold">Still Open For Tomorrow<textarea rows={2} className={inp} value={f.open_issues} onChange={(e) => setF({ ...f, open_issues: e.target.value })} placeholder="Tagged-out plant, permits, unfinished actions" data-testid="handover-open" /></label>
        <label className="text-[14px] font-semibold">Crew Notes (Optional)<input className={`${inp} h-11`} value={f.crew_notes} onChange={(e) => setF({ ...f, crew_notes: e.target.value })} placeholder="Who is off, new starters, anyone to watch" data-testid="handover-crew" /></label>
        <div><p className="text-[14px] font-semibold">Site Photos (Optional, Up To 6)</p>
          <div className="mt-1 flex flex-wrap gap-2 items-center">{f.photo_ids.map((id) => <div key={id} className="relative"><Photo id={id} /><button type="button" onClick={() => setF({ ...f, photo_ids: f.photo_ids.filter((x) => x !== id) })} className="absolute top-1 right-1 bg-surface rounded px-1 text-[12px]" aria-label="Remove photo">Remove</button></div>)}
            {f.photo_ids.length < 6 && <label className="h-24 w-24 rounded-md border-2 border-dashed border-border-strong grid place-items-center text-[13px] text-center cursor-pointer" data-testid="handover-photo-add">{up ? "Uploading…" : "Add Photos"}<input type="file" accept="image/*" capture="environment" multiple className="sr-only" onChange={(e) => addPhotos(e.target.files)} data-testid="handover-photo-input" /></label>}</div></div>
        <div className="flex gap-2"><button type="button" onClick={save} disabled={!f.site_id || f.note.trim().length < 5 || up} className="h-11 px-5 rounded-md bg-brand text-ink-inverse font-semibold disabled:opacity-50" data-testid="handover-save">Save Handover</button>
          <button type="button" onClick={() => setOpen(false)} className="h-11 px-4 rounded-md border border-border-strong font-semibold">Cancel</button></div>
      </div>}
    </section>
  );
}

export function HandoverLog({ site }) {
  const [rows, setRows] = useState(null);
  useEffect(() => { api.get(`/handovers${site ? `?site_id=${site}` : ""}`).then((r) => setRows(r.data)).catch(() => setRows([])); }, [site]);
  return (
    <section className={card} data-testid="handover-log">
      <h2 className="font-display text-[20px] font-semibold">Shift Handovers</h2>
      {rows === null ? <div className="mt-3 h-24 rounded-md bg-surface-sunken animate-pulse" /> : rows.length === 0 ? <p className="mt-3 text-ink-secondary">No handovers yet.</p> :
        <div className="mt-3 space-y-3">{rows.map((h) => <Note key={h.handover_id} h={h}><p className="mt-2 text-[13px] text-ink-secondary">{h.seen_by.length ? `Read by ${h.seen_by.length}` : "Not read yet"}</p></Note>)}</div>}
    </section>
  );
}
