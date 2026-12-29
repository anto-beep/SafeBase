import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import api from "@/lib/api";
import { useCapabilities } from "@/context/CapabilitiesContext";
import { SiteMap } from "@/components/siteops/ProjectCard";
import { SignatureView } from "@/components/siteops/SignaturePad";

const card = "rounded-lg border border-border-strong bg-surface p-5";
const btn = "h-11 px-4 rounded-md bg-brand text-ink-inverse font-semibold hover:bg-brand-hover disabled:opacity-50";
const out = "h-11 px-4 rounded-md border border-border-strong font-semibold hover:bg-brand-50";
const inp = "mt-1 w-full h-11 px-3 rounded-md border border-border-strong bg-surface font-normal";
const err = (e) => toast.error(e?.response?.data?.detail?.message || (typeof e?.response?.data?.detail === "string" ? e.response.data.detail : "That did not work"));
const H = ({ children }) => <h2 className="font-display text-[20px] font-semibold">{children}</h2>;
const F = ({ label, children }) => <label className="block text-[14px] font-semibold">{label}{children}</label>;

function ProjectForm({ site, project, onSaved }) {
  const [f, setF] = useState({});
  useEffect(() => { setF({ ...project, ppe: (project?.ppe || []).join(", ") }); }, [project]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => { try { const r = await api.put(`/siteops/sites/${site}/project`, { ...f, lat: f.lat === "" ? null : f.lat, lng: f.lng === "" ? null : f.lng }); toast.success(r.data.map_url ? "Project details saved and mapped" : "Saved. We could not find that address on the map, add the latitude and longitude"); onSaved(r.data); } catch (e) { err(e); } };
  const fields = [["project_name", "Project Name"], ["client_name", "Client Name"], ["client_abn", "Client ABN"], ["address", "Address"], ["manager_name", "Manager"], ["manager_phone", "Manager Phone"],
    ["start_date", "Start Date", "date"], ["end_date", "End Date", "date"], ["access_hours", "Site Hours"], ["parking", "Parking"], ["ppe", "PPE (comma separated)"], ["what_to_bring", "What To Bring"], ["lat", "Latitude (optional)"], ["lng", "Longitude (optional)"]];
  return (
    <section className={card} data-testid="project-form">
      <H>Project Details Workers See</H>
      <div className="grid lg:grid-cols-[1fr_1fr] gap-5 mt-3">
        <div className="grid sm:grid-cols-2 gap-3" data-no-draft>{fields.map(([k, l, t]) => (
          <F key={k} label={l}><input type={t || "text"} className={inp} value={f[k] ?? ""} onChange={set(k)} data-testid={`project-field-${k}`} /></F>))}
          <F label="Scope Of Work"><textarea className={`${inp} h-20 py-2`} value={f.scope || ""} onChange={set("scope")} data-testid="project-field-scope" /></F></div>
        <div className="space-y-3"><SiteMap p={project} className="h-[300px]" /><button type="button" className={btn} onClick={save} data-testid="project-save">Save Project Details</button></div>
      </div>
    </section>
  );
}

function PackBuilder({ site, opts, pack, onDone }) {
  const [p, setP] = useState(() => pack || { title: "", message: "", items: [], audience: { mode: "site", worker_ids: [] }, send: { mode: "days_before", days_before: 7 } });
  const [cred, setCred] = useState("");
  const [note, setNote] = useState({ label: "", detail: "" });
  const has = (it) => p.items.some((x) => x.kind === it.kind && x.ref_id === it.ref_id && x.label === it.label);
  const toggle = (it) => setP({ ...p, items: has(it) ? p.items.filter((x) => !(x.kind === it.kind && x.ref_id === it.ref_id && x.label === it.label)) : [...p.items, { ...it, required: true }] });
  const pickW = (id) => { const ids = p.audience.worker_ids || []; setP({ ...p, audience: { ...p.audience, worker_ids: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] } }); };
  const save = async (send) => {
    try {
      const body = { ...p, site_id: site };
      const r = pack ? await api.put(`/packs/${pack.pack_id}`, body) : await api.post("/packs", body);
      if (send) { const s = (await api.post(`/packs/${r.data.pack_id}/send`, { now: p.send.mode === "now" })).data; toast.success(s.status === "sent" ? `Sent to ${s.sent} worker${s.sent === 1 ? "" : "s"}` : `Scheduled to send on ${s.send_on}`); }
      else toast.success("Pack saved");
      onDone();
    } catch (e) { err(e); }
  };
  return (
    <section className={`${card} space-y-4`} data-testid="pack-builder">
      <H>{pack ? "Edit Worker Pack" : "Create A Pack To Send Workers"}</H>
      <div className="grid sm:grid-cols-2 gap-3" data-no-draft>
        <F label="Title"><input className={inp} value={p.title} onChange={(e) => setP({ ...p, title: e.target.value })} placeholder={`${opts.project.project_name} project pack`} data-testid="pack-title" /></F>
        <F label="Message To Workers"><input className={inp} value={p.message} onChange={(e) => setP({ ...p, message: e.target.value })} placeholder="Welcome aboard. Please finish these before day one." data-testid="pack-message" /></F>
      </div>
      <div><p className="font-semibold">What Is In The Pack</p>
        <p className="text-[13px] text-ink-secondary">Project details, the map and the access pass are always included.</p>
        <ul className="mt-2 space-y-1">{opts.items.map((it) => (
          <li key={`${it.kind}-${it.ref_id}`}><label className="flex items-center gap-2 min-h-[40px]"><input type="checkbox" checked={has(it)} onChange={() => toggle(it)} data-testid={`pack-item-${it.ref_id}`} />{it.label}</label></li>))}</ul>
        <div className="flex flex-wrap gap-2 mt-2"><input list="cred-types" className={`${inp} mt-0 max-w-[260px]`} value={cred} onChange={(e) => setCred(e.target.value)} placeholder="Required ticket, e.g. EWP Licence" data-testid="pack-cred-input" />
          <datalist id="cred-types">{opts.credential_types.map((t) => <option key={t} value={t} />)}</datalist>
          <button type="button" className={out} disabled={!cred.trim()} onClick={() => { toggle({ kind: "credential", label: cred.trim() }); setCred(""); }} data-testid="pack-cred-add">Add Ticket</button></div>
        <div className="flex flex-wrap gap-2 mt-2"><input className={`${inp} mt-0 max-w-[260px]`} value={note.label} onChange={(e) => setNote({ ...note, label: e.target.value })} placeholder="Something to read, e.g. Gate rules" data-testid="pack-note-label" />
          <input className={`${inp} mt-0 flex-1 min-w-[200px]`} value={note.detail} onChange={(e) => setNote({ ...note, detail: e.target.value })} placeholder="Details" data-testid="pack-note-detail" />
          <button type="button" className={out} disabled={!note.label.trim()} onClick={() => { setP({ ...p, items: [...p.items, { kind: "note", label: note.label.trim(), detail: note.detail, required: true }] }); setNote({ label: "", detail: "" }); }} data-testid="pack-note-add">Add Note</button></div>
        {p.items.filter((i) => ["credential", "note", "document"].includes(i.kind)).map((i) => (
          <p key={i.label} className="text-[14px] mt-1">{i.kind === "credential" ? "Ticket" : "Read"}: {i.label} <button type="button" className="text-danger underline ml-2" onClick={() => setP({ ...p, items: p.items.filter((x) => x !== i) })}>Remove</button></p>))}
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        <div><p className="font-semibold">When To Send</p>
          {[["days_before", "Days before the start date"], ["date", "On a set date"], ["now", "Now"]].map(([k, l]) => (
            <label key={k} className="flex items-center gap-2 min-h-[40px]"><input type="radio" checked={p.send.mode === k} onChange={() => setP({ ...p, send: { ...p.send, mode: k } })} data-testid={`pack-send-${k}`} />{l}</label>))}
          {p.send.mode === "days_before" && <input type="number" min={0} max={60} className={`${inp} max-w-[120px]`} value={p.send.days_before} onChange={(e) => setP({ ...p, send: { ...p.send, days_before: Number(e.target.value) } })} data-testid="pack-days-before" />}
          {p.send.mode === "date" && <input type="date" className={`${inp} max-w-[200px]`} value={p.send.send_on || ""} onChange={(e) => setP({ ...p, send: { ...p.send, send_on: e.target.value } })} data-testid="pack-send-on" />}
          {p.send.mode === "days_before" && !opts.project.start_date && <p className="text-[13px] text-[#8a3a06] mt-1">Set the project start date above, or it sends today.</p>}
        </div>
        <div><p className="font-semibold">Who Gets It</p>
          <label className="flex items-center gap-2 min-h-[40px]"><input type="radio" checked={p.audience.mode === "site"} onChange={() => setP({ ...p, audience: { mode: "site", worker_ids: [] } })} data-testid="pack-audience-site" />Everyone working at this site, including people added later</label>
          <label className="flex items-center gap-2 min-h-[40px]"><input type="radio" checked={p.audience.mode === "selected"} onChange={() => setP({ ...p, audience: { ...p.audience, mode: "selected" } })} data-testid="pack-audience-selected" />Selected workers</label>
          {p.audience.mode === "selected" && <ul className="max-h-48 overflow-y-auto border border-border-subtle rounded-md p-2">{opts.workers.map((w) => (
            <li key={w.worker_id}><label className="flex items-center gap-2 min-h-[36px]"><input type="checkbox" checked={(p.audience.worker_ids || []).includes(w.worker_id)} onChange={() => pickW(w.worker_id)} data-testid={`pack-worker-${w.worker_id}`} />{w.name}{w.on_site ? " · on this site" : ""}</label></li>))}</ul>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2"><button type="button" className={out} onClick={() => save(false)} disabled={!p.items.length} data-testid="pack-save">Save Draft</button>
        <button type="button" className={btn} onClick={() => save(true)} disabled={!p.items.length} data-testid="pack-send">{p.send.mode === "now" ? "Send Now" : "Schedule Pack"}</button>
        <button type="button" className={out} onClick={onDone}>Cancel</button></div>
    </section>
  );
}

function PackProgress({ pid, onEdit }) {
  const [d, setD] = useState(null);
  const load = useCallback(() => api.get(`/packs/${pid}`).then((r) => setD(r.data)), [pid]);
  useEffect(() => { load(); }, [load]);
  if (!d) return null;
  return (
    <div className="mt-3 border-t border-border-subtle pt-3" data-testid={`pack-progress-${pid}`}>
      <p className="text-[15px] font-semibold">{d.ready} of {d.recipients.length} ready · {d.can_attend} confirmed · {d.cannot_attend} cannot make it</p>
      <ul className="mt-2 divide-y divide-border-subtle">{d.recipients.map((r) => (
        <li key={r.delivery_id} className="py-2 flex flex-wrap items-center gap-3" data-testid={`pack-recipient-${r.worker_id}`}><span className="flex-1 font-semibold">{r.name}</span>
          <span className="text-[13px]">{r.viewed_at ? "Opened" : "Not opened"}{r.rsvp ? ` · ${r.rsvp === "yes" ? "Coming" : "Cannot make it"}` : ""}</span>
          <span className={`text-[13px] font-semibold ${r.complete ? "text-[#312e81]" : "text-[#8a3a06]"}`}>{r.complete ? "Ready" : `${r.done} of ${r.total}. Missing: ${r.missing.join(", ")}`}</span></li>))}</ul>
      {!d.recipients.length && <p className="text-[14px]">{d.status === "scheduled" ? `Sends on ${d.send.send_on}.` : "Not sent yet."}</p>}
      <div className="flex gap-2 mt-2"><button type="button" className={out} onClick={() => api.post(`/packs/${pid}/remind`).then((r) => toast.success(`Reminded ${r.data.reminded}`)).catch(err)} data-testid={`pack-remind-${pid}`}>Remind Unfinished</button>
        {d.status !== "sent" && <button type="button" className={btn} onClick={() => api.post(`/packs/${pid}/send`, { now: true }).then((r) => { toast.success(`Sent to ${r.data.sent}`); load(); }).catch(err)} data-testid={`pack-send-now-${pid}`}>Send Now</button>}
        <button type="button" className={out} onClick={() => onEdit(d)} data-testid={`pack-edit-${pid}`}>Edit</button></div>
    </div>
  );
}

function ProjectClose({ site, project, onDone }) {
  const { caps } = useCapabilities() || {};
  const [note, setNote] = useState("");
  if (!["owner", "administrator", "safety_manager", "site_manager"].includes(caps?.policy_group)) return null;
  const closed = project?.project_status === "closed";
  const go = async (confirm = false) => {
    try { const r = await api.post(`/projects/${site}/close`, closed ? { reopen: true } : { note, confirm }); toast.success(closed ? "Project reopened" : "Project closed off"); onDone(r.data); }
    catch (e) { const d = e?.response?.data?.detail; if (d?.error === "OPEN_ITEMS" && window.confirm(d.message)) go(true); else err(e); }
  };
  return (
    <section className={card} data-testid="project-close">
      <H>{closed ? "Project Closed" : "Close Off This Project"}</H>
      {closed ? <p className="text-[14px] text-ink-secondary">Closed by {project.closed_by_name} on {new Date(project.closed_at).toLocaleDateString("en-AU")}{project.close_note ? `: ${project.close_note}` : ""}. Records stay available.</p>
        : <><p className="text-[14px] text-ink-secondary">When the work is finished, close the project. Unsent packs are cancelled and the project moves to Closed. Records, documents and sign-ins stay on file.</p>
          <input className="mt-2 w-full h-11 px-3 rounded-md border border-border-strong" placeholder="Closing note, e.g. practical completion handed over" value={note} onChange={(e) => setNote(e.target.value)} data-testid="project-close-note" /></>}
      <button type="button" className={`${closed ? out : btn} mt-3`} onClick={() => go()} data-testid={closed ? "project-reopen" : "project-close-btn"}>{closed ? "Reopen Project" : "Close Project"}</button>
    </section>
  );
}

function ProjectDocs({ site }) {
  const [opts, setOpts] = useState([]);
  const [made, setMade] = useState([]);
  const [pick, setPick] = useState([]);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.get(`/projects/${site}/documents`).then((r) => setMade(r.data)).catch(() => {}), [site]);
  useEffect(() => { api.get("/projects/document-options").then((r) => setOpts(r.data)).catch(() => {}); load(); setPick([]); }, [load]);
  useEffect(() => { if (!made.some((d) => ["queued", "generating"].includes(d.status))) return undefined; const t = setInterval(load, 6000); return () => clearInterval(t); }, [made, load]);
  const ready = made.filter((d) => ["draft", "final"].includes(d.status));
  const [view, setView] = useState(null);
  const [reads, setReads] = useState(null);
  const loadReads = (id) => api.get(`/projects/${site}/documents/${id}/reads`).then((r) => setReads(r.data)).catch(() => setReads(null));
  const review = async (id) => { if (view?.doc_id === id) { setView(null); return; } try { const v = (await api.get(`/projects/${site}/documents/${id}`)).data; setView(v); setReads(null); if (v.status === "final") loadReads(id); } catch (e) { err(e); } };
  const nudge = async (id, wid) => { try { const r = await api.post(`/projects/${site}/documents/${id}/nudge`, { worker_ids: wid ? [wid] : [] }); toast.success(`Reminder sent to ${r.data.nudged} ${r.data.nudged === 1 ? "person" : "people"}`); loadReads(id); } catch (e) { err(e); } };
  const approve = async (id) => { try { const r = await api.post(`/projects/${site}/documents/${id}/approve`); toast.success(r.data.packs_updated ? "Approved and added to this site's worker pack" : "Approved. It joins the next worker pack for this site"); setView(null); load(); } catch (e) { err(e); } };
  const bundle = async () => {
    try {
      const r = await api.get(`/projects/${site}/documents-bundle`, { responseType: "blob" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(r.data); a.download = "project-documents.pdf"; a.click(); URL.revokeObjectURL(a.href);
    } catch (e) { err(e); }
  };
  const go = async () => { setBusy(true); try { const r = await api.post(`/projects/${site}/documents`, { doc_types: pick }); toast.success(`Generating ${r.data.queued} document${r.data.queued === 1 ? "" : "s"} from the project details`); setPick([]); load(); } catch (e) { err(e); } finally { setBusy(false); } };
  return (
    <section className={card} data-testid="project-docs">
      <H>Project Documents</H>
      <p className="text-[14px] text-ink-secondary">Pick the documents to generate for this project. SafeBase fills them from the project details above. A qualified person reviews each one before use. Owners and people they give project rights can generate.</p>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 mt-3">{opts.map((o) => (
        <label key={o.doc_type} className={`flex items-center gap-2 min-h-[48px] px-3 rounded-md border ${pick.includes(o.doc_type) ? "border-brand bg-brand-50" : "border-border-subtle"}`}>
          <input type="checkbox" checked={pick.includes(o.doc_type)} onChange={() => setPick(pick.includes(o.doc_type) ? pick.filter((x) => x !== o.doc_type) : [...pick, o.doc_type])} data-testid={`project-doc-${o.doc_type}`} />{o.label}</label>))}</div>
      <button type="button" className={`${btn} mt-3`} disabled={!pick.length || busy} onClick={go} data-testid="project-docs-generate">{busy ? "Starting…" : `Generate ${pick.length || ""} Document${pick.length === 1 ? "" : "s"}`}</button>
      {made.length > 0 && <ul className="mt-4 divide-y divide-border-subtle" data-testid="project-docs-list">{made.map((d) => (
        <li key={d.job_id} className="py-2 flex flex-wrap items-center gap-3"><span className="flex-1 font-semibold">{d.label}{d.reference ? ` · ${d.reference}` : ""}</span>
          <span className={`text-[13px] font-semibold ${d.status === "failed" ? "text-danger" : ["queued", "generating"].includes(d.status) ? "text-[#8a3a06]" : "text-brand-800"}`} data-testid={`project-doc-status-${d.job_id}`}>{d.status === "generating" || d.status === "queued" ? "Generating…" : d.status === "failed" ? "Failed, Try Again" : d.status === "final" ? "Approved, Goes Out With The Pack" : "Draft, Needs Review"}</span>
          {["draft", "final"].includes(d.status) && <button type="button" className="text-[13px] font-semibold underline" onClick={() => review(d.job_id)} data-testid={`project-doc-review-${d.job_id}`}>{view?.doc_id === d.job_id ? "Close" : d.status === "final" ? "View" : "Review"}</button>}
          {view?.doc_id === d.job_id && <div className="basis-full">
            <div className="max-h-[420px] overflow-y-auto rounded-md bg-surface-sunken p-4 text-[15px] leading-6 [&_h1]:text-[22px] [&_h1]:font-bold [&_h2]:text-[18px] [&_h2]:font-semibold [&_h2]:mt-3 [&_table]:w-full [&_td]:border [&_td]:border-border-subtle [&_td]:p-1 [&_th]:border [&_th]:p-1 [&_ul]:list-disc [&_ul]:pl-5" dangerouslySetInnerHTML={{ __html: view.html }} data-testid="project-doc-preview" />
            {view.status === "draft" ? <button type="button" className={`${btn} mt-2`} onClick={() => approve(d.job_id)} data-testid={`project-doc-approve-${d.job_id}`}>I Have Reviewed It, Approve</button>
              : <p className="mt-2 text-[13px] text-ink-secondary">Approved by {view.approved_by || "a manager"}{view.approved_at ? ` on ${new Date(view.approved_at).toLocaleDateString("en-AU")}` : ""}.</p>}
            {view.status === "final" && reads && <div className="mt-3 rounded-md border border-border-subtle p-3" data-testid="project-doc-reads">
              <div className="flex flex-wrap items-center gap-2"><p className="flex-1 font-semibold">Read By {reads.read} Of {reads.total}</p>
                {reads.read < reads.total && <button type="button" className={out} onClick={() => nudge(d.job_id)} data-testid="project-doc-nudge-all">Nudge Everyone Who Has Not Read It</button>}</div>
              {reads.total === 0 && <p className="text-[13px] text-ink-secondary mt-1">It goes to crew with the next pack send.</p>}
              <ul className="mt-2 divide-y divide-border-subtle">{reads.people.map((x) => (
                <li key={`${x.pack_id}-${x.worker_id}`} className="py-1.5 flex items-center gap-2 text-[14px]" data-testid={`project-doc-read-${x.worker_id}`}><span className="flex-1">{x.name}</span>
                  {x.read ? <span className="text-brand-800 font-semibold">Read {x.read_at ? new Date(x.read_at).toLocaleDateString("en-AU") : ""}</span>
                    : <><span className="text-[#8a3a06]">Not Read{x.nudged_at ? `, nudged ${new Date(x.nudged_at).toLocaleDateString("en-AU")}` : ""}</span><button type="button" className="underline font-semibold" onClick={() => nudge(d.job_id, x.worker_id)} data-testid={`project-doc-nudge-${x.worker_id}`}>Nudge</button></>}</li>))}</ul></div>}</div>}</li>))}</ul>}
      {made.length > 0 && <p className="mt-3 text-[13px] text-ink-secondary">Approved documents are added to this site's worker pack and go out with the next scheduled send. Crew who already have the pack get an in-app message and email.</p>}
      {ready.length > 0 && <button type="button" className={`${out} mt-3`} onClick={bundle} data-testid="project-docs-bundle">Download All As One PDF ({ready.length})</button>}
    </section>
  );
}

