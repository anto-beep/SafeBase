import { useEffect, useState } from "react";
import { toast } from "sonner";
import { UserPlus } from "@phosphor-icons/react";
import api from "@/lib/api";

const Chip = ({ on, onClick, children, testid }) => (
  <button type="button" onClick={onClick} aria-pressed={on} data-testid={testid}
    className={`h-9 px-3.5 rounded-full border text-[14px] font-medium transition-colors ${on ? "bg-brand text-white border-brand" : "border-border-strong hover:bg-surface-hover"}`}>{children}</button>
);

function Rule({ p, roles, sites, onSave }) {
  const st = p.starter;
  const save = (patch) => onSave(p.program_id, { ...st, ...patch });
  const toggle = (k, v) => save({ [k]: st[k].includes(v) ? st[k].filter((x) => x !== v) : [...st[k], v] });
  return (
    <li className={`rounded-xl border p-4 md:p-5 ${st.enabled ? "border-brand-300 bg-brand-50/40" : "border-border-subtle"}`} data-testid={`starter-rule-${p.program_id}`}>
      <label className="flex items-start gap-3 cursor-pointer">
        <input type="checkbox" className="mt-1 h-5 w-5 accent-[#4338ca]" checked={st.enabled} disabled={!p.ready} onChange={(e) => save({ enabled: e.target.checked })} data-testid={`starter-toggle-${p.program_id}`} />
        <span className="min-w-0"><span className="block font-semibold text-[16px]">{p.title}</span>
          <span className="block text-[14px] text-ink-secondary">{p.ready ? `Due ${p.due_days} days after they join${p.site ? ` · ${p.site}` : ""}` : "Add a step or question before using this for new starters"}</span></span>
      </label>
      {st.enabled && (
        <div className="mt-4 pl-8 space-y-3">
          <div><p className="text-[13.5px] font-semibold text-ink-secondary mb-2">Roles {st.groups.length === 0 && <span className="font-normal">· everyone who joins</span>}</p>
            <div className="flex flex-wrap gap-2">{roles.map((r) => <Chip key={r.key} on={st.groups.includes(r.key)} onClick={() => toggle("groups", r.key)} testid={`starter-role-${p.program_id}-${r.key}`}>{r.label}</Chip>)}</div></div>
          {sites.length > 0 && <div><p className="text-[13.5px] font-semibold text-ink-secondary mb-2">Sites {st.site_ids.length === 0 && <span className="font-normal">· all sites</span>}</p>
            <div className="flex flex-wrap gap-2">{sites.map((s) => <Chip key={s.site_id} on={st.site_ids.includes(s.site_id)} onClick={() => toggle("site_ids", s.site_id)} testid={`starter-site-${p.program_id}-${s.site_id}`}>{s.name}</Chip>)}</div></div>}
        </div>
      )}
    </li>
  );
}

// Inductions each new person is given automatically when they accept their invitation.
export default function StarterInductions({ sites = [] }) {
  const [d, setD] = useState(null);
  const load = () => api.get("/inductions/starter-rules").then((r) => setD(r.data)).catch(() => setD(false));
  useEffect(() => { load(); }, []);
  const onSave = (pid, st) => api.put(`/inductions/starter-rules/${pid}`, { enabled: st.enabled, groups: st.groups, site_ids: st.site_ids })
    .then(() => { toast.success("New starter inductions updated"); load(); })
    .catch((e) => toast.error(e?.response?.data?.detail || "Not saved"));
  if (d === false) return null;
  const on = d?.programs.filter((p) => p.starter.enabled).length || 0;
  return (
    <section className="bg-surface border border-border-subtle rounded-2xl p-5 md:p-6 shadow-xs" data-testid="starter-inductions">
      <div className="flex flex-wrap items-start gap-3">
        <span className="w-11 h-11 rounded-xl bg-brand-50 text-brand-700 inline-flex items-center justify-center shrink-0"><UserPlus size={22} weight="duotone" aria-hidden="true" /></span>
        <div className="flex-1 min-w-0"><h2 className="font-display text-[22px] font-semibold">New Starter Inductions</h2>
          <p className="text-[15px] text-ink-secondary">Choose the inductions each new person must complete. They are assigned automatically, with an in-app message and email, as soon as the person accepts their invitation and gets access.</p></div>
        <span className="text-[14px] font-semibold text-brand-800" data-testid="starter-count">{d ? `${on} selected` : "Loading"}</span>
      </div>
      {d && d.programs.length === 0 && <p className="mt-4 text-ink-secondary">Create an induction first, then choose it here.</p>}
      {d && d.programs.length > 0 && <ul className="mt-5 space-y-3">{d.programs.map((p) => <Rule key={p.program_id} p={p} roles={d.roles} sites={sites} onSave={onSave} />)}</ul>}
    </section>
  );
}
