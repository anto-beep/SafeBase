import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { CheckCircle, Clock, Megaphone, MapPin, NavigationArrow, Phone, ShieldCheck, ShieldWarning, Warning, XCircle } from "@phosphor-icons/react";
import api from "@/lib/api";

const STATE = {
  cleared: { Icon: CheckCircle, cls: "bg-[#dcfce7] text-[#14532d] border-[#14532d]" },
  cleared_with_conditions: { Icon: ShieldCheck, cls: "bg-warning-tint text-warning border-warning" },
  on_hold: { Icon: Clock, cls: "bg-warning-tint text-warning border-warning" },
  blocked: { Icon: XCircle, cls: "bg-[#fee2e2] text-[#7f1d1d] border-[#7f1d1d]" },
};
const errMsg = (e) => e?.response?.data?.detail?.message || e?.response?.data?.detail || "Something went wrong. Please try again.";

// Never colour alone: every state carries an icon and a word.
export function StateBadge({ state, label, testid }) {
  const s = STATE[state] || STATE.blocked;
  return <span className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-full border text-[14px] font-bold ${s.cls}`} data-testid={testid}><s.Icon size={18} weight="fill" aria-hidden="true" />{label}</span>;
}

export async function runFix(r, reload) {
  const a = r.action || {};
  try {
    if (a.type === "ack") await api.post("/siteops/ack", { doc_type: a.doc_type, doc_id: a.doc_id });
    else if (a.type === "notice") await api.post(`/siteops/notices/${a.notice_id}/read`, { acknowledge: true });
    else return false;
    toast.success("Done");
    reload();
    return true;
  } catch (e) { toast.error(errMsg(e)); return true; }
}

function Declaration({ siteId, onDone }) {
  const [restriction, setRestriction] = useState("");
  const send = async (outcome) => {
    try { await api.post("/siteops/declarations", { site_id: siteId, outcome, restriction }); toast.success("Declaration recorded"); onDone(); } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="mt-2 flex flex-wrap gap-2 items-center" data-testid="declaration-form">
      <button type="button" onClick={() => send("fit")} className="h-12 px-4 rounded-md bg-brand text-ink-inverse font-semibold" data-testid="declare-fit">I Am Fit For Work</button>
      <input value={restriction} onChange={(e) => setRestriction(e.target.value)} placeholder="Restriction in work terms, e.g. no work at height" className="h-12 px-3 rounded-md border border-border-strong flex-1 min-w-[200px]" data-testid="declare-restriction" />
      <button type="button" onClick={() => send("fit_with_restrictions")} className="h-12 px-4 rounded-md border border-border-strong font-semibold" data-testid="declare-restricted">Fit With Restrictions</button>
      <button type="button" onClick={() => send("not_fit")} className="h-12 px-4 rounded-md border border-danger text-danger font-semibold" data-testid="declare-not-fit">Not Fit Today</button>
    </div>
  );
}

export function BeforeYouStart({ items, siteId, reload }) {
  const [decl, setDecl] = useState(false);
  if (!items?.length) return null;
  return (
    <section className="rounded-lg border-2 border-warning bg-warning-tint p-5" data-testid="before-you-start">
      <h2 className="font-display text-[20px] font-semibold flex items-center gap-2"><ShieldWarning size={22} className="text-warning" aria-hidden="true" />Before You Start</h2>
      <ul className="mt-3 space-y-2">{items.map((r, i) => (
        <li key={i} className="rounded-md bg-surface border border-border-subtle p-3" data-testid={`bys-item-${r.kind}-${i}`}>
          <div className="flex items-center gap-3 flex-wrap">
            <p className="flex-1 font-semibold text-[15px] min-w-[180px]">{r.label}</p>
            {r.path ? <Link to={r.path} className="h-12 px-4 inline-flex items-center rounded-md bg-brand text-ink-inverse font-semibold" data-testid={`bys-fix-${i}`}>{r.fix}</Link>
              : r.action?.type === "declaration" ? <button type="button" onClick={() => setDecl(!decl)} className="h-12 px-4 rounded-md bg-brand text-ink-inverse font-semibold" data-testid={`bys-fix-${i}`}>{r.fix}</button>
              : r.action ? <button type="button" onClick={() => runFix(r, reload)} className="h-12 px-4 rounded-md bg-brand text-ink-inverse font-semibold" data-testid={`bys-fix-${i}`}>{r.fix}</button> : null}
          </div>
          {r.action?.type === "declaration" && decl && <Declaration siteId={siteId} onDone={reload} />}
        </li>))}</ul>
    </section>
  );
}

// Today: context, one primary action, blocking items only, report, credentials needing attention, notices.
export default function TodayCards() {
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.get("/siteops/today").then((r) => setD(r.data)).catch(() => setD(false)), []);
  useEffect(() => { load(); }, [load]);
  if (d === null) return <div className="h-40 rounded-lg bg-surface-sunken animate-pulse" data-testid="today-loading" />;
  if (d === false) return null;
  const c = d.context, v = d.vocabulary || {};
  const act = async () => {
    setBusy(true);
    try {
      const r = await api.post("/siteops/signin", { site_id: c.site_id, method: "tap_today", direction: d.primary_action.key === "sign_out" ? "out" : "in", client_event_id: `web_${Date.now()}` });
      const res = r.data.result;
      if (d.primary_action.key === "sign_out") toast.success("Signed out");
      else if (res === "blocked_recorded_present") toast.warning(`On site, not cleared to start: ${(r.data.event.gate_failures || []).map((x) => x.label).join("; ")}`);
      else toast.success(`${res === "cleared" ? "Cleared" : "Cleared with conditions"} at ${new Date(r.data.event.occurred_at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}`);
      load();
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-5" data-testid="today-cards">
      <section className="rounded-lg border-2 border-brand-100 bg-surface p-5 sm:p-6" data-testid="today-context">
        {c ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[14px] font-semibold text-ink-secondary">{v.workplace} today</p>
                <h2 className="font-display text-[24px] sm:text-[28px] font-bold leading-tight" data-testid="today-context-title">{[c.name, c.activity, c.zone].filter(Boolean).join(", ")}</h2>
                <p className="text-[15px] text-ink-secondary mt-1 flex items-center gap-1.5"><MapPin size={16} aria-hidden="true" />{c.address}{c.client ? ` · ${c.client}` : ""}</p>
              </div>
              <StateBadge state={d.clearance.state} label={d.clearance.label} testid="today-state" />
            </div>
            {d.clearance.state !== "cleared" && d.clearance.reasons.length > 0 && <p className="mt-3 text-[16px] font-semibold" data-testid="today-reason">{d.clearance.reasons[0].label}</p>}
            {d.clearance.conditions.map((x, i) => <p key={i} className="mt-1 text-[15px] text-warning font-semibold">{x.label}</p>)}
            {d.signed_in && <p className="mt-2 text-[15px] text-ink-secondary" data-testid="today-signed-in">Signed in at {new Date(d.signed_in.occurred_at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}{d.signed_in.gate_result === "blocked_recorded_present" ? ". On site, not cleared to start." : ""}</p>}
            <button type="button" onClick={act} disabled={busy} className="mt-4 w-full min-h-[80px] rounded-lg bg-brand text-ink-inverse text-[20px] font-bold hover:bg-brand-hover disabled:opacity-60 transition-[background-color] duration-150" data-testid="today-primary-action">{busy ? "Recording…" : d.primary_action.label}</button>
            <div className="mt-3 flex gap-2 flex-wrap">
              <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.address || c.name)}`} target="_blank" rel="noreferrer" className="h-12 px-4 inline-flex items-center gap-2 rounded-md border border-border-strong font-semibold" data-testid="today-navigate"><NavigationArrow size={18} aria-hidden="true" />Navigate</a>
              <Link to={`/dashboard/my-work/${c.site_id}`} className="h-12 px-4 inline-flex items-center gap-2 rounded-md border border-border-strong font-semibold" data-testid="today-details"><Phone size={18} aria-hidden="true" />Contacts And Details</Link>
            </div>
          </>
        ) : <p className="text-[17px]" data-testid="today-nothing">{d.nothing_scheduled}</p>}
      </section>
      <BeforeYouStart items={d.before_you_start} siteId={c?.site_id} reload={load} />
      <Link to="/dashboard/incidents/new" className="flex items-center justify-center gap-2 min-h-[80px] rounded-lg border-2 border-danger text-danger text-[20px] font-bold hover:bg-[#fee2e2]" data-testid="today-report"><Warning size={26} weight="fill" aria-hidden="true" />Report Incident, Hazard Or Near Miss</Link>
      {d.credentials.length > 0 && (
        <section className="rounded-lg border border-border-strong bg-surface p-5" data-testid="today-credentials">
          <h2 className="font-display text-[20px] font-semibold">My Credentials</h2>
          <ul className="mt-2 divide-y divide-border-subtle">{d.credentials.map((x) => (
            <li key={x.licence_id} className="py-2 flex items-center gap-3"><span className="flex-1 font-semibold">{String(x.licence_type || "").replace(/_/g, " ")}</span>
              <span className="text-[14px] font-semibold">{x.provenance.status === "pending" ? "Waiting for approval" : x.provenance.days_until_expiry < 0 ? `Expired ${-x.provenance.days_until_expiry} days ago` : `${x.provenance.days_until_expiry} days left`}</span></li>))}</ul>
          <Link to="/dashboard/passport" className="mt-3 h-12 px-4 inline-flex items-center rounded-md bg-brand text-ink-inverse font-semibold" data-testid="today-add-credential">Add A Licence Or Ticket</Link>
        </section>
      )}
      {d.notices.length > 0 && (
        <section className="rounded-lg border border-border-strong bg-surface p-5" data-testid="today-notices">
          <h2 className="font-display text-[20px] font-semibold flex items-center gap-2"><Megaphone size={20} aria-hidden="true" />Notices</h2>
          <ul className="mt-2 space-y-2">{d.notices.map((n) => (
            <li key={n.notice_id} className={`rounded-md p-3 border ${n.read ? "border-border-subtle" : "border-brand bg-brand-50"}`}>
              <button type="button" className="text-left w-full" onClick={() => api.post(`/siteops/notices/${n.notice_id}/read`, { acknowledge: n.requires_ack }).then(load)} data-testid={`today-notice-${n.notice_id}`}>
                <p className="font-semibold">{n.read ? "" : "Unread · "}{n.title}</p><p className="text-[14px] text-ink-secondary mt-1">{n.body}</p></button></li>))}</ul>
        </section>
      )}
    </div>
  );
}