function AllProjects({ current, onPick }) {
  const [rows, setRows] = useState(null);
  const { caps } = useCapabilities() || {};
  const canCreate = !["supervisor", "worker"].includes(caps?.policy_group);
  useEffect(() => { api.get("/projects/overview").then((r) => setRows(r.data)).catch(() => setRows([])); }, []);
  const tone = { active: "bg-brand-50 text-brand-800", upcoming: "bg-[#fef7e0] text-[#8a3a06]", finished: "bg-surface-sunken text-ink-secondary" };
  return (
    <section className={card} data-testid="all-projects">
      <div className="flex flex-wrap items-center justify-between gap-2"><H>All Projects</H>
        {canCreate && <a href="/dashboard/sites?new=1" className={`${btn} inline-flex items-center`} data-testid="project-new">Add A New Project Site</a>}</div>
      <p className="text-[14px] text-ink-secondary">A project is a site in your Sites register. Use Add A New Project Site to create one, then pick it here to set the details workers see and send its pack.</p>
      {rows === null ? <div className="h-24 mt-3 rounded-md bg-surface-sunken animate-pulse" /> : (
        <div className="mt-3 overflow-x-auto"><table className="w-full text-[14px]" data-testid="all-projects-table">
          <thead><tr className="text-left text-ink-secondary border-b border-border-subtle"><th className="py-2 pr-3">Project</th><th className="pr-3">Status</th><th className="pr-3">Starts</th><th className="pr-3">Crew</th><th className="pr-3">On Site</th><th className="pr-3">Packs</th><th className="pr-3">SWMS To Sign</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.site_id} onClick={() => onPick(r.site_id)} className={`border-b border-border-subtle cursor-pointer hover:bg-brand-50 ${r.site_id === current ? "bg-brand-50 font-semibold" : ""}`} data-testid={`project-row-${r.site_id}`}>
              <td className="py-2.5 pr-3"><span className="font-semibold">{r.name}</span>{r.project_status === "closed" && <span className="ml-2 text-[11px] font-semibold px-1.5 py-0.5 rounded bg-surface-sunken" data-testid={`project-closed-${r.site_id}`}>Closed</span>}<span className="block text-[12px] text-ink-secondary">{[r.client, r.address].filter(Boolean).join(" · ")}</span></td>
              <td className="pr-3"><span className={`px-2 py-0.5 rounded-full text-[12px] font-bold capitalize ${tone[r.status]}`}>{r.status}</span></td>
              <td className="pr-3">{r.start_date ? new Date(r.start_date).toLocaleDateString("en-AU") : "Not set"}</td>
              <td className="pr-3 font-mono">{r.crew}</td><td className="pr-3 font-mono">{r.on_site_now}</td>
              <td className="pr-3">{r.packs ? `${r.packs_sent} of ${r.packs} sent` : "None"}</td>
              <td className={`pr-3 font-mono ${r.swms_unsigned ? "text-[#8a3a06] font-bold" : ""}`}>{r.swms_unsigned}</td></tr>))}</tbody></table>
          {!rows.length && <p className="mt-2">No projects yet. Use Add A New Project Site to create your first one.</p>}</div>)}
    </section>
  );
}

