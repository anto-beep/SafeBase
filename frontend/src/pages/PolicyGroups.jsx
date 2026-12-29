import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import api from "@/lib/api";
import PageHeader from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { notify } from "@/lib/notify";
import { Tabs, errText, inputCls, usePolicy } from "@/lib/usePolicy";
import { DateInput } from "@/components/DateInput";

const CH = { in_app: "In app", push: "Push", sms: "SMS", email: "Email", daily_digest: "Daily digest", weekly_digest: "Weekly digest" };

function GroupCard({ g, all, canEdit, onSaved }) {
  const [caps, setCaps] = useState(g.caps);
  const [editing, setEditing] = useState(false);
  const editable = canEdit && g.key !== "owner";
  const save = async (body) => {
    try { await api.put(`/policy/groups/${g.key}`, body); notify("saved", `${g.label} permissions saved`, "People in this group get the new permissions on their next request."); setEditing(false); onSaved(); }
    catch (e) { notify("gap", "Not saved", errText(e)); }
  };
  return (
    <li className="surface-card p-5" data-testid={`group-${g.key}`}>
      <div className="flex items-start gap-2"><p className="font-semibold flex-1">{g.label}</p>{g.customised && <span className="text-[12px] font-semibold px-2 py-0.5 rounded bg-amber-100 text-amber-900" data-testid={`group-custom-${g.key}`}>Customised</span>}</div>
      <p className="mt-1 text-[13px] text-ink-secondary">{g.summary}</p>
      {editing ? (
        <div className="mt-3 space-y-1.5" data-testid={`group-edit-${g.key}`}>
          {Object.entries(all).map(([k, l]) => <label key={k} className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={caps.includes(k)} onChange={() => setCaps(caps.includes(k) ? caps.filter((x) => x !== k) : [...caps, k])} data-testid={`group-cap-${g.key}-${k}`} />{l}</label>)}
          <div className="pt-2 flex flex-wrap gap-2"><Button size="sm" onClick={() => save({ caps })} data-testid={`group-save-${g.key}`}>Save Permissions</Button><Button size="sm" variant="outline" onClick={() => { setCaps(g.caps); setEditing(false); }}>Cancel</Button>{g.customised && <Button size="sm" variant="outline" onClick={() => save({ reset: true })} data-testid={`group-reset-${g.key}`}>Reset to Default</Button>}</div>
        </div>
      ) : <>
        <p className="mt-3 text-[12px] font-semibold text-ink-muted">Can</p>
        <ul className="text-[13px] list-disc pl-5">{g.permissions.map((x) => <li key={x}>{x}</li>)}</ul>
        {editable && <Button size="sm" variant="outline" className="mt-3" onClick={() => { setCaps(g.caps); setEditing(true); }} data-testid={`group-edit-btn-${g.key}`}>Edit Permissions</Button>}
      </>}
      <p className="mt-3 text-[12px] font-semibold text-ink-muted">People in this group ({g.audience.length})</p>
      <p className="text-[13px]">{g.audience.map((a) => a.name).join(", ") || "Nobody yet"}</p>
    </li>
  );
}

function Groups() {
  const [d, setD] = useState(null);
  const load = () => api.get("/policy/groups").then((r) => setD(r.data));
  useEffect(() => { load(); }, []);
  return (
    <div className="space-y-6">
      {d?.can_edit && <p className="text-[14px] text-ink-secondary" data-testid="groups-edit-note">As the owner or an admin you can change what each group is allowed to do. The owner group always keeps every permission.</p>}
      <ul className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {d?.groups.map((g) => <GroupCard key={`${g.key}-${g.caps.join()}`} g={g} all={d.all_caps} canEdit={d.can_edit} onSaved={load} />)}
      </ul>
      {d && <div className="surface-card p-5" data-testid="separation-duties">
        <p className="font-semibold">Separation Of Duties, Always On</p>
        <ul className="mt-2 text-[13.5px] list-disc pl-5">{d.separation_of_duties.map((x) => <li key={x}>{x}</li>)}</ul>
        {d.one_person_business && <p className="mt-2 text-[13px] text-warning">You are the only person in this business, so approvals are recorded as self approved with a visible note.</p>}
      </div>}
    </div>
  );
}

