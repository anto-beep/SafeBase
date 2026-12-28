import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle, WarningCircle } from "@phosphor-icons/react";

import api from "@/lib/api";
import { errText } from "@/lib/usePolicy";
import { Button } from "@/components/ui/button";

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : "");
const aud = (c) => (c == null ? "" : `A$${(c / 100).toLocaleString("en-AU", { maximumFractionDigits: 2 })}`);
const day = (iso) => (iso ? new Date(iso).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" }) : "your next renewal");

function Item({ it, ticked, onTick }) {
  const hard = !it.soft;
  return (
    <li className={`flex items-start gap-3 rounded-lg border-2 p-4 ${hard ? "border-warning bg-warning-tint" : ticked ? "border-brand-100 bg-brand-50" : "border-border"}`} data-testid={`dg-item-${it.code}`}>
      {hard ? <WarningCircle size={22} className="text-warning shrink-0" aria-hidden="true" /> : <CheckCircle size={22} weight={ticked ? "fill" : "regular"} className="text-brand-700 shrink-0" aria-hidden="true" />}
      <div className="flex-1 text-[15px]">
        <p className={hard ? "font-semibold" : ""}>{it.message}</p>
        {hard && it.resolve && <Link to={it.resolve} className="mt-1 inline-block font-semibold text-brand-700 underline" data-testid={`dg-resolve-${it.code}`}>Resolve this</Link>}
        {it.ack && <label className="mt-2 flex items-center gap-2 font-semibold"><input type="checkbox" checked={ticked} onChange={onTick} data-testid={`dg-ack-${it.code}`} />I understand</label>}
      </div>
    </li>
  );
}

// The downgrade pre-check blocks until every conflict is resolved, and every loss is acknowledged.
export default function DowngradeCheck() {
  const [q] = useSearchParams();
  const nav = useNavigate();
  const tier = q.get("tier");
  const [chk, setChk] = useState(null);
  const [pv, setPv] = useState(null);
  const [ack, setAck] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    setErr("");
    try {
      const [c, p] = await Promise.all([api.post("/billing/downgrade-check", { tier }), api.post("/billing/preview", { tier })]);
      setChk(c.data); setPv(p.data);
    } catch (e) { setErr(e?.response?.data?.detail?.message || errText(e)); }
  }, [tier]);
  useEffect(() => { load(); }, [load]);
  const acks = (chk?.items || []).filter((i) => i.ack);
  const ready = chk && chk.hard.length === 0 && acks.every((i) => ack.includes(i.code));
  const confirm = async () => {
    setBusy(true);
    try {
      const r = await api.post("/billing/confirm", { quote_id: pv.quote_id, accept: true, acknowledged: ack });
      toast.success(r.data.message || "Downgrade scheduled"); nav("/dashboard/settings?tab=billing");
    } catch (e) {
      const d = e?.response?.data?.detail;
      setErr(d?.message || errText(e));
      if (d?.error === "QUOTE_STALE" || d?.blockers) load();
    } finally { setBusy(false); }
  };
  return (
    <div className="max-w-3xl space-y-6" data-testid="downgrade-check-page">
      <Link to="/dashboard/settings?tab=billing" className="inline-flex items-center gap-1.5 font-semibold text-brand-700"><ArrowLeft size={16} />Back to Billing</Link>
      <header>
        <h1 className="font-display text-4xl font-bold tracking-tight">Downgrade checklist</h1>
        <p className="mt-2 text-[16px]">{chk ? `${cap(chk.current)} to ${cap(chk.target)}. Starts ${day(chk.effective)}. The current period is already paid and there is no credit.` : "Checking your account…"}</p>
      </header>
      {err && <p className="rounded-md border-2 border-warning bg-warning-tint px-4 py-3 font-semibold" role="alert" data-testid="dg-error">{err}</p>}
      {chk && <>
        {chk.items.length === 0 ? <p className="text-[15px]" data-testid="dg-clear">Nothing to resolve.</p> : <ul className="space-y-3" data-testid="dg-items">
          {chk.items.map((it) => <Item key={it.code} it={it} ticked={ack.includes(it.code)} onTick={() => setAck((a) => (a.includes(it.code) ? a.filter((x) => x !== it.code) : [...a, it.code]))} />)}
        </ul>}
        {pv && <section className="rounded-xl border border-border p-5 text-[15px]" data-testid="dg-money">
          <p className="flex justify-between"><span>New recurring price, plus GST</span><span className="font-mono font-semibold">{aud(pv.recurring_cents)} {pv.target.interval === "annual" ? "a year" : "a month"}</span></p>
          <p className="mt-1 text-ink-secondary">No one is archived to fit the cheaper plan. Records made with lost features stay readable. We recheck this list just before the change starts.</p>
        </section>}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={load} data-testid="dg-recheck">Check Again</Button>
          <Button onClick={confirm} disabled={!ready || !pv || busy} data-testid="dg-confirm">{pv?.action_label || "Schedule Downgrade"}</Button>
        </div>
        {!ready && <p className="text-[14px] text-ink-secondary" data-testid="dg-not-ready">{chk.hard.length ? `Resolve ${chk.hard.length} item(s) above, then check again.` : "Tick each item to continue."}</p>}
      </>}
    </div>
  );
}
