import { useEffect, useRef, useState } from "react";
import { CheckCircle, LockSimple, UploadSimple, Trash } from "@phosphor-icons/react";
import { toast } from "sonner";
import api from "@/lib/api";
import { useFileUrl } from "@/components/shell/HeaderExtras";
import { TIER_COPY } from "@/data/pricing.copy";
import { SEGMENTS, priceFor, money, includesLine } from "@/lib/pricing";

export function BrandingCard() {
  const [b, setB] = useState(null);
  const input = useRef(null);
  const load = () => api.get("/branding").then((r) => setB(r.data));
  useEffect(() => { load(); }, []);
  const url = useFileUrl(b?.logo_file_id);
  const upload = async (file) => {
    if (!file) return;
    const fd = new FormData();
    fd.append("file", file);
    try { await api.post("/branding/logo", fd, { silent: true }); toast.success("Logo updated"); load(); window.dispatchEvent(new Event("sb-branding")); }
    catch (e) { toast.error(e.response?.data?.detail || "That logo could not be uploaded"); }
  };
  const remove = async () => { await api.put("/branding", { remove_logo: true }, { silent: true }); toast.success("Logo removed"); load(); window.dispatchEvent(new Event("sb-branding")); };
  return (
    <section className="rounded-xl border border-border-subtle bg-surface p-5" data-testid="branding-card">
      <h3 className="font-display font-semibold text-[18px]">Logo and branding</h3>
      <p className="text-[14px] text-ink-secondary">Your logo appears at the top of your dashboard for everyone in your business.</p>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <div className="w-40 h-20 rounded-lg border border-dashed border-border-strong bg-surface-sunken flex items-center justify-center overflow-hidden">
          {url ? <img src={url} alt="Your logo" className="max-h-16 max-w-[9rem] object-contain" data-testid="branding-logo" /> : <span className="text-[13px] text-ink-secondary">No logo yet</span>}
        </div>
        <button type="button" onClick={() => input.current?.click()} className="h-10 px-4 rounded-md bg-brand-800 text-white font-semibold inline-flex items-center gap-2" data-testid="branding-upload"><UploadSimple size={16} aria-hidden="true" />{url ? "Replace logo" : "Upload logo"}</button>
        {url && <button type="button" onClick={remove} className="h-10 px-4 rounded-md border border-border-strong font-semibold inline-flex items-center gap-2" data-testid="branding-remove"><Trash size={16} aria-hidden="true" />Remove</button>}
        <input ref={input} type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" className="hidden" onChange={(e) => upload(e.target.files?.[0])} data-testid="branding-input" />
      </div>
    </section>
  );
}

export function PlanCard() {
  const [p, setP] = useState(null);
  const [preview, setPreview] = useState(null);
  const load = () => api.get("/plan").then((r) => setP(r.data));
  useEffect(() => { load(); }, []);
  const change = async (plan) => {
    try {
      const r = await api.put("/plan", { plan }, { silent: true });
      toast.success(r.data.pending_plan ? `${r.data.label} starts from your next billing cycle on ${r.data.pending_effective}` : `You are now on ${r.data.label}`);
      setTimeout(() => window.location.reload(), 900);
    }
    catch (e) { toast.error(e.response?.data?.detail || "Plan could not be changed"); }
  };
  if (!p) return null;
  const seg = SEGMENTS[p.segment] || SEGMENTS.trades;
  const cost = (k) => priceFor(p.segment in SEGMENTS ? p.segment : "trades", k, p.quantity, p.sites);
  const per = p.billing_cycle === "annual" ? "a year" : "a month";
  const amt = (c) => (c.eligible ? money(p.billing_cycle === "annual" ? c.annual : c.monthly) : "Not covered");
  return (
    <section className="rounded-xl border border-border-subtle bg-surface p-5 space-y-4" data-testid="plan-card">
      <div><h3 className="font-display font-semibold text-[18px]">Your plan: <span data-testid="plan-current">{p.label}</span>, {seg.label}</h3>
        <p className="text-[15px] mt-1" data-testid="plan-current-price">For your {p.quantity} {p.quantity === 1 ? seg.unit : seg.units}: <strong>{amt(cost(p.plan))}</strong> {per}, excluding GST. {includesLine(seg, seg.tiers.find((t) => t.key === p.plan))}.</p>
        {p.in_trial && <p className="text-[14px] text-ink-secondary">You are on a free trial. Plan changes apply straight away.</p>}
        {p.pending_plan && <p className="mt-1 rounded-md border-2 border-brand-700 p-2 text-[14px]" data-testid="plan-pending">Changing to {p.pending_plan[0].toUpperCase() + p.pending_plan.slice(1)} from {p.pending_effective}.</p>}
        <p className="text-[14px] text-ink-secondary">These are the inclusions from the pricing page. Anything not in your plan is locked until you change plan.</p></div>
      <div className="grid md:grid-cols-3 gap-3">
        {["essential", "professional", "enterprise"].map((k) => (
          <div key={k} className={`rounded-lg p-4 ${p.plan === k ? "border-[3px] border-brand-800" : "border border-border-subtle"}`} data-testid={`plan-option-${k}`}>
            <p className="font-semibold">{k[0].toUpperCase() + k.slice(1)}{p.plan === k && <span className="ml-2 text-[12px] font-semibold">Current plan</span>}</p>
            <p className="text-[13px] text-ink-secondary mt-1">{TIER_COPY[k].who}</p>
            <p className="font-mono text-[18px] mt-2" data-testid={`plan-price-${k}`}>{amt(cost(k))} <span className="font-sans text-[12px]">{per}</span></p>
            {p.plan !== k && (preview === k ? (
              <div className="mt-3 rounded-md bg-brand-50 p-3 text-[13.5px]" data-testid={`plan-preview-${k}`}>
                <p>Now: {p.label} at {amt(cost(p.plan))} {per}.</p><p>After the change: {k[0].toUpperCase() + k.slice(1)} at {amt(cost(k))} {per}.</p>
                <p>{p.in_trial ? "Applies straight away." : "Starts from your next billing cycle."}</p>
                <button type="button" onClick={() => change(k)} className="mt-2 h-9 px-3 rounded-md bg-brand-800 text-white font-semibold" data-testid={`plan-confirm-${k}`}>Confirm change</button>
              </div>
            ) : <button type="button" onClick={() => setPreview(k)} className="mt-3 h-9 px-3 rounded-md bg-brand-800 text-white text-[14px] font-semibold" data-testid={`plan-choose-${k}`}>Switch to {k[0].toUpperCase() + k.slice(1)}</button>)}
          </div>
        ))}
      </div>
      <ul className="grid sm:grid-cols-2 gap-2" data-testid="plan-features">
        {p.features.map((f) => (
          <li key={f.key} className="flex items-center gap-2 text-[14px]" data-testid={`plan-feature-${f.key}`}>
            {f.included ? <CheckCircle size={18} weight="fill" className="text-success" aria-hidden="true" /> : <LockSimple size={18} className="text-ink-secondary" aria-hidden="true" />}
            <span>{f.label}</span><span className="text-[12px] text-ink-secondary">{f.included ? "Included" : `Needs ${f.plan}`}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
