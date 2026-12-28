import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { CreditCard, Receipt, ClockCounterClockwise, ArrowsLeftRight } from "@phosphor-icons/react";

import api from "@/lib/api";
import { errText } from "@/lib/usePolicy";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCapabilities } from "@/context/CapabilitiesContext";

const aud = (c) => (c == null ? "" : `A$${(c / 100).toLocaleString("en-AU", { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`);
const day = (iso) => (iso ? new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "Not set");
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");
const Card = ({ title, icon: Icon, children, testid }) => (
  <section className="rounded-xl border border-border bg-surface p-5" data-testid={testid}>
    <h3 className="font-display text-[18px] font-semibold flex items-center gap-2 mb-3">{Icon && <Icon size={20} aria-hidden="true" />}{title}</h3>{children}
  </section>
);

function Capacity({ dims, interval }) {
  return (
    <table className="w-full text-[14px]" data-testid="billing-capacity">
      <thead className="text-left text-ink-secondary"><tr><th className="py-1">Dimension</th><th>Active</th><th>Covered</th><th>Included</th><th>Covered through</th><th>Next renewal</th></tr></thead>
      <tbody>{Object.entries(dims).map(([k, d]) => (
        <tr key={k} className="border-t border-border-subtle" data-testid={`capacity-row-${k}`}>
          <td className="py-2 font-semibold">{cap(d.units)}</td><td>{d.active ?? "Not confirmed"}</td>
          <td>{d.unlimited ? "Unlimited" : d.covered}</td><td>{d.unlimited ? "Unlimited" : d.included}</td><td>{day(d.covered_through)}</td>
          <td>{d.unlimited ? "Unlimited" : d.next_renewal}{d.leaving_this_period ? ` (${d.leaving_this_period} leaving)` : ""}</td>
        </tr>))}</tbody>
    </table>
  );
}