function People() {
  const [rows, setRows] = useState([]);
  const [sites, setSites] = useState([]);
  const load = () => api.get("/policy/users").then((r) => setRows(r.data.users));
  useEffect(() => { load(); api.get("/sites").then((r) => setSites(r.data)); }, []);
  const save = async (u, patch) => {
    try { await api.put(`/policy/users/${u.user_id}`, { policy_group: u.policy_group, site_ids: u.site_ids, access_expires_at: u.access_expires_at, extra_groups: (u.role_profiles || []).filter((x) => x !== u.policy_group), ...patch }); notify("edited", `${u.name} updated`, "Their access changes on their next request."); load(); }
    catch (e) { notify("gap", "Not changed", errText(e)); }
  };
  return (
    <div className="surface-card overflow-x-auto" data-testid="policy-users">
      <table className="w-full text-[13.5px]"><thead className="bg-surface-sunken text-left"><tr>{["Person", "Policy group", "Extra Profiles", "Sites", "Access ends"].map((h) => <th key={h} className="px-4 py-2 font-semibold">{h}</th>)}</tr></thead>
        <tbody>{rows.map((u) => (
          <tr key={u.user_id} className="border-t border-border-subtle align-top" data-testid={`policy-user-${u.user_id}`}>
            <td className="px-4 py-3"><p className="font-semibold">{u.name}</p><p className="text-ink-muted">{u.email}</p></td>
            <td className="px-4 py-3">{u.policy_group === "owner" ? "Owner or officer" : (
              <select className={inputCls} value={u.policy_group} onChange={(e) => save(u, { policy_group: e.target.value })} data-testid={`policy-group-${u.user_id}`}>
                {[["administrator", "Administrator"], ["safety_manager", "Safety or quality manager"], ["site_manager", "Site manager"], ["supervisor", "Supervisor"], ["worker", "Worker"], ["billing_manager", "Billing manager"], ["external", "External or read only"]].map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>)}</td>
            <td className="px-4 py-3">{u.policy_group === "owner" ? "Not needed" : (
              <div className="flex flex-wrap gap-1" data-testid={`policy-extra-${u.user_id}`}>{[["administrator", "Administrator"], ["safety_manager", "Safety Manager"], ["site_manager", "Site Manager"], ["supervisor", "Supervisor"], ["worker", "Worker"]].filter(([k]) => k !== u.policy_group).map(([k, l]) => {
                const extra = (u.role_profiles || []).filter((x) => x !== u.policy_group);
                const on = extra.includes(k);
                return <button key={k} type="button" onClick={() => save(u, { extra_groups: on ? extra.filter((x) => x !== k) : [...extra, k] })} className={`h-7 px-2 rounded-sm text-[12px] border ${on ? "bg-brand-50 border-brand text-brand-800 font-semibold" : "border-border-subtle"}`} data-testid={`policy-extra-${u.user_id}-${k}`}>{l}</button>;
              })}</div>)}</td>
            <td className="px-4 py-3">{["site_manager", "supervisor", "worker", "external"].includes(u.policy_group) ? (
              <div className="flex flex-wrap gap-1">{sites.map((s) => {
                const on = u.site_ids.includes(s.site_id);
                return <button key={s.site_id} type="button" onClick={() => save(u, { site_ids: on ? u.site_ids.filter((x) => x !== s.site_id) : [...u.site_ids, s.site_id] })} className={`h-7 px-2 rounded-sm text-[12px] border ${on ? "bg-brand-50 border-brand text-brand-800" : "border-border-subtle"}`} data-testid={`policy-site-${u.user_id}-${s.site_id}`}>{s.name}</button>;
              })}{sites.length === 0 && <span className="text-ink-muted">No sites yet</span>}</div>) : "Every site"}</td>
            <td className="px-4 py-3">{u.policy_group === "external" ? <DateInput className={inputCls} value={(u.access_expires_at || "").slice(0, 10)} onChange={(e) => save(u, { access_expires_at: e.target.value })} data-testid={`policy-exp-${u.user_id}`} /> : "No end date"}</td>
          </tr>))}</tbody></table>
    </div>
  );
}

function Routing() {
  const [d, setD] = useState(null);
  const pol = usePolicy();
  const load = () => api.get("/policy/routing").then((r) => setD(r.data));
  useEffect(() => { load(); }, []);
  const toggle = (g, e, c) => {
    const cur = d.routing[g][e] || [];
    setD({ ...d, routing: { ...d.routing, [g]: { ...d.routing[g], [e]: cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c] } } });
  };
  const save = async () => { try { await api.put("/policy/routing", { routing: d.routing, escalation_hours: d.escalation_hours }); notify("saved", "Routing saved", "New alerts follow these rules."); } catch (e) { notify("gap", "Not saved", errText(e)); } };
  if (!d) return null;
  const groups = ["supervisor", "site_manager", "safety_manager", "owner", "worker"];
  return (
    <div className="space-y-4">
      <div className="surface-card overflow-x-auto" data-testid="routing-matrix">
        <table className="w-full text-[12.5px]"><thead className="bg-surface-sunken text-left"><tr><th className="px-3 py-2">Event</th>{groups.map((g) => <th key={g} className="px-3 py-2 capitalize">{g.replace("_", " ")}</th>)}<th className="px-3 py-2">Escalate after (hours)</th></tr></thead>
          <tbody>{Object.entries(d.events).map(([e, m]) => (
            <tr key={e} className="border-t border-border-subtle align-top">
              <td className="px-3 py-2"><p className="font-semibold">{m.label}</p>{m.legal && <p className="text-[11px] text-warning">Legal obligation, cannot be switched off</p>}</td>
              {groups.map((g) => <td key={g} className="px-3 py-2"><div className="flex flex-col gap-0.5">{d.channels.map((c) => <label key={c} className="inline-flex items-center gap-1"><input type="checkbox" disabled={!pol.caps.includes("override")} checked={(d.routing[g][e] || []).includes(c)} onChange={() => toggle(g, e, c)} data-testid={`route-${g}-${e}-${c}`} />{CH[c]}</label>)}</div></td>)}
              <td className="px-3 py-2"><input type="number" min="0.25" step="0.25" className={`${inputCls} w-20`} value={d.escalation_hours[e]} onChange={(ev) => setD({ ...d, escalation_hours: { ...d.escalation_hours, [e]: ev.target.value } })} data-testid={`escalate-${e}`} /></td>
            </tr>))}</tbody></table>
      </div>
      {pol.caps.includes("override") && <Button onClick={save} data-testid="routing-save">Save Routing</Button>}
      <p className="text-[13px] text-ink-muted">Alerts go to the people at the starting tier for the site involved, then move up one tier each time the interval passes without acknowledgement: worker, supervisor, site manager, safety manager, owner.</p>
    </div>
  );
}

