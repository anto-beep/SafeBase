import { CloseLocation } from "@/components/sites/CloseLocation";
import OtherSelect from "@/components/OtherSelect";
import { fieldOptions } from "@/lib/fieldOptions";
import PersonField, { isPersonKey } from "@/components/PersonField";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import SitesMap from "@/components/SitesMap";
import api from "@/lib/api";
import { useCapabilities } from "@/context/CapabilitiesContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Plus, MapPin, Trash, PencilSimple, X } from "@phosphor-icons/react";
import { toast } from "sonner";
import AddressAutocomplete from "@/components/AddressAutocomplete";
import { RecordHistoryButton, RecordHistoryLog } from "@/components/RecordHistory";
import { DateInput } from "@/components/DateInput";
import { Field, errText, inputCls } from "@/lib/usePolicy";

const STATES = ["NSW", "VIC", "QLD", "WA", "SA", "TAS", "ACT", "NT"];
const EMPTY = { name: "", site_type: "", address: "", state: "", lat: null, lng: null, place_id: "", geofence_radius_m: 0, site_contact_name: "", site_contact_phone: "", site_contact_email: "", notes: "", details: {} };

function TypePicker({ types, value, onChange }) {
  const custom = value && !types.includes(value);
  const [other, setOther] = useState(custom);
  return (
    <>
      <select className={inputCls} value={other ? "__other__" : value} onChange={(e) => { if (e.target.value === "__other__") { setOther(true); onChange(""); } else { setOther(false); onChange(e.target.value); } }} data-testid="site-type">
        <option value="">Choose</option>{types.map((t) => <option key={t}>{t}</option>)}<option value="__other__">Other, add my own</option>
      </select>
      {other && <input className={`${inputCls} mt-2`} placeholder="Type the new type" value={value} onChange={(e) => onChange(e.target.value)} data-testid="site-type-other" />}
    </>
  );
}