function ChangePlan({ open, onClose, current, onDone }) {
  const [f, setF] = useState({ tier: current.tier, interval: current.interval, quantity: "" });
  const [p, setP] = useState(null);
  const [accept, setAccept] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const preview = useCallback(async (next) => {
    setErr(""); setAccept(false);
    try { setP((await api.post("/billing/preview", { ...next, quantity: next.quantity ? Number(next.quantity) : undefined })).data); }
    catch (e) { setP(null); setErr(e?.response?.data?.detail?.message || errText(e)); }
  }, []);
  useEffect(() => { if (!open) return undefined; const t = setTimeout(() => preview(f), 400); return () => clearTimeout(t); }, [f, open, preview]);
  const [conflict, setConflict] = useState(false);
  const confirm = async (scheduled_reduction) => {
    setBusy(true);
    try { const r = await api.post("/billing/confirm", { quote_id: p.quote_id, accept: true, scheduled_reduction }); toast.success(r.data.message || "Change saved"); onDone(); onClose(); }
    catch (e) { const d = e?.response?.data?.detail; setErr(d?.message || errText(e)); setConflict(d?.error === "SCHEDULED_REDUCTION_CONFLICT"); if (d?.error === "QUOTE_STALE") preview(f); } finally { setBusy(false); }
  };
  const hard = (p?.blockers || []).filter((b) => !b.soft);
  const tierDown = p && ["essential", "professional", "enterprise"].indexOf(p.target.tier) < ["essential", "professional", "enterprise"].indexOf(p.current.tier);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="rounded-md max-w-2xl border-border-strong" data-testid="change-plan-dialog">
        <DialogHeader><DialogTitle className="font-display text-2xl">Change plan</DialogTitle></DialogHeader>
        <div className="grid sm:grid-cols-3 gap-3 text-[14px]">
          <label className="font-semibold">Plan<select value={f.tier} onChange={(e) => setF({ ...f, tier: e.target.value })} className="mt-1 w-full h-10 px-2 rounded-md border border-border-strong font-normal" data-testid="change-tier">
            {["essential", "professional", "enterprise"].map((t) => <option key={t} value={t}>{cap(t)}</option>)}</select></label>
          <label className="font-semibold">Billing<select value={f.interval} onChange={(e) => setF({ ...f, interval: e.target.value })} className="mt-1 w-full h-10 px-2 rounded-md border border-border-strong font-normal" data-testid="change-interval">
            <option value="monthly">Monthly</option><option value="annual">Annual</option></select></label>
          <label className="font-semibold">Capacity<input type="number" min="1" placeholder={String(current.covered)} value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} className="mt-1 w-full h-10 px-2 rounded-md border border-border-strong font-normal" data-testid="change-quantity" /></label>
        </div>
        {err && <p className="rounded-md border-2 border-warning bg-warning-tint px-3 py-2 text-[14px] font-semibold" role="alert" data-testid="change-error">{err}</p>}
        {p && <div className="grid sm:grid-cols-2 gap-4 text-[14px]" data-testid="change-preview">
          <div className="rounded-md bg-surface-sunken p-3"><p className="label-eyebrow">Now</p><p className="font-semibold">{cap(p.current.tier)}, {p.current.interval}</p><p>{p.current.covered} covered, {p.current.active} active</p></div>
          <div className="rounded-md bg-brand-50 p-3"><p className="label-eyebrow">After</p><p className="font-semibold">{cap(p.target.tier)}, {p.target.interval}</p><p>{p.target.quantity} covered</p></div>
          <div className="sm:col-span-2 space-y-1">
            {p.lines?.map((l) => <p key={l.label} className="flex justify-between"><span>{l.label}</span><span className="font-mono">{aud(l.cents)}</span></p>)}
            <p className="flex justify-between font-semibold border-t border-border pt-1"><span>Recurring, plus GST</span><span className="font-mono" data-testid="change-recurring">{aud(p.recurring_cents)}</span></p>
            {p.annual_rule && <p className="flex justify-between"><span>{p.annual_rule}</span><span className="font-mono font-semibold" data-testid="change-annual-due">{aud(p.due_now_cents)}</span></p>}
            {p.source === "stripe" && <p className="flex justify-between"><span>Due now, from Stripe, including GST {aud(p.tax_cents)}</span><span className="font-mono font-semibold" data-testid="change-due-now">{aud(p.due_now_cents)}</span></p>}
            <p>Effective: <span className="font-semibold">{p.effective}</span>{p.note ? `. ${p.note}` : ""}</p>
            {p.features_gained.length > 0 && <p>Gains: {p.features_gained.join(", ")}</p>}
            {p.features_lost.length > 0 && <p className="text-warning font-semibold" data-testid="change-lost">Loses: {p.features_lost.join(", ")}</p>}
            {(p.blockers || []).map((b) => <p key={b.code} className={`rounded-md px-3 py-2 ${b.soft ? "bg-surface-sunken" : "border-2 border-warning bg-warning-tint font-semibold"}`} data-testid={`change-block-${b.code}`}>{b.message}</p>)}
          </div>
          <label className="sm:col-span-2 flex items-start gap-2"><input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} data-testid="change-accept" />I accept the change and the amounts shown.</label>
        </div>}
        {conflict && <div className="flex flex-wrap gap-2" data-testid="change-conflict">
          <Button variant="outline" onClick={() => confirm("revise")} data-testid="change-revise-reduction">Revise Reduction and Add</Button>
          <Button variant="outline" onClick={() => confirm("cancel")} data-testid="change-cancel-reduction">Cancel Reduction and Add</Button></div>}
        <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button>
          {tierDown ? <a href={`/dashboard/settings/downgrade?tier=${p.target.tier}`} className="h-10 px-4 inline-flex items-center rounded-md bg-brand-800 text-white font-semibold text-[14px]" data-testid="change-open-checklist">Open Downgrade Checklist</a>
            : <Button onClick={() => confirm()} disabled={!p || !accept || busy || hard.length > 0} data-testid="change-confirm">{p?.action_label || "Change Plan"}</Button>}</div>
      </DialogContent>
    </Dialog>
  );
}