function Alerts() {
  const [rows, setRows] = useState([]);
  const load = () => api.get("/alerts").then((r) => setRows(r.data.alerts));
  useEffect(() => { api.post("/alerts/escalate", null, { silent: true }).finally(load); }, []);
  const ack = async (a) => { await api.post(`/alerts/${a.alert_id}/ack`); load(); };
  return (
    <ul className="space-y-3" data-testid="alerts-list">
      {rows.length === 0 && <li className="text-ink-muted text-[14px]">No routed alerts.</li>}
      {rows.map((a) => (
        <li key={a.alert_id} className="surface-card p-4 flex flex-wrap items-center gap-3" data-testid={`alert-${a.alert_id}`}>
          <div><p className="font-semibold">{a.title}</p><p className="text-[12.5px] text-ink-muted">Now with {a.tier.replace("_", " ")} · {a.history.map((h) => `${h.tier.replace("_", " ")}: ${h.recipients.join(", ") || "nobody"}`).join(" → ")}</p></div>
          {a.status === "open" ? <Button size="sm" className="ml-auto" onClick={() => ack(a)} data-testid={`alert-ack-${a.alert_id}`}>Acknowledge</Button> : <span className="ml-auto text-[12.5px] text-success">Acknowledged by {a.acknowledged_by}</span>}
        </li>
      ))}
    </ul>
  );
}

function MyChannels() {
  const [d, setD] = useState(null);
  useEffect(() => { api.get("/policy/my-channels").then((r) => setD(r.data)); }, []);
  const toggle = async (ev, c) => {
    const next = ev.channels.includes(c) ? ev.channels.filter((x) => x !== c) : [...ev.channels, c];
    try { const r = await api.put("/policy/my-channels", { channels: { ...Object.fromEntries(d.events.map((e) => [e.key, e.channels])), [ev.key]: next } }); setD(r.data); }
    catch (e) { notify("gap", "Not changed", errText(e)); }
  };
  return (
    <ul className="space-y-3" data-testid="my-channels">
      {d?.events.map((ev) => (
        <li key={ev.key} className="surface-card p-4">
          <p className="font-semibold">{ev.label}{ev.legal && <span className="ml-2 text-[11.5px] text-warning">Move it, but it cannot be switched off</span>}</p>
          <div className="mt-2 flex flex-wrap gap-3 text-[13px]">{d.all_channels.map((c) => <label key={c} className="inline-flex items-center gap-1"><input type="checkbox" checked={ev.channels.includes(c)} onChange={() => toggle(ev, c)} data-testid={`my-${ev.key}-${c}`} />{CH[c]}</label>)}</div>
        </li>
      ))}
    </ul>
  );
}

export default function PolicyGroups() {
  const [sp, setSp] = useSearchParams();
  const tab = sp.get("tab") || "groups";
  const pol = usePolicy();
  const tabs = [["groups", "Policy Groups"], ...(pol.caps.includes("manage_people") ? [["people", "People And Sites"]] : []), ["routing", "Alert Routing"], ["alerts", "Routed Alerts"], ["mine", "My Channels"]];
  return (
    <div data-testid="policy-groups-page">
      <PageHeader title="Access And Alerts" context="Six policy groups decide what each person can do. A location overlay decides where. Alerts follow the same lines." />
      <Tabs value={tab} onChange={(t) => setSp({ tab: t })} tabs={tabs} testid="policy-tabs" />
      {tab === "groups" && <Groups />}
      {tab === "people" && <People />}
      {tab === "routing" && <Routing />}
      {tab === "alerts" && <Alerts />}
      {tab === "mine" && <MyChannels />}
    </div>
  );
}
