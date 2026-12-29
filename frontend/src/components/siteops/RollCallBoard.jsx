import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import api from "@/lib/api";

const err = (e) => toast.error(e?.response?.data?.detail?.message || (typeof e?.response?.data?.detail === "string" ? e.response.data.detail : "That did not work"));
const STATUS = { safe: ["Safe", "bg-[#eef2ff] text-[#312e81]"], missing: ["Missing", "bg-[#fee2e2] text-[#7f1d1d]"], off_site: ["Off Site", "bg-surface-sunken"] };

// Big-button roll-call. One tap per person: Safe, Missing or Off Site.
export function RollCallBoard({ site, canStart = true }) {
  const [rc, setRc] = useState(null);
  const [info, setInfo] = useState(null);
  const load = useCallback(() => api.get(`/siteops/sites/${site}/rollcall/active`).then((r) => { setInfo(r.data); setRc(r.data.rollcall); }).catch(() => {}), [site]);
  useEffect(() => { load(); const t = setInterval(load, 8000); return () => clearInterval(t); }, [load]);
  const start = async (drill) => { try { setRc((await api.post(`/siteops/sites/${site}/evacuation`, { drill })).data); load(); toast.success(drill ? "Drill started" : "Evacuation alert sent"); } catch (e) { err(e); } };
  const mark = async (k, status) => { try { setRc((await api.post(`/siteops/rollcalls/${rc.rollcall_id}/account`, { person_key: k, status })).data); } catch (e) { err(e); } };
  const end = async () => { try { const r = (await api.post(`/siteops/rollcalls/${rc.rollcall_id}/end`)).data; toast.success(`Roll-call closed: ${r.report.accounted} of ${r.report.people} accounted for in ${r.report.minutes} minutes`); setRc(null); } catch (e) { err(e); } };
  if (!info) return null;
  if (!rc) return canStart && info.can_run ? (
    <div className="flex flex-wrap gap-2" data-testid="rollcall-start">
      <button type="button" className="h-12 px-5 rounded-md border border-border-strong font-semibold" onClick={() => start(true)} data-testid="rollcall-drill">Start Drill</button>
      <button type="button" className="h-12 px-5 rounded-md bg-danger text-white font-bold" onClick={() => start(false)} data-testid="rollcall-evacuate">Start Evacuation</button>
    </div>) : null;
  const c = rc.counts || {};
  const left = rc.people.filter((p) => !p.status);
  return (
    <section className="rounded-lg border-2 border-danger bg-surface p-5 space-y-4" data-testid="rollcall-panel">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-[13px] font-bold uppercase tracking-wider text-danger">{rc.drill ? "Drill" : "Evacuation"} Roll-Call</p>
          <h2 className="font-display text-[26px] font-bold" data-testid="rollcall-count">{left.length} Still To Check</h2>
          <p className="text-[14px] text-ink-secondary">Muster point: {info.muster_point || "as signposted"}</p></div>
        <div className="flex gap-2 text-[14px] font-semibold" data-testid="rollcall-totals"><span className="px-3 py-1 rounded-full bg-[#eef2ff]">Safe {c.safe || 0}</span><span className="px-3 py-1 rounded-full bg-[#fee2e2]">Missing {c.missing || 0}</span><span className="px-3 py-1 rounded-full bg-surface-sunken">Off Site {c.off_site || 0}</span></div>
      </div>
      <ul className="space-y-2">{[...rc.people].sort((a, b) => !!a.status - !!b.status).map((p) => (
        <li key={p.person_key} className="rounded-lg border border-border-subtle p-3 flex flex-wrap items-center gap-2" data-testid={`rollcall-row-${p.person_key}`}>
          <span className="flex-1 min-w-[140px] text-[18px] font-semibold">{p.name}{p.note && <span className="block text-[13px] font-normal text-ink-secondary" data-testid={`rollcall-note-${p.person_key}`}>{p.note}</span>}</span>
          {p.status ? <><span className={`px-3 h-10 inline-flex items-center rounded-md font-bold ${STATUS[p.status][1]}`}>{STATUS[p.status][0]}</span>
            <button type="button" className="h-10 px-3 rounded-md border border-border-strong text-[14px]" onClick={() => mark(p.person_key, "undo")} data-testid={`rollcall-undo-${p.person_key}`}>Undo</button></> :
            <><button type="button" className="h-14 px-6 rounded-md bg-[#4338ca] text-white text-[18px] font-bold" onClick={() => mark(p.person_key, "safe")} data-testid={`rollcall-mark-${p.person_key}`}>Safe</button>
              <button type="button" className="h-14 px-5 rounded-md bg-danger text-white text-[18px] font-bold" onClick={() => mark(p.person_key, "missing")} data-testid={`rollcall-missing-${p.person_key}`}>Missing</button>
              <button type="button" className="h-14 px-4 rounded-md border border-border-strong text-[16px] font-semibold" onClick={() => mark(p.person_key, "off_site")} data-testid={`rollcall-offsite-${p.person_key}`}>Off Site</button></>}
        </li>))}</ul>
      {!rc.people.length && <p>No one was signed in when the roll-call started.</p>}
      <button type="button" className="h-12 px-5 rounded-md border border-border-strong font-semibold" onClick={end} data-testid="rollcall-end">End Roll-Call</button>
    </section>
  );
}
