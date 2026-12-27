import { fieldOptions } from "@/lib/fieldOptions";
import { useEffect, useState } from "react";
import { Plus, Trash, UserPlus } from "@phosphor-icons/react";
import api from "@/lib/api";
import { DateTimeInput, TimeInput } from "@/components/DateTimeInput";
import { DateInput } from "@/components/DateInput";
import Attachments from "@/components/Attachments";

import { userTz, tzShort, fmtDateTime, nowLocalInput } from "@/lib/tz";
export { tzShort, fmtDateTime };

const SEV = ["Insignificant", "Minor", "Moderate", "Major", "Catastrophic"];
const SEV_COLOR = ["#047857", "#65a30d", "#d97706", "#ea580c", "#be123c"];
const box = "w-full rounded-md border border-border-strong bg-surface px-3 text-[15px] focus:outline-none focus:ring-2 focus:ring-brand-500";

export function Gauge({ value }) {
  const i = SEV.indexOf(value);
  if (i < 0) return null;
  const C = Math.PI * 40;
  return (
    <div className="w-[140px]" aria-label={`Severity ${i + 1} of 5, ${value}`} data-testid="severity-gauge">
      <svg viewBox="0 0 100 56"><path d="M10 50 A40 40 0 0 1 90 50" fill="none" stroke="#e5e7eb" strokeWidth="10" /><path d="M10 50 A40 40 0 0 1 90 50" fill="none" stroke={SEV_COLOR[i]} strokeWidth="10" strokeDasharray={C} strokeDashoffset={C * (1 - (i + 1) / 5)} /><text x="50" y="48" textAnchor="middle" fontSize="18" fontWeight="700" fill="#16202b">{i + 1}</text></svg>
    </div>
  );
}

// "None of these" style answers cannot be combined with any other answer.
const isNone = (o) => /^(none|none of these|no, none of these apply|not applicable|n\/a)$/i.test(String(o).trim());

function Choice({ f, v, set, multi }) {
  const vals = multi ? v || [] : v;
  const on = (o) => (multi ? vals.includes(o) : vals === o);
  const flip = (o) => {
    if (!multi) return set(o);
    if (on(o)) return set(vals.filter((x) => x !== o));
    return set(isNone(o) ? [o] : [...vals.filter((x) => !isNone(x)), o]);
  };
  const hasNone = multi && f.options.some(isNone);
  return (
    <div className="flex flex-wrap gap-2">
      {f.options.map((o) => (
        <button key={o} type="button" onClick={() => flip(o)} aria-pressed={on(o)} className={`min-h-[40px] px-3 py-1.5 rounded-md border-2 text-[14px] text-left ${on(o) ? "border-brand-800 bg-brand-50 font-semibold" : "border-border hover:border-border-strong"}`} data-testid={`fld-${f.key}-${o.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`}>
          {on(o) ? "● " : "○ "}{o}
        </button>
      ))}
      {multi && !hasNone && <button type="button" onClick={() => set(on(f.options[0]) && vals.length === f.options.length ? [] : [...f.options])} className="text-[13px] underline text-brand-700">Select all</button>}
    </div>
  );
}

function Person({ f, v, set, people, me }) {
  return (
    <div className="flex flex-wrap gap-2 items-center">
      <select value={v?.id || ""} onChange={(e) => { const p = people.find((x) => x.id === e.target.value); set(p ? { id: p.id, name: p.name } : null); }} className={`${box} h-11 flex-1 min-w-[220px]`} data-testid={`fld-${f.key}`}>
        <option value="">Search people…</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.role ? ` · ${p.role}` : ""}</option>)}
      </select>
      <button type="button" onClick={() => set({ id: me.user_id, name: me.name })} className="h-11 px-3 rounded-md border border-border-strong text-[14px] font-semibold inline-flex items-center gap-1" data-testid={`fld-${f.key}-me`}><UserPlus size={16} aria-hidden="true" />Add myself</button>
    </div>
  );
}

function Actions({ v, set, people, testid }) {
  const rows = v || [];
  const up = (i, k, x) => set(rows.map((r, j) => (j === i ? { ...r, [k]: x } : r)));
  return (
    <div className="space-y-2" data-testid={testid}>
      {rows.map((r, i) => (
        <div key={i} className="grid md:grid-cols-[1fr_200px_160px_40px] gap-2">
          <input value={r.title || ""} onChange={(e) => up(i, "title", e.target.value)} placeholder="Action" className={`${box} h-10`} />
          <select value={r.owner || ""} onChange={(e) => up(i, "owner", e.target.value)} className={`${box} h-10`}><option value="">Assigned to…</option>{people.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}</select>
          <DateInput value={r.due || ""} onChange={(e) => up(i, "due", e.target.value)} className={`${box} h-10`} />
          <button type="button" aria-label="Remove action" onClick={() => set(rows.filter((_, j) => j !== i))}><Trash size={18} /></button>
        </div>
      ))}
      <button type="button" onClick={() => set([...rows, { title: "", owner: "", due: "" }])} className="h-10 px-3 rounded-md border border-border-strong text-[14px] font-semibold inline-flex items-center gap-1"><Plus size={14} aria-hidden="true" />New action</button>
    </div>
  );
}

