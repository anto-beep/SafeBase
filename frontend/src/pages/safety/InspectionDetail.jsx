import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CaretLeft, PencilSimple, LockSimple, UsersThree } from "@phosphor-icons/react";
import { toast } from "sonner";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { personLabel } from "@/components/PeoplePicker";
import { RecordHistoryLog } from "@/components/RecordHistory";
import { titleCase } from "@/lib/titleCase";
import { TEMPLATES, STATUS } from "./Inspections";

const FIELDS = [
  ["template_name", "Template", "select", TEMPLATES], ["site", "Site"], ["conducted_by", "Conducted By"], ["conducted_at", "Date", "date"],
  ["score", "Score (%)", "number"], ["status", "Status", "select", STATUS], ["fail_count", "Items Failed", "number"], ["notes", "Notes", "textarea"],
];
const show = (v) => (v && typeof v === "object" ? personLabel(v) : v === 0 ? "0" : v || "Not recorded");
const inputCls = "mt-1 w-full h-11 rounded-md border border-border-strong px-3 text-[15px] bg-surface";

function Editors({ item, onSaved }) {
  const [people, setPeople] = useState([]);
  useEffect(() => { api.get("/policy/users").then((r) => setPeople(r.data.users || [])).catch(() => {}); }, []);
  const editors = item.editors || [];
  const toggle = async (id) => {
    const next = editors.includes(id) ? editors.filter((x) => x !== id) : [...editors, id];
    try { await api.patch(`/safety/inspections/${item.item_id}`, { editors: next }); onSaved(); } catch (e) { toast.error(e?.response?.data?.detail || "Not saved"); }
  };
  const others = people.filter((p) => !["owner", "safety_manager"].includes(p.policy_group));
  return (
    <section className="surface-card p-6" data-testid="inspection-editors">
      <h2 className="font-display text-[20px] font-semibold flex items-center gap-2"><UsersThree size={22} className="text-brand-700" aria-hidden="true" />Who Can Change This Inspection</h2>
      <p className="mt-1 text-[15px] text-ink-secondary">The owner and admins can always change it. Tick anyone else who should be able to.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {others.length === 0 && <p className="text-[14px] text-ink-muted">No other people in this business yet.</p>}
        {others.map((p) => <label key={p.user_id} className={`inline-flex items-center gap-2 h-10 px-3 rounded-md border text-[14.5px] cursor-pointer ${editors.includes(p.user_id) ? "border-brand-600 bg-brand-50 font-semibold" : "border-border-subtle"}`}><input type="checkbox" checked={editors.includes(p.user_id)} onChange={() => toggle(p.user_id)} data-testid={`inspection-editor-${p.user_id}`} />{p.name || p.email}</label>)}
      </div>
    </section>
  );
}

export default function InspectionDetail() {
  const { item_id } = useParams();
  const [item, setItem] = useState(null);
  const [edit, setEdit] = useState(null);
  const [tick, setTick] = useState(0);
  const load = () => api.get(`/safety/inspections/${item_id}`).then((r) => setItem(r.data)).catch(() => setItem(false));
  useEffect(() => { load(); }, [item_id]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    const miss = !String(edit.template_name || "").trim();
    if (miss) return toast.error("Complete the required fields: Template");
    const body = Object.fromEntries(FIELDS.map(([k, , t]) => [k, t === "number" && edit[k] !== "" && edit[k] != null ? Number(edit[k]) : edit[k]]));
    try { await api.patch(`/safety/inspections/${item_id}`, body); toast.success("Inspection updated"); setEdit(null); load(); setTick((t) => t + 1); }
    catch (e) { toast.error(e?.response?.data?.detail || "Not saved"); }
  };

  if (item === null) return <div className="p-8 text-muted-foreground">Loading…</div>;
  if (item === false) return <div className="p-8" data-testid="inspection-missing">This inspection could not be found. <Link to="/dashboard/inspections" className="underline">Back to Inspections</Link></div>;
  return (
    <div className="space-y-6" data-testid="inspection-detail">
      <Link to="/dashboard/inspections" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline" data-testid="inspection-back"><CaretLeft weight="bold" />Back to Inspections</Link>
      <div className="flex flex-wrap items-end gap-3 border-b-2 border-border-strong pb-5">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold">{item.template_name || "Inspection"}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Inspection <span className="font-mono">{item.item_id}</span>{item.created_by_name ? ` · logged by ${item.created_by_name}` : ""}</p>
        </div>
        {item.can_edit && !edit && <Button onClick={() => setEdit({ ...item })} className="h-11 bg-brand text-white" data-testid="inspection-edit-btn"><PencilSimple className="mr-2" />Edit</Button>}
        {!item.can_edit && <span className="inline-flex items-center gap-1.5 h-10 px-3 rounded-md bg-surface-sunken text-[14px] font-semibold" data-testid="inspection-view-only"><LockSimple size={16} aria-hidden="true" />View only</span>}
      </div>

      <section className="surface-card p-6" data-testid="inspection-fields">
        <dl className="grid sm:grid-cols-2 gap-4">
          {FIELDS.map(([k, l, t, opts]) => (
            <div key={k} className={t === "textarea" ? "sm:col-span-2" : ""}>
              <dt className="text-[13px] font-semibold text-ink-secondary">{l}{k === "template_name" && edit && <span className="req-tag">Required</span>}</dt>
              {edit ? (
                t === "select" ? <select className={inputCls} value={edit[k] || ""} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} data-testid={`inspection-f-${k}`}><option value="">Choose</option>{opts.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}</select>
                  : t === "textarea" ? <textarea rows={3} className={`${inputCls} h-auto py-2`} value={edit[k] || ""} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} data-testid={`inspection-f-${k}`} />
                    : <input type={t || "text"} className={inputCls} value={typeof edit[k] === "object" && edit[k] ? personLabel(edit[k]) : edit[k] ?? ""} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} data-testid={`inspection-f-${k}`} />
              ) : <dd className="mt-1 text-[16px] font-semibold" data-testid={`inspection-v-${k}`}>{k === "status" ? titleCase(String(item.status || "scheduled").replace(/_/g, " ")) : k === "score" && item.score != null ? `${item.score}%` : show(item[k])}</dd>}
            </div>
          ))}
        </dl>
        {edit && <div className="mt-5 flex flex-wrap justify-end gap-2"><Button variant="outline" onClick={() => setEdit(null)} data-testid="inspection-cancel">Cancel</Button><Button onClick={save} className="bg-brand text-white" data-testid="inspection-save">Submit Changes</Button></div>}
      </section>

      {item.can_manage_editors && <Editors item={item} onSaved={() => { load(); setTick((t) => t + 1); }} />}
      <RecordHistoryLog key={tick} id={item.item_id} type="inspection" title="Change History" />
    </div>
  );
}