export function ProjectsTab({ site, onPick }) {
  const [opts, setOpts] = useState(null);
  const [packs, setPacks] = useState([]);
  const [edit, setEdit] = useState(undefined);
  const [open, setOpen] = useState(null);
  const load = useCallback(() => { api.get(`/packs/options?site_id=${site}`).then((r) => setOpts(r.data)).catch(err); api.get(`/packs?site_id=${site}`).then((r) => setPacks(r.data)); }, [site]);
  useEffect(() => { load(); setEdit(undefined); }, [load]);
  if (!opts) return <div className="h-40 rounded-lg bg-surface-sunken animate-pulse" />;
  return (
    <div className="space-y-4" data-testid="projects-tab">
      <AllProjects current={site} onPick={onPick} />
      <ProjectForm site={site} project={opts.project} onSaved={(p) => setOpts({ ...opts, project: p })} />
      <ProjectDocs site={site} />
      <ProjectClose site={site} project={opts.project} onDone={(p) => setOpts({ ...opts, project: p })} />
      {edit !== undefined ? <PackBuilder site={site} opts={opts} pack={edit} onDone={() => { setEdit(undefined); load(); }} /> : (
        <section className={card} data-testid="packs-list">
          <div className="flex items-center justify-between gap-2"><H>Project Packs</H><button type="button" className={btn} onClick={() => setEdit(null)} data-testid="pack-new">Create A Pack To Send Workers</button></div>
          <p className="text-[14px] text-ink-secondary">Send workers everything they need before day one: project details, map, access pass, induction, SWMS to sign and the tickets they must hold. Sent by in-app message and email.</p>
          <ul className="mt-3 space-y-3">{packs.map((p) => (
            <li key={p.pack_id} className="rounded-md border border-border-subtle p-3" data-testid={`pack-row-${p.pack_id}`}>
              <button type="button" className="w-full text-left flex flex-wrap items-center gap-3" onClick={() => setOpen(open === p.pack_id ? null : p.pack_id)}>
                <span className="flex-1 font-semibold">{p.title}</span><span className="text-[13px]">{p.items.length} items · {p.status === "sent" ? `Sent to ${p.recipients}` : p.status === "scheduled" ? `Sends ${p.send.send_on}` : "Draft"}</span></button>
              {open === p.pack_id && <PackProgress pid={p.pack_id} onEdit={setEdit} />}</li>))}</ul>
          {!packs.length && <p className="mt-2">No packs yet for this site.</p>}
        </section>)}
    </div>
  );
}