export function BillingSummary() {
  const { caps, reload } = useCapabilities() || {};
  const [s, setS] = useState(null);
  const [inv, setInv] = useState([]);
  const [hist, setHist] = useState([]);
  const [change, setChange] = useState(false);
  const [pending, setPending] = useState(false);
  const fin = caps?.entitlement?.financial;
  const load = useCallback(() => {
    api.get("/billing/summary").then((r) => setS(r.data)).catch(() => setS(false));
    api.get("/billing/invoices").then((r) => setInv(r.data)).catch(() => {});
    api.get("/billing/changes").then((r) => setHist(r.data)).catch(() => {});
  }, []);
  useEffect(() => { if (fin) load(); }, [fin, load]);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("adjust")) setChange(true);
    if (!q.get("checkout") || q.get("checkout") === "cancelled") return undefined;
    // A success redirect never unlocks access: wait for Stripe's verified state.
    setPending(true);
    let n = 0;
    const t = setInterval(async () => {
      n += 1;
      const r = await api.get("/billing/subscription/status").catch(() => null);
      if (r?.data?.stripe_status === "active" || n > 20) { clearInterval(t); setPending(false); load(); reload?.(); if (r?.data?.stripe_status === "active") toast.success("Payment confirmed. Your plan is active."); }
    }, 3000);
    return () => clearInterval(t);
  }, [load, reload]);
  if (caps && !fin) return <Card title="Billing" testid="billing-no-access"><p className="text-[14px]">Only the owner or billing manager can see pricing and payments. You can still export records from Settings.</p></Card>;
  if (s === false) return <Card title="Billing" testid="billing-error"><p className="text-[14px]">Billing is unavailable right now.</p><Button variant="outline" className="mt-2" onClick={load}>Try Again</Button></Card>;
  if (!s) return <div className="h-40 rounded-xl bg-surface-sunken animate-pulse" data-testid="billing-loading" />;
  const st = s.status;
  const go = async (path, extra = {}) => {
    try { const r = await api.post(path, { origin_url: window.location.origin, ...extra }); window.location.assign(r.data.checkout_url || r.data.url); }
    catch (e) { toast.error(e?.response?.data?.detail?.message || errText(e)); }
  };
  const cancel = async () => {
    const pv = (await api.post("/billing/cancellation", {})).data;
    if (!window.confirm(pv.message)) return;
    try { await api.post("/billing/cancellation", { confirm: true }); toast.success("Cancellation scheduled"); load(); } catch (e) { toast.error(e?.response?.data?.detail?.message || errText(e)); }
  };
  const withdraw = async (id) => { try { await api.post(`/billing/changes/${id}/withdraw`); toast.success("Scheduled change withdrawn"); load(); } catch (e) { toast.error(e?.response?.data?.detail?.message || errText(e)); } };
  return (
    <div className="space-y-4" data-testid="billing-summary">
      {pending && <p className="rounded-md bg-brand-50 border-2 border-brand-100 px-4 py-3 font-semibold" role="status" data-testid="billing-pending">Waiting for Stripe to confirm the payment. This usually takes a few seconds.</p>}
      {st.dunning?.overdue && <p className="rounded-md border-2 border-warning bg-warning-tint px-4 py-3 font-semibold" role="alert" data-testid="billing-dunning">A payment failed. Access is unchanged for now. <a className="underline" href={st.dunning.hosted_url || "#"}>Pay the invoice</a></p>}
      <Card title={`${st.business || "Your business"}${st.state === "sample" ? " (Sample business)" : ""}`} testid="billing-status">
        <div className="grid sm:grid-cols-4 gap-3 text-[14px]">
          <p><span className="label-eyebrow block">Plan</span>{cap(st.tier)}, {st.segment}</p>
          <p><span className="label-eyebrow block">Billing</span>{cap(st.interval)}</p>
          <p><span className="label-eyebrow block">State</span><span data-testid="billing-state">{st.restricted ? "Restricted, read only" : st.cancel_at_period_end ? `Cancels ${day(st.next_billing_date)}` : cap(st.state)}</span></p>
          <p><span className="label-eyebrow block">Next billing date</span>{st.has_subscription ? day(st.next_billing_date) : "No paid plan yet"}{st.has_subscription ? `, renews ${st.auto_renew ? "automatically" : "off"}` : ""}</p>
        </div>
        {st.scheduled_change && <p className="mt-3 text-[14px]" data-testid="billing-scheduled">Scheduled: {cap(st.scheduled_change.tier)} with {st.scheduled_change.quantity} from {day(st.next_billing_date)}.</p>}
      </Card>
      <Card title="Capacity" testid="billing-capacity-card"><Capacity dims={s.capacity} interval={st.interval} /></Card>
      <Card title="What you pay" icon={Receipt} testid="billing-financial">
        {s.financial.lines?.map((l) => <p key={l.label} className="flex justify-between text-[14px]"><span>{l.label}</span><span className="font-mono">{aud(l.cents)}</span></p>)}
        <p className="flex justify-between font-semibold border-t border-border mt-1 pt-1"><span>Total {st.interval === "annual" ? "a year" : "a month"}, plus GST</span><span className="font-mono" data-testid="billing-total">{aud(s.financial.subtotal_cents)}</span></p>
        <p className="text-[13px] text-ink-secondary mt-1">{s.financial.gst_note}</p>
        {st.interval === "annual" && <p className="text-[13px] text-ink-secondary mt-1" data-testid="billing-annual-terms">Annual terms: people added mid-year are charged for the months left at one twelfth of the annual rate. Reductions start at renewal with no credit. Cancelling keeps access to the end of the paid year, with no refund.</p>}
      </Card>
      <Card title="Payment" icon={CreditCard} testid="billing-payment">
        {s.payment ? <div className="text-[14px] space-y-1"><p>{s.payment.label || "No saved method"}{s.payment.expiry ? `, expires ${s.payment.expiry}` : ""}</p><p>{s.payment.business_name} {s.payment.abn ? `· ABN ${s.payment.abn}` : ""}</p><p>{s.payment.billing_contact}</p></div>
          : <p className="text-[14px]">No payment method yet.</p>}
        <div className="flex flex-wrap gap-2 mt-3">
          {!st.has_subscription && <Button onClick={() => go("/billing/subscription/checkout", { interval: st.interval })} data-testid="billing-start-paid">Start Paid Plan</Button>}
          {st.has_subscription && <Button variant="outline" onClick={() => go("/billing/portal")} data-testid="billing-portal">Payment Details and Invoices</Button>}
        </div>
      </Card>
      <Card title="Actions" icon={ArrowsLeftRight} testid="billing-actions">
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setChange(true)} data-testid="billing-change-plan">Change Plan</Button>
          <a href="/dashboard/workers" className="h-10 px-4 inline-flex items-center rounded-md border border-border-strong font-semibold text-[14px]">Manage Workers</a>
          <a href="/dashboard/sites" className="h-10 px-4 inline-flex items-center rounded-md border border-border-strong font-semibold text-[14px]">Manage Sites</a>
          {st.has_subscription && !st.cancel_at_period_end && <Button variant="ghost" onClick={cancel} data-testid="billing-cancel">Cancel Plan</Button>}
        </div>
      </Card>
      <Card title="Invoices" icon={Receipt} testid="billing-invoices">
        {inv.length === 0 ? <p className="text-[14px]">No invoices yet.</p> : (
          <table className="w-full text-[14px]"><thead className="text-left text-ink-secondary"><tr><th>Number</th><th>Date</th><th>Amount</th><th>Status</th><th /></tr></thead>
            <tbody>{inv.map((i) => <tr key={i.number || i.date} className="border-t border-border-subtle"><td className="py-2">{i.number}</td><td>{day(i.date)}</td><td>{aud(i.amount_cents)} {i.currency}</td><td>{i.status}</td>
              <td className="text-right">{i.hosted_url && <a className="text-brand-700 font-semibold" href={i.hosted_url} target="_blank" rel="noreferrer">View</a>}{i.pdf && <a className="ml-3 text-brand-700 font-semibold" href={i.pdf}>Download</a>}</td></tr>)}</tbody></table>)}
      </Card>
      <Card title="Change history" icon={ClockCounterClockwise} testid="billing-history">
        {hist.length === 0 ? <p className="text-[14px]">No changes yet.</p> : (
          <ul className="divide-y divide-border text-[14px]">{hist.map((h) => (
            <li key={h.change_id} className="py-2 flex flex-wrap gap-x-3" data-testid={`history-${h.change_id}`}>
              <span className="font-semibold">{day(h.created_at)}</span><span>{h.actor_name}</span><span>{h.kind === "up" ? "Increase" : h.kind === "down" ? "Reduction" : cap(h.kind)}</span>
              <span>{h.previous?.tier ? `${cap(h.previous.tier)} → ` : ""}{h.new?.tier ? cap(h.new.tier) : ""} {h.new?.quantity ?? h.new?.covered ?? ""}</span>
              <span className="text-ink-secondary">{h.status.replace(/_/g, " ")}</span>
              {h.status === "scheduled" && h.kind === "down" && <button className="text-brand-700 font-semibold" onClick={() => withdraw(h.change_id)} data-testid={`withdraw-${h.change_id}`}>Withdraw</button>}
            </li>))}</ul>)}
      </Card>
      <Card title="Compare plans at your counts" testid="billing-compare">
        <div className="grid md:grid-cols-3 gap-3">{s.compare.map((c) => (
          <div key={c.tier} className={`rounded-lg border-2 p-4 text-[14px] ${c.current ? "border-brand" : "border-border"}`} data-testid={`compare-${c.tier}`}>
            <p className="font-display text-[18px] font-semibold">{cap(c.tier)}{c.current ? " (current)" : ""}</p>
            {c.eligible ? <p className="font-mono font-semibold">{aud(c.total_cents)} {st.interval === "annual" ? "a year" : "a month"} plus GST</p> : <p className="text-warning font-semibold" data-testid={`compare-reason-${c.tier}`}>{c.reason}</p>}
            {c.gains.length > 0 && <p className="mt-1">Gains: {c.gains.join(", ")}</p>}
            {c.loses.length > 0 && <p className="mt-1 text-ink-secondary">Loses: {c.loses.join(", ")}</p>}
          </div>))}</div>
      </Card>
      {change && <ChangePlan open={change} onClose={() => setChange(false)} current={{ tier: st.tier, interval: st.interval, covered: s.capacity.main.covered }} onDone={load} />}
    </div>
  );
}