function Risks({ v, set }) {
  const [all, setAll] = useState([]);
  const [title, setTitle] = useState("");
  useEffect(() => { api.get("/risks").then((r) => setAll(Array.isArray(r.data) ? r.data : r.data.risks || [])).catch(() => {}); }, []);
  const ids = v || [];
  const create = async () => {
    if (!title.trim()) return;
    const r = await api.post("/risks", { title, hazard: title, likelihood: 3, consequence: 3 });
    setAll([r.data, ...all]); set([...ids, r.data.risk_id]); setTitle("");
  };
  return (
    <div className="space-y-2" data-testid="fld-risks">
      <select value="" onChange={(e) => e.target.value && set([...new Set([...ids, e.target.value])])} className={`${box} h-11`} data-testid="fld-risks-attach"><option value="">Attach an existing risk…</option>{all.map((r) => <option key={r.risk_id} value={r.risk_id}>{r.reference || r.risk_id} · {r.title}</option>)}</select>
      <div className="flex gap-2"><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Or create a new risk from this incident" className={`${box} h-11 flex-1`} data-testid="fld-risks-new" /><button type="button" onClick={create} className="h-11 px-4 rounded-md bg-brand-800 text-white font-semibold" data-testid="fld-risks-create">Create risk</button></div>
      <ul className="flex flex-wrap gap-2">{ids.map((id) => { const r = all.find((x) => x.risk_id === id); return <li key={id} className="inline-flex items-center gap-2 h-8 px-3 rounded-full border border-border-strong text-[13px]">{r ? `${r.reference || ""} ${r.title}` : id}<button type="button" aria-label="Remove risk" onClick={() => set(ids.filter((x) => x !== id))}>×</button></li>; })}</ul>
    </div>
  );
}

export function Field({ f, data, set, people, me, recordId }) {
  const v = data[f.key];
  const put = (x) => set({ ...data, [f.key]: x });
  let input;
  if (f.type === "textarea") input = <textarea id={`fid-${f.key}`} rows={4} value={v || ""} onChange={(e) => put(e.target.value)} className={`${box} py-2`} data-testid={`fld-${f.key}`} />;
  else if (f.type === "radio" || f.type === "yesno") input = <Choice f={{ ...f, options: f.options || ["Yes", "No"] }} v={v} set={put} />;
  else if (f.type === "multi") input = <Choice f={f} v={v} set={put} multi />;
  else if (f.type === "select") input = <select value={v || ""} onChange={(e) => put(e.target.value)} className={`${box} h-11`} data-testid={`fld-${f.key}`}><option value="">Choose…</option>{f.options.map((o) => <option key={o}>{o}</option>)}</select>;
  else if (f.type === "date") input = <div className="max-w-xs"><DateInput value={v || ""} onChange={(e) => put(e.target.value)} className={`${box} h-11`} data-testid={`fld-${f.key}`} /></div>;
  else if (f.type === "time") input = <TimeInput value={v || ""} onChange={(e) => put(e.target.value)} data-testid={`fld-${f.key}`} />;
  else if (f.type === "datetime") input = (
    <div className="flex gap-2 items-center"><DateTimeInput value={v || ""} onChange={(e) => put(e.target.value)} data-testid={`fld-${f.key}`} />
      <span className="h-11 px-3 inline-flex items-center rounded-md bg-surface-sunken text-[13px] font-semibold" title={userTz()}>{tzShort()}</span>
      <button type="button" onClick={() => put(nowLocalInput())} className="h-11 px-3 rounded-md border border-border-strong font-semibold" data-testid={`fld-${f.key}-now`}>Now</button></div>);
  else if (f.type === "person") input = <Person f={f} v={v} set={put} people={people} me={me} />;
  else if (f.type === "files") input = <Attachments recordType="incident" recordId={recordId} label="" testid={`fld-${f.key}`} />;
  else if (f.type === "risks") input = <Risks v={v} set={put} />;
  else if (f.type === "actions") input = <Actions v={v} set={put} people={people} testid={`fld-${f.key}`} />;
  else if (fieldOptions(f.key, f.type)) input = <select value={v || ""} onChange={(e) => put(e.target.value)} className={`${box} h-11`} data-testid={`fld-${f.key}`}><option value="">Choose…</option>{[...fieldOptions(f.key, f.type), ...(v && !fieldOptions(f.key, f.type).includes(v) ? [v] : [])].map((o) => <option key={o}>{o}</option>)}</select>;
  else input = <input id={`fid-${f.key}`} value={v || ""} onChange={(e) => put(e.target.value)} className={`${box} h-11`} data-testid={`fld-${f.key}`} />;
  const other = (f.type === "select" || f.type === "radio") && v === "Other";
  return (
    <div className="space-y-1.5">
      <label htmlFor={`fid-${f.key}`} className="block text-[14.5px] font-semibold">{f.label}{f.required && <span className="req-tag ml-1">Required</span>}</label>
      {input}
      {other && <input value={data[`${f.key}_other`] || ""} onChange={(e) => set({ ...data, [`${f.key}_other`]: e.target.value })} placeholder="Describe the other option (required)" className={`${box} h-11`} data-testid={`fld-${f.key}-other`} />}
      {f.key === "severity" && <Gauge value={v} />}
    </div>
  );
}

export function showValue(v) {
  if (v == null || v === "") return "Not answered";
  if (Array.isArray(v)) return v.length ? v.map((x) => (typeof x === "object" ? x.title || x.name || JSON.stringify(x) : x)).join(", ") : "Not answered";
  if (typeof v === "object") return v.name || v.title || JSON.stringify(v);
  return String(v);
}
