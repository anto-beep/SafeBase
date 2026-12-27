import { useEffect, useState } from "react";
import { Clock, DownloadSimple, ListChecks, Phone, ShieldCheck } from "@phosphor-icons/react";
import { toast } from "sonner";

import api from "@/lib/api";
import { useCapabilities } from "@/context/CapabilitiesContext";
import { useAuth } from "@/context/AuthContext";

const auDate = (iso) => (iso ? new Date(iso).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }) : "");

function Countdown({ ends }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t); }, []);
  const ms = Math.max(0, new Date(ends) - now);
  const d = Math.floor(ms / 86400000), h = Math.floor((ms % 86400000) / 3600000), m = Math.floor((ms % 3600000) / 60000);
  return <span className="font-mono font-semibold" data-testid="trial-countdown">{d} days {h} hours {m} minutes</span>;
}

export function TrialPanel() {
  const { caps } = useCapabilities() || {};
  const { user } = useAuth() || {};
  const ent = caps?.entitlement;
  const [hand, setHand] = useState(null);
  const [route, setRoute] = useState({ label: "", contact: "" });
  const state = ent?.account_state;
  const canManage = ["owner", "administrator"].includes(user?.policy_group) || user?.role === "owner" || ent?.financial;
  useEffect(() => {
    if (state !== "trial" && state !== "read_only") return;
    api.get("/trial/handover", { silent: true }).then((r) => { setHand(r.data); if (r.data.fallback_reporting_route) setRoute(r.data.fallback_reporting_route); }).catch(() => {});
  }, [state]);
  if (!ent || (state !== "trial" && state !== "read_only")) return null;
  const exportAll = async () => {
    try {
      const r = await api.post("/exports", null, { responseType: "blob" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(r.data); a.download = "safebase-export.zip"; a.click();
      toast.success("Export downloaded");
    } catch { toast.error("Export not available for your role"); }
  };
  const convert = async () => {
    try { const r = await api.post("/billing/subscription/checkout", { origin_url: window.location.origin, interval: ent.quote?.interval || "monthly" }); window.location.assign(r.data.checkout_url); }
    catch (e) { toast.error(e?.response?.data?.detail?.message || "Checkout is not available right now"); }
  };
  const saveRoute = () => api.put("/trial/fallback-route", route).then(() => toast.success("Fallback reporting route saved")).catch((e) => toast.error(e?.response?.data?.detail?.message || e?.response?.data?.detail || "Not saved"));
  return (
    <section className="rounded-xl border-2 border-brand-800 bg-surface p-6 space-y-4" data-testid="trial-panel">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-[22px] font-semibold flex items-center gap-2"><Clock size={22} aria-hidden="true" />{state === "trial" ? `${ent.tier[0].toUpperCase() + ent.tier.slice(1)} trial` : "Read only"}</h2>
          {state === "trial" ? (
            <p className="mt-1 text-[15px]">Time left: <Countdown ends={ent.trial.trial_ends_at} />. Ends {auDate(ent.trial.trial_ends_at)}. A$0 due today, no card needed.</p>
          ) : <p className="mt-1 text-[15px]" data-testid="trial-ended-note">The trial ended {auDate(ent.trial.trial_ends_at)}. Nothing was deleted and nobody owes anything. Exports stay open until {auDate(ent.trial.access_ends_at)}. Team access other than the owner ends {auDate(ent.trial.non_owner_ends_at)}.</p>}
          {state === "trial" && <p className="mt-1 text-[14px] text-ink-secondary" data-testid="trial-cutoff-note">At the cutoff SafeBase becomes read only for everyone. Records stay visible and exportable; new entries, sign-offs and reminders stop. There is no automatic charge.</p>}
          {ent.financial && ent.quote && <p className="mt-1 text-[14px]" data-testid="trial-quote">Your selected plan would be A${(ent.quote.total_cents / 100).toLocaleString("en-AU")} {ent.quote.interval === "annual" ? "a year" : "a month"} plus GST for {ent.quote.qty} {ent.dimensions.main.units}.</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {ent.financial && <button type="button" onClick={convert} className="h-11 px-4 inline-flex items-center rounded-md bg-brand-800 text-white font-semibold" data-testid="trial-convert">Start Paid Plan Today</button>}
          {canManage && <button type="button" onClick={exportAll} className="h-11 px-4 inline-flex items-center gap-2 rounded-md border-2 border-border-strong font-semibold" data-testid="trial-export"><DownloadSimple size={18} />Export Records</button>}
        </div>
      </div>
      {hand && (
        <div data-testid="trial-handover">
          <h3 className="font-semibold text-[16px] flex items-center gap-2"><ListChecks size={18} aria-hidden="true" />Handover list ({hand.items.length})</h3>
          {hand.items.length === 0 ? <p className="text-[14px] text-ink-secondary">Nothing open. Open incidents, overdue actions and expiring credentials appear here.</p> : (
            <ul className="mt-2 divide-y divide-border border border-border rounded-lg max-h-72 overflow-y-auto">
              {hand.items.map((i) => (
                <li key={`${i.type}-${i.id}`} className="px-3 py-2 text-[14px] flex flex-wrap gap-x-3">
                  <span className="font-semibold">{i.type}</span><span>{i.id}</span><span className="flex-1 min-w-[12ch] truncate">{i.title}</span>
                  <span className={i.unassigned ? "text-warning font-semibold" : "text-ink-secondary"}>{i.responsible || "Unassigned"}</span>{i.due && <span>Due {i.due}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {canManage && (
        <div className="grid md:grid-cols-[1fr_1fr_auto] gap-2 items-end" data-testid="trial-fallback">
          <label className="text-[14px] font-semibold">Fallback reporting route<span className="req-tag ml-1">Required</span>
            <input value={route.label} onChange={(e) => setRoute({ ...route, label: e.target.value })} className="mt-1 w-full h-10 px-3 rounded-md border border-border-strong font-normal" placeholder="Report urgent incidents to the site supervisor" data-testid="trial-fallback-label" /></label>
          <label className="text-[14px] font-semibold">Role contact<span className="req-tag ml-1">Required</span>
            <input value={route.contact} onChange={(e) => setRoute({ ...route, contact: e.target.value })} className="mt-1 w-full h-10 px-3 rounded-md border border-border-strong font-normal" placeholder="Site supervisor, main office line" data-testid="trial-fallback-contact" /></label>
          <button type="button" onClick={saveRoute} className="h-10 px-4 rounded-md border-2 border-border-strong font-semibold inline-flex items-center gap-2" data-testid="trial-fallback-save"><Phone size={16} />Save Route</button>
        </div>
      )}
      <p className="text-[13px] text-ink-secondary flex items-center gap-1.5"><ShieldCheck size={16} aria-hidden="true" />SafeBase support does not monitor emergencies. Workers follow this route if SafeBase is unavailable.</p>
    </section>
  );
}
