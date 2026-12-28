import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { CaretDown, CaretUp, CheckCircle, Clock, IdentificationBadge, Megaphone, MapPin, NavigationArrow, Package, PenNib, Phone, QrCode, ShieldCheck, ShieldWarning, XCircle } from "@phosphor-icons/react";
import { QRCodeSVG } from "qrcode.react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import api from "@/lib/api";
import { ProjectCard } from "@/components/siteops/ProjectCard";

const STATE = {
  cleared: { Icon: CheckCircle, cls: "bg-[#eef2ff] text-[#312e81] border-[#4338ca]" },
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
function Attention({ items, siteId, reload }) {
  const [decl, setDecl] = useState(null);
  return (
    <section className="rounded-2xl border border-border-subtle bg-surface p-5 sm:p-6" data-testid="today-attention">
      <div className="flex items-center gap-2"><h2 className="font-display text-[20px] font-semibold">Needs Your Attention</h2>
        {items.length > 0 && <span className="min-w-[26px] h-[26px] px-2 rounded-full bg-[#fbbf24] text-[#1e1b4b] text-[13px] font-bold inline-flex items-center justify-center" data-testid="attention-count">{items.length}</span>}</div>
      {items.length ? <ul className="mt-3 divide-y divide-border-subtle">{items.map((r, i) => {
        const btn = "h-10 px-4 rounded-md bg-brand text-ink-inverse text-[14px] font-semibold hover:bg-brand-hover whitespace-nowrap";
        return (
          <li key={r.key} className="py-3" data-testid={`attention-${r.key}`}>
            <div className="flex items-center gap-3 flex-wrap">
              <span className={`w-10 h-10 rounded-lg grid place-items-center shrink-0 ${r.warn ? "bg-[#fef7e0] text-warning" : "bg-brand-50 text-brand-700"}`}><r.Icon size={20} weight="duotone" /></span>
              <div className="flex-1 min-w-[180px]"><p className="font-semibold text-[15px]">{r.label}</p>{r.sub && <p className="text-[13px] text-ink-secondary">{r.sub}</p>}</div>
              {r.to ? <Link to={r.to} className={`${btn} inline-flex items-center`} data-testid={`attention-fix-${r.key}`}>{r.fix}</Link>
                : r.action?.type === "declaration" ? <button type="button" onClick={() => setDecl(decl === i ? null : i)} className={btn} data-testid={`attention-fix-${r.key}`}>{r.fix}</button>
                : r.action ? <button type="button" onClick={() => runFix(r, reload)} className={btn} data-testid={`attention-fix-${r.key}`}>{r.fix}</button> : null}
            </div>
            {decl === i && <Declaration siteId={siteId} onDone={reload} />}
          </li>);
      })}</ul> : <p className="mt-3 flex items-center gap-2 rounded-lg bg-brand-50 p-4 font-semibold" data-testid="today-all-clear"><CheckCircle size={22} weight="fill" className="text-brand" />You are all clear. Nothing needs doing.</p>}
    </section>
  );
}

// Today: one calm flow. Status and sign-in, quick actions, what needs attention, then project details folded away.
export default function TodayCards() {
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState(() => localStorage.getItem("sb_project") || "");
  const [extra, setExtra] = useState({});
  const [chooser, setChooser] = useState(false);
  const [more, setMore] = useState(false);
  const [pass, setPass] = useState(false);
  const load = useCallback(() => api.get(`/siteops/today${pick ? `?site_id=${pick}` : ""}`).then((r) => setD(r.data)).catch(() => setD(false)), [pick]);
  const loadExtra = useCallback(() => Promise.all([api.get("/me/credentials").catch(() => null), api.get("/packs/mine/list").catch(() => null), api.get("/swms-sign/mine").catch(() => null), api.get("/siteops/passport").catch(() => null)])
    .then(([c, p, s, q]) => setExtra({ creds: c?.data, packs: p?.data || [], swms: s?.data || [], passport: q?.data })), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadExtra(); }, [loadExtra]);
  const change = (sid) => { localStorage.setItem("sb_project", sid); setPick(sid); setChooser(false); };
  const reload = () => { load(); loadExtra(); };
  if (d === null) return <div className="h-48 rounded-2xl bg-surface-sunken animate-pulse" data-testid="today-loading" />;
  if (d === false) return null;
  const c = d.context, v = d.vocabulary || {}, p = c?.project;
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
  const items = (d.before_you_start || []).map((r, i) => ({ ...r, key: `bys-${i}`, Icon: ShieldWarning, warn: true, to: r.path }));
  (extra.swms || []).filter((x) => !x.signed && !items.some((i) => i.to?.endsWith(x.swms_id))).forEach((x) => items.push({ key: `swms-${x.swms_id}`, Icon: PenNib, warn: true, label: x.changed ? `SWMS changed: ${x.title}` : `Sign SWMS: ${x.title}`, sub: x.summary || `Version ${x.version}`, fix: "Read And Sign", to: `/dashboard/swms-sign/${x.swms_id}` }));
  (extra.packs || []).filter((x) => !x.complete).forEach((x) => items.push({ key: `pack-${x.pack_id}`, Icon: Package, label: x.title, sub: `${x.done} of ${x.total} done${x.start_date ? ` · starts ${new Date(x.start_date).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}` : ""}`, fix: "Open Pack", to: `/dashboard/packs/${x.pack_id}` }));
  const renew = (extra.creds?.credentials || []).filter((x) => x.can_renew);
  if (renew.length) for (let k = items.length - 1; k >= 0; k -= 1) if (items[k].kind === "credential") items.splice(k, 1);
  renew.forEach((x) => items.push({ key: `cred-${x.licence_id}`, Icon: IdentificationBadge, warn: x.status === "expired", label: `${x.type} ${x.status === "expired" ? "has expired" : "expires soon"}`, sub: "Retake the photo to renew", fix: "Renew", to: `/dashboard/my-credentials?renew=${x.licence_id}` }));
  const qb = "h-11 px-4 inline-flex items-center gap-2 rounded-md bg-white/12 border border-white/35 text-white text-[14px] font-semibold hover:bg-white/20";
  return (
    <div className="space-y-5" data-testid="today-cards">
      <section className="rounded-2xl bg-brand text-white p-5 sm:p-7 relative" data-testid="today-context">
        {c ? (
          <div className="grid lg:grid-cols-[1fr_auto] gap-5 items-end">
            <div className="min-w-0">
              <div className="flex items-center gap-3 flex-wrap">
                <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-white/80">{v.workplace} Today</p>
                {(d.projects || []).length > 1 && <button type="button" onClick={() => setChooser(!chooser)} className="h-8 px-3 rounded-full border border-white/45 bg-white/12 text-[13px] font-bold inline-flex items-center gap-1" data-testid="today-change">Change<CaretDown size={14} /></button>}
              </div>
              <p role="heading" aria-level={2} className="font-display text-[26px] sm:text-[32px] font-bold leading-tight mt-1" data-testid="today-context-title">{p?.project_name || c.name}</p>
              <p className="text-[15px] text-white/85 flex items-center gap-1.5 mt-1"><MapPin size={16} />{c.address}</p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <span className="bg-white rounded-full"><StateBadge state={d.clearance.state} label={d.clearance.label} testid="today-state" /></span>
                {d.signed_in && <span className="text-[14px] text-white/85" data-testid="today-signed-in">Signed in at {new Date(d.signed_in.occurred_at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}</span>}
              </div>
              {chooser && <ul className="mt-3 rounded-xl bg-white text-ink overflow-hidden max-w-md shadow-lg" data-testid="project-picker">{d.projects.map((x) => (
                <li key={x.site_id}><button type="button" onClick={() => change(x.site_id)} className={`w-full text-left px-4 min-h-[48px] hover:bg-brand-50 ${x.site_id === c.site_id ? "font-bold bg-brand-50" : ""}`} data-testid={`project-pick-${x.site_id}`}>{x.name}<span className="text-[13px] text-ink-secondary">{x.group === "upcoming" ? " · upcoming" : ""}</span></button></li>))}</ul>}
            </div>
            <div className="flex flex-col gap-3 lg:items-end">
              <button type="button" onClick={act} disabled={busy} className="h-12 px-7 rounded-lg bg-white text-brand text-[16px] font-bold hover:bg-brand-50 disabled:opacity-60" data-testid="today-primary-action">{busy ? "Saving…" : d.primary_action.label.replace(/\b\w/g, (m) => m.toUpperCase())}</button>
              <div className="flex flex-wrap gap-2">
                <a href={p?.navigate_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.address || c.name)}`} target="_blank" rel="noreferrer" className={qb} data-testid="today-navigate"><NavigationArrow size={16} />Directions</a>
                {p?.manager_phone && <a href={`tel:${p.manager_phone.replace(/\s/g, "")}`} className={qb} data-testid="today-call-manager"><Phone size={16} />Call Manager</a>}
                {extra.passport?.qr_code && <button type="button" onClick={() => setPass(true)} className={qb} data-testid="today-access-pass"><QrCode size={16} />Access Pass</button>}
              </div>
            </div>
          </div>
        ) : (
          <div><p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-white/80">Today</p>
            <p role="heading" aria-level={2} className="font-display text-[26px] font-bold mt-1" data-testid="today-nothing">No site scheduled today</p>
            <p className="text-[15px] text-white/85 mt-1">{d.nothing_scheduled}</p></div>
        )}
      </section>

      <Attention items={items} siteId={c?.site_id} reload={reload} />

      {p && (
        <section className="rounded-2xl border border-border-subtle bg-surface" data-testid="today-project">
          <button type="button" onClick={() => setMore(!more)} className="w-full flex items-center gap-3 p-5 text-left" data-testid="today-project-toggle">
            <div className="flex-1 min-w-0"><p className="font-display text-[20px] font-semibold">Project Details</p>
              <p className="text-[14px] text-ink-secondary truncate">{[p.client_name, p.start_date && `Starts ${new Date(p.start_date).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}`, p.access_hours, p.manager_name].filter(Boolean).join(" · ")}</p></div>
            {more ? <CaretUp size={20} /> : <CaretDown size={20} />}
          </button>
          {more && <div className="px-5 pb-5"><ProjectCard p={p} compact /></div>}
        </section>)}

      {d.notices.length > 0 && (
        <section className="rounded-2xl border border-border-subtle bg-surface p-5" data-testid="today-notices">
          <h2 className="font-display text-[20px] font-semibold flex items-center gap-2"><Megaphone size={22} aria-hidden="true" />Notices</h2>
          <ul className="mt-3 space-y-2">{d.notices.map((n) => (
            <li key={n.notice_id} className={`rounded-lg border p-3 ${n.read ? "border-border-subtle" : "border-[#fbbf24] bg-[#fef7e0]"}`}>
              <button type="button" className="text-left w-full" onClick={() => api.post(`/siteops/notices/${n.notice_id}/read`, { acknowledge: n.requires_ack }).then(load)} data-testid={`today-notice-${n.notice_id}`}>
                <p className="font-semibold">{n.read ? "" : "Unread · "}{n.title}</p><p className="text-[14px]">{n.body}</p></button></li>))}</ul>
        </section>)}

      <Dialog open={pass} onOpenChange={setPass}>
        <DialogContent className="max-w-sm rounded-2xl text-center" data-testid="access-pass-dialog">
          <DialogHeader><DialogTitle className="font-display text-2xl">Access Pass</DialogTitle></DialogHeader>
          {extra.passport?.qr_code && <div className="mx-auto bg-white p-3 rounded-xl border border-border-subtle"><QRCodeSVG value={extra.passport.qr_code} size={200} /></div>}
          <p className="font-semibold">{extra.passport?.name}</p><p className="text-[14px] text-ink-secondary">{[extra.passport?.job_title, extra.passport?.employer].filter(Boolean).join(" · ")}</p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
