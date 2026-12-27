import { useEffect, useState } from "react";
import api from "@/lib/api";
import PageHeader from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { notify, fmtDate } from "@/lib/notify";
import { Field, errText, inputCls, usePolicy } from "@/lib/usePolicy";
import DeleteDialog from "@/components/DeleteDialog";

export default function SitePolicies() {
  const [d, setD] = useState(null);
  const [users, setUsers] = useState([]);
  const [biz, setBiz] = useState(null);
  const [ov, setOv] = useState(null);
  const [del, setDel] = useState(null);
  const pol = usePolicy();
  const load = () => api.get("/policies/inheritance").then((r) => setD(r.data));
  useEffect(() => { load(); api.get("/policy/users").then((r) => setUsers(r.data.users)).catch(() => {}); }, []);
  const openBiz = async (key) => { const r = await api.post(`/policies/business/${key}/preview`); setBiz({ key, value: d.business[key], impact: r.data }); };
  const saveBiz = async () => { try { const r = await api.put(`/policies/business/${biz.key}`, { value: biz.value }); notify("edited", "Business policy changed", `${r.data.sites_affected} sites follow it. ${r.data.overridden_sites.length} keep their override.`); setBiz(null); load(); } catch (e) { notify("gap", "Not saved", errText(e)); } };
  const saveOv = async () => { try { await api.put(`/sites/${ov.site.site_id}/policy-overrides/${ov.key}`, { value: ov.value, reason: ov.reason }); notify("edited", `${ov.site.name} overridden`, "The reason is recorded."); setOv(null); load(); } catch (e) { notify("gap", "Not saved", errText(e)); } };
  const revert = async (s, k) => { await api.post(`/sites/${s.site_id}/policy-overrides/${k}/revert`, { reason: "Reverted to business setting" }); notify("edited", `${s.name} follows the business again`, d.policies[k].label); load(); };
  const setMgr = async (s, uid) => { try { await api.put(`/sites/${s.site_id}/manager`, { user_id: uid }); notify("edited", "Site manager set", `${s.name} forms now fill the site manager.`); load(); } catch (e) { notify("gap", "Not saved", errText(e)); } };
  if (!d) return <div className="h-40 rounded-lg bg-surface-sunken animate-pulse" />;
  return (
    <div data-testid="site-policies-page">
      <PageHeader title="Site Policies" context="Set a policy once for the business. Every site inherits it unless a site overrides it with a recorded reason." />
      <div className="surface-card overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead className="bg-surface-sunken text-left"><tr><th className="px-3 py-2">Site</th>{Object.entries(d.policies).map(([k, p]) => <th key={k} className="px-3 py-2">{p.label}</th>)}</tr></thead>
          <tbody>
            <tr className="border-t border-border-subtle bg-brand-50/40"><td className="px-3 py-2 font-semibold">Business</td>{Object.keys(d.policies).map((k) => <td key={k} className="px-3 py-2"><button type="button" disabled={!pol.caps.includes("override")} onClick={() => openBiz(k)} className="text-left font-semibold text-brand-800 hover:underline disabled:no-underline" data-testid={`biz-policy-${k}`}>{d.business[k]}</button></td>)}</tr>
            {d.sites.map((s) => (
              <tr key={s.site_id} className="border-t border-border-subtle align-top" data-testid={`site-policy-row-${s.site_id}`}>
                <td className="px-3 py-2"><p className="font-semibold">{s.name}</p>
                  {pol.caps.includes("manage_people") ? <select className={`${inputCls} h-8 mt-1 text-[12px]`} value={s.manager_user_id || ""} onChange={(e) => setMgr(s, e.target.value)} data-testid={`site-manager-${s.site_id}`}><option value="">No site manager</option>{users.map((u) => <option key={u.user_id} value={u.user_id}>{u.name}</option>)}</select> : <p className="text-ink-muted">{s.manager_name || "No site manager"}</p>}
                  {pol.can_edit && <button type="button" className="mt-1 text-[12px] text-danger" onClick={() => setDel(s.site_id)} data-testid={`site-archive-${s.site_id}`}>Archive Site</button>}
                </td>
                {Object.keys(d.policies).map((k) => {
                  const v = s.values[k];
                  return <td key={k} className="px-3 py-2">
                    <p className={v.source === "override" ? "font-semibold" : "text-ink-secondary"}>{v.value}</p>
                    <p className="text-[11px] text-ink-muted" data-testid={`site-policy-src-${s.site_id}-${k}`}>{v.source === "override" ? `Overridden by ${v.by_name} on ${fmtDate(v.at)}: ${v.reason}` : "Inherited from business"}</p>
                    {pol.can_edit && <div className="flex gap-2 mt-1 text-[12px]"><button type="button" className="text-brand-700" onClick={() => setOv({ site: s, key: k, value: v.value, reason: "" })} data-testid={`site-override-${s.site_id}-${k}`}>Override</button>{v.source === "override" && <button type="button" className="text-ink-muted" onClick={() => revert(s, k)} data-testid={`site-revert-${s.site_id}-${k}`}>Use business setting</button>}</div>}
                  </td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {d.sites.length === 0 && <p className="p-4 text-ink-muted">No sites yet.</p>}
      </div>
      <Dialog open={!!biz} onOpenChange={() => setBiz(null)}>
        <DialogContent className="bg-surface" data-testid="biz-policy-dialog">{biz && <>
          <DialogHeader><DialogTitle>{d.policies[biz.key].label}</DialogTitle></DialogHeader>
          <Field label="Business setting" required><input className={inputCls} value={biz.value} onChange={(e) => setBiz({ ...biz, value: e.target.value })} data-testid="biz-policy-value" /></Field>
          <p className="text-[13.5px] text-ink-secondary" data-testid="biz-policy-impact">This changes {biz.impact.sites_affected} sites. {biz.impact.overridden_sites.length > 0 ? `${biz.impact.overridden_sites.join(", ")} keep their own override.` : "No site overrides it."}</p>
          <Button onClick={saveBiz} data-testid="biz-policy-save">Apply To Business</Button>
        </>}</DialogContent>
      </Dialog>
      <Dialog open={!!ov} onOpenChange={() => setOv(null)}>
        <DialogContent className="bg-surface" data-testid="site-override-dialog">{ov && <>
          <DialogHeader><DialogTitle>Override For {ov.site.name}</DialogTitle></DialogHeader>
          <Field label={d.policies[ov.key].label} required><input className={inputCls} value={ov.value} onChange={(e) => setOv({ ...ov, value: e.target.value })} data-testid="override-value" /></Field>
          <Field label="Why this site is different" required><textarea rows={3} className={`${inputCls} h-auto py-2`} value={ov.reason} onChange={(e) => setOv({ ...ov, reason: e.target.value })} data-testid="override-reason" /></Field>
          <Button onClick={saveOv} disabled={!ov.reason.trim()} data-testid="override-save">Save Override</Button>
        </>}</DialogContent>
      </Dialog>
      <DeleteDialog type="site" id={del} open={!!del} onClose={() => setDel(null)} onDone={load} />
    </div>
  );
}