const ST = { signed: ["Signed", "text-[#312e81]"], previous_version: ["Signed An Older Version", "text-[#8a3a06]"], unsigned: ["Not Signed", "text-danger"] };

function Tracker({ sid, onClose }) {
  const [d, setD] = useState(null);
  const [f, setF] = useState({ classification: "", summary: "" });
  const [sig, setSig] = useState(null);
  const load = useCallback(() => api.get(`/swms/${sid}/signoff`).then((r) => setD(r.data)).catch(err), [sid]);
  useEffect(() => { load(); }, [load]);
  const request = async () => { try { const r = (await api.post(`/swms/${sid}/request-resign`, f)).data; toast.success(r.classification === "material" ? `Version ${r.version}: ${r.notified} asked to sign by in-app message and email` : "Minor update noted"); setF({ classification: "", summary: "" }); setD(r.tracker); } catch (e) { err(e); } };
  if (!d) return null;
  return (
    <div className="mt-3 border-t border-border-subtle pt-3 space-y-3" data-testid={`signoff-tracker-${sid}`}>
      <div className="flex flex-wrap items-center gap-3"><p className="text-[18px] font-bold flex-1" data-testid="signoff-count">{d.signed} of {d.total} signed version {d.version}{d.overdue ? " · past the end-of-shift deadline" : ""}</p>
        <button type="button" className={out} onClick={() => api.post(`/swms/${sid}/remind-unsigned`).then((r) => { toast.success(`Reminded ${r.data.reminded}`); load(); }).catch(err)} data-testid="signoff-remind">Remind Unsigned</button></div>
      {d.round && <p className="text-[14px]">What changed: {d.round.summary} · asked by {d.round.opened_by} · reminders every 24 hours{d.round.grace_until ? ` · deadline ${new Date(d.round.grace_until).toLocaleString("en-AU")}` : ""}</p>}
      <ul className="divide-y divide-border-subtle">{d.rows.map((r) => (
        <li key={r.key} className="py-2 flex flex-wrap items-center gap-3" data-testid={`signoff-row-${r.key}`}><span className="flex-1 font-semibold">{r.name}</span>
          <span className={`font-semibold ${ST[r.status][1]}`}>{ST[r.status][0]}{r.previous_version ? ` (v${r.previous_version})` : ""}</span>
          <span className="text-[13px] text-ink-secondary">{r.signed_at ? new Date(r.signed_at).toLocaleString("en-AU") : r.reminders ? `${r.reminders} reminder${r.reminders === 1 ? "" : "s"}, last ${new Date(r.last_reminded_at).toLocaleString("en-AU")}` : ""}{!r.has_login && !r.has_email ? " · no login or email, sign in person" : ""}</span>
          {r.esign_id && <button type="button" className="text-[13px] underline" onClick={() => api.get(`/swms/${sid}/esigns/${r.esign_id}`).then((x) => setSig(x.data))} data-testid={`signoff-view-${r.key}`}>View Signature</button>}</li>))}</ul>
      {sig && <div className="rounded-md border border-border-subtle p-3 text-[14px]" data-testid="signoff-signature"><SignatureView sig={sig.signature_svg} className="h-20" /><p className="mt-1">{sig.typed_name} · version {sig.version} · {new Date(sig.at).toLocaleString("en-AU")} · {sig.client} · record {sig.content_hash.slice(0, 12)}</p></div>}
      <div className="rounded-md bg-surface-sunken p-3 space-y-2" data-no-draft><p className="font-semibold">Changed This SWMS? Ask Everyone To Sign Again</p>
        <div className="flex flex-wrap gap-3">{[["material", "Material: everyone signs again"], ["minor", "Minor: no new signature"]].map(([k, l]) => (
          <label key={k} className="flex items-center gap-2 min-h-[40px]"><input type="radio" checked={f.classification === k} onChange={() => setF({ ...f, classification: k })} data-testid={`signoff-class-${k}`} />{l}</label>))}</div>
        <input className={inp} value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} placeholder="What changed, in one line" data-testid="signoff-summary" />
        <div className="flex gap-2"><button type="button" className={btn} disabled={!f.classification} onClick={request} data-testid="signoff-request">Publish Change</button><button type="button" className={out} onClick={onClose}>Close</button></div></div>
    </div>
  );
}