export default function Sites() {
  const { caps } = useCapabilities() || {};
  const [rows, setRows] = useState([]);
  const [prof, setProf] = useState(null);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(null);
  const load = () => { api.get("/sites/readiness").then((r) => setReady(r.data)).catch(() => {}); return api.get("/sites").then((r) => setRows(r.data || [])); };
  useEffect(() => { load(); api.get("/sites/profile").then((r) => setProf(r.data)).catch(() => {}); }, []);
  const [params] = useSearchParams();
  useEffect(() => { if (params.get("new") === "1") setEditing({ ...EMPTY }); }, [params]);
  const S = prof?.singular || "Site";
  const patch = (k, v) => setEditing((s) => ({ ...s, [k]: v }));
  const patchD = (k, v) => setEditing((s) => ({ ...s, details: { ...(s.details || {}), [k]: v } }));

  const save = async () => {
    const miss = (prof?.common_required || []).filter((f) => !String(editing[f.key] || "").trim()).map((f) => f.label)
      .concat((prof?.fields || []).filter((f) => f.required && !String(editing.details?.[f.key] || "").trim()).map((f) => f.label));
    if (miss.length) return toast.error(`Complete the required fields: ${miss.join(", ")}`);
    setSaving(true);
    try {
      if (editing.site_id) await api.patch(`/sites/${editing.site_id}`, editing);
      else await api.post("/sites", editing);
      toast.success(`${S} saved`);
      setEditing(null);
      await load();
    } catch (e) { toast.error(errText(e, "Save failed")); } finally { setSaving(false); }
  };
  const archive = async (row) => {
    if (!window.confirm(`Archive "${row.name}"?`)) return;
    try { await api.delete(`/sites/${row.site_id}`); toast.success("Archived"); await load(); } catch (e) { toast.error(errText(e, "Archive failed")); }
  };

  return (
    <div className="space-y-6" data-testid="sites-page">
      <div className="border-b-2 border-border-strong pb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
<h1 className="font-display text-4xl font-semibold mt-2" data-testid="sites-title">Your {prof?.label || "Sites"}</h1>
          <p className="text-ink-secondary mt-2 text-[15px]">Every {S.toLowerCase()} in the account, with its contacts and the details your obligations depend on. Used by incidents, inspections, rosters and evidence packs.</p>
        </div>
        {!["supervisor", "worker"].includes(caps?.policy_group) && <Button onClick={() => setEditing({ ...EMPTY })} className="h-11" data-testid="add-site-btn"><Plus className="mr-2" weight="bold" /> Add {S}</Button>}
      </div>

      <div className="surface-card overflow-x-auto">
        <table className="w-full text-[15px]">
          <thead className="text-left text-ink-secondary border-b border-border-subtle">
            <tr><th className="px-4 py-3">{S}</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Address</th><th className="px-4 py-3">Contact</th><th className="px-4 py-3 text-right">Actions</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.site_id} className="border-t border-border-subtle" data-testid={`site-row-${r.site_id}`}>
                <td className="px-4 py-3"><Link to={`/dashboard/sites/${r.site_id}`} className="font-semibold text-brand-700 hover:underline" data-testid={`open-site-${r.site_id}`}>{r.name}</Link>{["closed", "paused"].includes(r.status) && <span className="ml-2 inline-flex h-6 px-2 items-center rounded-sm bg-surface-sunken text-[12px] font-semibold" data-testid={`site-status-${r.site_id}`}>{r.status === "closed" ? "Closed" : "Paused"}</span>}{r.geofence_radius_m > 0 && <div className="text-[14px] text-ink-secondary">Geofence {r.geofence_radius_m}m</div>}</td>
                <td className="px-4 py-3">{r.site_type || "—"}</td>
                <td className="px-4 py-3">{r.address ? <span className="inline-flex items-center gap-1"><MapPin size={14} />{r.address}{r.state ? `, ${r.state}` : ""}</span> : "—"}</td>
                <td className="px-4 py-3">{r.site_contact_name || "—"}{r.site_contact_phone ? ` · ${r.site_contact_phone}` : ""}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  <RecordHistoryButton type="any" id={r.site_id} />
                  <button onClick={() => setEditing({ ...EMPTY, ...r, details: r.details || {} })} className="p-2 rounded hover:bg-muted" aria-label={`Edit ${r.name}`} data-testid={`edit-site-${r.site_id}`}><PencilSimple size={16} /></button>
                  <CloseLocation site={r} sites={rows} onDone={load} />
                  <button onClick={() => archive(r)} className="p-2 rounded hover:bg-muted text-danger ml-1" aria-label={`Archive ${r.name}`} data-testid={`archive-site-${r.site_id}`}><Trash size={16} /></button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={5} className="px-4 py-12 text-center text-ink-secondary">No {(prof?.label || "sites").toLowerCase()} yet. <button onClick={() => setEditing({ ...EMPTY })} className="underline">Add your first {S.toLowerCase()}</button></td></tr>}
          </tbody>
        </table>
      </div>

      <SitesMap label={prof?.label || "Sites"} />
      {ready && ready.total > 0 && (
        <section className="surface-card p-6" data-testid="site-readiness">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-[22px] font-semibold">{prof?.label || "Sites"} Missing Details</h2>
              <p className="text-[15px] text-ink-secondary mt-1">{ready.incomplete ? `${ready.incomplete} of ${ready.total} need details before they count as complete. Fix the ones at the top first.` : `All ${ready.total} are complete.`}</p>
            </div>
            <div className="flex items-center gap-3"><div className="w-48 h-3 rounded-full bg-surface-sunken overflow-hidden"><div className="h-full bg-success" style={{ width: `${Math.round(((ready.total - ready.incomplete) * 100) / ready.total)}%` }} /></div><span className="font-mono text-[15px]" data-testid="site-readiness-count">{ready.total - ready.incomplete}/{ready.total} complete</span></div>
          </div>
          {ready.incomplete > 0 && (
            <ul className="mt-4 divide-y divide-border-subtle">
              {ready.rows.filter((x) => x.missing.length).map((x) => (
                <li key={x.site_id} className="py-3 grid md:grid-cols-[220px_1fr_auto] gap-3 items-center" data-testid={`site-readiness-${x.site_id}`}>
                  <div><p className="font-semibold">{x.name}</p><p className="text-[14px] text-ink-secondary">{x.complete_pct}% complete</p></div>
                  <div className="flex flex-wrap gap-1.5">{x.missing.map((m) => <span key={m} className="inline-flex h-7 items-center px-2.5 rounded-full bg-[#fee2e2] text-[#b91c1c] text-[14px] font-medium">{m}</span>)}</div>
                  <Button variant="outline" onClick={() => { const r = rows.find((y) => y.site_id === x.site_id); if (r) { setEditing({ ...EMPTY, ...r, details: r.details || {} }); setTimeout(() => document.querySelector('[data-testid="site-form"]')?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); } }} data-testid={`site-complete-${x.site_id}`}>Complete Now</Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {editing && prof && (
        <div ref={(el) => el && !el.dataset.sc && (el.dataset.sc = "1", el.scrollIntoView({ behavior: "smooth", block: "start" }))} className="surface-card p-6 space-y-5 scroll-mt-24" data-testid="site-form">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-[22px] font-semibold">{editing.site_id ? `Edit ${S}` : `New ${S}`}</h2>
            <button onClick={() => setEditing(null)} aria-label="Close" className="w-9 h-9 flex items-center justify-center rounded hover:bg-muted"><X size={18} /></button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label={`${S} name`} required><Input value={editing.name} onChange={(e) => patch("name", e.target.value)} className="h-11" data-testid="site-name" /></Field>
            <Field label="Type" required><TypePicker types={prof.types} value={editing.site_type || ""} onChange={(v) => patch("site_type", v)} /></Field>
            <Field label="Address" required className="md:col-span-2">
              <AddressAutocomplete value={editing.address} onChange={(v) => patch("address", v)} onState={(st) => STATES.includes(st) && patch("state", st)} placeholder="Start typing an address" testId="site-address"
                onSelect={(place) => {
                  patch("address", place.formatted_address || place.name || "");
                  const loc = place.geometry?.location;
                  patch("lat", loc?.lat ? loc.lat() : null); patch("lng", loc?.lng ? loc.lng() : null); patch("place_id", place.place_id || "");
                  const st = (place.address_components || []).find((c) => c.types?.includes("administrative_area_level_1"))?.short_name;
                  if (st && STATES.includes(st)) patch("state", st);
                }} />
            </Field>
            <Field label="State or territory" required><select className={inputCls} value={editing.state || ""} onChange={(e) => patch("state", e.target.value)} data-testid="site-state"><option value="">Choose</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select></Field>
            <Field label="Contact name" required><PersonField value={editing.site_contact_name} onChange={(v) => patch("site_contact_name", v)} testId="site-contact-name" /></Field>
            <Field label="Contact phone" required><Input type="tel" value={editing.site_contact_phone} onChange={(e) => patch("site_contact_phone", e.target.value)} className="h-11" data-testid="site-contact-phone" /></Field>
            <Field label="Contact email" required className="md:col-span-2"><Input type="email" value={editing.site_contact_email} onChange={(e) => patch("site_contact_email", e.target.value)} className="h-11" data-testid="site-contact-email" /></Field>
          </div>
          <div>
            <h3 className="font-display text-[18px] font-semibold text-brand-800">{S} Details</h3>
            <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-4">
              {prof.fields.map((f) => (
                <Field key={f.key} label={f.label} required={f.required}>
                  {f.type === "date" ? <DateInput value={editing.details?.[f.key] || ""} onChange={(e) => patchD(f.key, e.target.value)} data-testid={`site-d-${f.key}`} />
                    : f.type === "select" ? <select className={inputCls} value={editing.details?.[f.key] || ""} onChange={(e) => patchD(f.key, e.target.value)} data-testid={`site-d-${f.key}`}><option value="">Choose</option>{f.options.map((o) => <option key={o}>{o}</option>)}</select>
                      : fieldOptions(f.key, f.type) ? <OtherSelect value={editing.details?.[f.key] || ""} onChange={(v) => patchD(f.key, v)} options={fieldOptions(f.key, f.type)} testId={`site-d-${f.key}`} />
                      : isPersonKey(f.key) ? <PersonField value={editing.details?.[f.key] || ""} onChange={(v) => patchD(f.key, v)} testId={`site-d-${f.key}`} required={f.required} />
                      : <Input value={editing.details?.[f.key] || ""} onChange={(e) => patchD(f.key, e.target.value)} className="h-11" data-testid={`site-d-${f.key}`} />}
                </Field>
              ))}
            </div>
          </div>
          <Field label="Notes"><Textarea rows={3} value={editing.notes} onChange={(e) => patch("notes", e.target.value)} placeholder="Access instructions, parking, gate codes" data-testid="site-notes" /></Field>
          <div className="flex justify-end gap-2">
            <Button variant="outline" className="h-11" onClick={() => setEditing(null)}>Cancel</Button>
            <Button className="h-11" onClick={save} disabled={saving} data-testid="save-site-btn">{saving ? "Submitting" : editing.site_id ? `Save ${S} Changes` : `Submit ${S}`}</Button>
          </div>
          {editing.site_id && <RecordHistoryLog id={editing.site_id} />}
        </div>
      )}

    </div>
  );
}
