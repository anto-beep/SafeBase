import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Prohibit, Plus } from "@phosphor-icons/react";
import api from "@/lib/api";
import { Field, inputCls } from "@/lib/usePolicy";
import OtherSelect from "@/components/OtherSelect";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SiteInput } from "@/components/SiteInput";
import { DateInput } from "@/components/DateInput";
import { fmtDate } from "@/lib/notify";

const err = (e, d) => (typeof e?.response?.data?.detail === "string" ? e.response.data.detail : d);
const CHECKS = ["Guards and covers in place", "Controls and emergency stop work", "No leaks, damage or exposed wiring", "Tyres, brakes and lights (if fitted)", "Warning signs and labels readable"];
const blank = { name: "", asset_type: "", asset_number: "", site: "", next_service_date: "", serial: "", make_model: "" };

function Action({ a, kind, onDone, onClose }) {
  const [f, setF] = useState({ items: Object.fromEntries(CHECKS.map((c) => [c, ""])), description: "", severity: "", name: "", repair: "", next_service_date: "" });
  const [photos, setPhotos] = useState({});
  const pickPhoto = (c, file) => {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return toast.error("Choose a JPG, PNG or WebP photo");
    if (file.size > 4 * 1024 * 1024) return toast.error("Each pre-start photo must be 4 MB or smaller");
    const r = new FileReader();
    r.onload = () => setPhotos((p) => ({ ...p, [c]: r.result }));
    r.readAsDataURL(file);
  };
  const go = () => {
    const req = kind === "prestart" ? api.post(`/assets/${a.asset_id}/prestart`, { items: f.items, photos: Object.fromEntries(Object.entries(photos).filter(([k]) => f.items[k] === "fail")) }) : kind === "defect" ? api.post(`/assets/${a.asset_id}/defects`, f) : api.post(`/assets/${a.asset_id}/clear`, f);
    req.then(() => { toast.success(kind === "clear" ? "Tag cleared. The asset is back in service." : kind === "defect" ? "Defect recorded" : "Pre-start saved"); onDone(); }).catch((e) => toast.error(err(e, "Not saved")));
  };
  return (
    <div className="mt-3 rounded-lg border-2 border-brand-200 p-4 space-y-3" data-testid={`asset-action-${kind}`} data-no-draft="1">
      {kind === "prestart" && CHECKS.map((c) => (
        <div key={c} className="flex flex-wrap items-center gap-2 text-[14px]"><span className="flex-1">{c}</span>
          {["pass", "fail"].map((v) => <button key={v} type="button" aria-pressed={f.items[c] === v} onClick={() => setF({ ...f, items: { ...f.items, [c]: v } })} className={`h-8 px-3 rounded-md border font-semibold ${f.items[c] === v ? (v === "pass" ? "bg-emerald-700 text-white" : "bg-red-700 text-white") : "border-border-strong"}`} data-testid={`prestart-${CHECKS.indexOf(c)}-${v}`}>{v === "pass" ? "Pass" : "Fail"}</button>)}
          {f.items[c] === "fail" && <label className="basis-full flex items-center gap-3 mt-1 text-[13px] text-ink-secondary cursor-pointer" data-testid={`prestart-photo-${CHECKS.indexOf(c)}`}>
            {photos[c] ? <img src={photos[c]} alt={`Photo of ${c}`} className="h-14 w-14 rounded-md object-cover border border-border" /> : <span>Add a photo so the defect is clear before repair</span>}
            <span className="h-9 px-3 inline-flex items-center rounded-full border border-brand text-brand font-semibold">{photos[c] ? "Change Photo" : "Add Photo"}</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" onChange={(e) => pickPhoto(c, e.target.files?.[0])} data-testid={`prestart-photo-input-${CHECKS.indexOf(c)}`} />
          </label>}</div>))}
      {kind === "defect" && <>
        <Field label="Defect description" required><textarea className={`${inputCls} h-20 py-2`} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} data-testid="defect-description" /></Field>
        <Field label="Severity" required><Select value={f.severity} onValueChange={(v) => setF({ ...f, severity: v })}><SelectTrigger data-testid="defect-severity"><SelectValue placeholder="Choose" /></SelectTrigger>
          <SelectContent>{[["minor", "Minor, can still be used"], ["major", "Major, Do Not Operate"], ["critical", "Critical, Do Not Operate"]].map(([v, l]) => <SelectItem key={v} value={v} data-testid={`defect-severity-${v}`}>{l}</SelectItem>)}</SelectContent></Select></Field>
      </>}
      {kind === "clear" && <>
        <Field label="What was repaired or checked" required><textarea className={`${inputCls} h-20 py-2`} value={f.repair} onChange={(e) => setF({ ...f, repair: e.target.value })} data-testid="clear-repair" /></Field>
        <Field label="Your full name" required><input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="clear-name" /></Field>
        <Field label="Next service date" required={a.lock_kind === "service"} optional={a.lock_kind !== "service"}><DateInput value={f.next_service_date} onChange={(e) => setF({ ...f, next_service_date: e.target.value })} data-testid="clear-next-service" /></Field>
      </>}
      <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="h-10 px-4 rounded-md border border-border-strong font-semibold">Cancel</button><button type="button" onClick={go} className="h-10 px-5 rounded-md bg-brand text-white font-semibold" data-testid={`asset-action-save-${kind}`}>Submit</button></div>
    </div>
  );
}