export function SignoffTab() {
  const [rows, setRows] = useState(null);
  const [open, setOpen] = useState(null);
  useEffect(() => { api.get("/swms-signoff/list").then((r) => setRows(r.data)).catch(() => setRows([])); }, [open]);
  return (
    <section className={card} data-testid="signoff-tab">
      <H>SWMS Sign-Off</H>
      <p className="text-[14px] text-ink-secondary">Who has signed the current version of each SWMS. A material change asks everyone to sign again, notifies them by in-app message and email, and reminds them every 24 hours until they sign.</p>
      <ul className="mt-3 space-y-3">{(rows || []).map((s) => (
        <li key={s.swms_id} className="rounded-md border border-border-subtle p-3" data-testid={`signoff-swms-${s.swms_id}`}>
          <button type="button" className="w-full text-left flex flex-wrap items-center gap-3" onClick={() => setOpen(open === s.swms_id ? null : s.swms_id)}>
            <span className="flex-1 font-semibold">{s.title || s.reference}</span><span className={`text-[14px] font-semibold ${s.outstanding ? "text-[#8a3a06]" : "text-[#312e81]"}`}>{s.signed} of {s.total} signed v{s.version}</span></button>
          {open === s.swms_id && <Tracker sid={s.swms_id} onClose={() => setOpen(null)} />}</li>))}</ul>
      {rows && !rows.length && <p className="mt-2">No live SWMS yet.</p>}
    </section>
  );
}