export default function Assets() {
  const [d, setD] = useState({ assets: [], types: [] });
  const [f, setF] = useState(null);
  const [act, setAct] = useState(null);
  const load = () => api.get("/assets").then((r) => setD(r.data)).catch(() => {});
  useEffect(() => { load(); }, []);
  const save = () => api.post("/assets", f).then(() => { toast.success("Asset added"); setF(null); load(); }).catch((e) => toast.error(err(e, "Not saved")));
  const locked = d.assets.filter((a) => a.locked).length;
  const check = () => api.post("/assets/service-check").then((r) => { toast.success(`Service check done: ${r.data.reminded} reminders sent, ${r.data.locked} tagged Do Not Operate`); load(); }).catch((e) => toast.error(err(e, "Check failed")));
  const svc = (a) => a.service_days_left == null ? "" : a.service_days_left < 0 ? ` (overdue by ${-a.service_days_left} days)` : a.service_days_left <= 14 ? ` (due in ${a.service_days_left} days)` : "";
  return (
    <div className="space-y-6" data-testid="assets-page">
      <div className="flex items-end flex-wrap md:flex-nowrap gap-4 border-b-2 border-border-strong pb-5">
        <div className="flex-1 min-w-0"><h1 className="font-display text-4xl font-semibold mt-1">Assets and Plant</h1>
          <p className="text-ink-secondary mt-1">Plant, vehicles and equipment. A failed pre-start, a major defect or an overdue service tags the asset Do Not Operate until a named person clears it. Reminders go out 14 days before each service.</p></div>
        <button type="button" onClick={check} className="ml-auto shrink-0 h-11 px-4 rounded-md border border-border-strong font-semibold" data-testid="asset-service-check">Run Service Check</button>
        <button type="button" onClick={() => setF({ ...blank })} className="shrink-0 h-11 px-5 rounded-md bg-brand text-white font-semibold inline-flex items-center gap-2" data-testid="asset-add"><Plus size={18} />Add Asset</button>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[["Assets", d.assets.length, "bg-brand-50 border-brand-200"], ["Do Not Operate", locked, "bg-red-50 border-red-200"], ["Service Overdue", d.assets.filter((a) => a.service_overdue).length, "bg-amber-50 border-amber-200"], ["In Service", d.assets.length - locked, "bg-emerald-50 border-emerald-200"]].map(([l, v, c]) => <div key={l} className={`rounded-xl border p-4 ${c}`} data-testid={`asset-stat-${l}`}><div className="text-[13px] font-semibold text-ink-secondary">{l}</div><div className="font-display text-3xl font-semibold mt-1">{v}</div></div>)}
      </div>
      {f && (
        <section className="surface-card p-6 border-2 border-brand-200 space-y-4" data-testid="asset-form">
          <h2 className="font-display text-[22px] font-semibold">Add an Asset</h2>
          <div className="grid md:grid-cols-2 gap-4">
            <Field label="Name" required><input className={inputCls} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="asset-name" /></Field>
            <Field label="Type" required><OtherSelect value={f.asset_type} onChange={(v) => setF({ ...f, asset_type: v })} options={d.types} testId="asset-type" /></Field>
            <Field label="Asset number" required><input className={inputCls} value={f.asset_number} onChange={(e) => setF({ ...f, asset_number: e.target.value })} data-testid="asset-number" /></Field>
            <Field label="Site" required><SiteInput value={f.site} onChange={(v) => setF({ ...f, site: v })} testId="asset-site" className={inputCls} /></Field>
            <Field label="Next service date" required><DateInput value={f.next_service_date} onChange={(e) => setF({ ...f, next_service_date: e.target.value })} data-testid="asset-service" /></Field>
            <Field label="Make and model" optional><input className={inputCls} value={f.make_model} onChange={(e) => setF({ ...f, make_model: e.target.value })} data-testid="asset-model" /></Field>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setF(null)} className="h-10 px-4 rounded-md border border-border-strong font-semibold">Cancel</button><button type="button" onClick={save} className="h-10 px-5 rounded-md bg-brand text-white font-semibold" data-testid="asset-save">Save Asset</button></div>
        </section>
      )}
      <div className="space-y-3">{d.assets.map((a) => (
        <section key={a.asset_id} className={`surface-card p-5 ${a.locked ? "border-2 border-danger" : ""}`} data-testid={`asset-${a.asset_id}`}>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex-1 min-w-[240px]"><p className="font-semibold text-[17px]">{a.name} <span className="font-mono text-[13px] text-ink-secondary">{a.asset_number}</span></p>
              <p className="text-[13px] text-ink-secondary">{a.asset_type} · {a.site} · <span className={a.service_days_left != null && a.service_days_left <= 14 ? "font-semibold text-amber-800" : ""} data-testid={`asset-service-${a.asset_id}`}>Next service {fmtDate(a.next_service_date)}{svc(a)}</span></p></div>
            {a.locked ? <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-red-700 text-white font-bold text-[14px]" data-testid={`asset-dno-${a.asset_id}`}><Prohibit size={16} weight="bold" />DO NOT OPERATE</span>
              : <span className="inline-flex h-8 px-3 items-center rounded-md border border-success text-success font-semibold text-[14px]">In Service</span>}
            <button type="button" onClick={() => setAct({ id: a.asset_id, kind: "prestart" })} className="h-9 px-3 rounded-md border border-border-strong text-[14px] font-semibold" data-testid={`asset-prestart-${a.asset_id}`}>Pre-start Check</button>
            <button type="button" onClick={() => setAct({ id: a.asset_id, kind: "defect" })} className="h-9 px-3 rounded-md border border-danger text-danger text-[14px] font-semibold" data-testid={`asset-defect-${a.asset_id}`}>Report Defect</button>
            {a.locked && <button type="button" onClick={() => setAct({ id: a.asset_id, kind: "clear" })} className="h-9 px-3 rounded-md bg-ink text-white text-[14px] font-semibold" data-testid={`asset-clear-${a.asset_id}`}>Clear Tag</button>}
          </div>
          {a.locked && <p className="mt-2 text-[14px] text-danger font-semibold">Tagged {fmtDate(a.locked_at)}: {a.locked_reason}</p>}
          {(a.defects || []).length > 0 && <ul className="mt-2 text-[13px] text-ink-secondary">{a.defects.slice(-3).map((x) => <li key={x.defect_id}>{fmtDate(x.reported_at)} · {x.severity} · {x.description} · {x.status === "cleared" ? `cleared by ${x.cleared_by}` : "open"}</li>)}</ul>}
          {act?.id === a.asset_id && <Action a={a} kind={act.kind} onClose={() => setAct(null)} onDone={() => { setAct(null); load(); }} />}
        </section>))}
        {!d.assets.length && <p className="text-ink-secondary" data-testid="assets-empty">No assets yet. Add your first piece of plant or vehicle.</p>}
      </div>
    </div>
  );
}
