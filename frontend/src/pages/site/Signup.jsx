import { usePageMeta } from "@/components/site/Blocks";
import { useEffect, useMemo, useState } from "react";
import { PasswordInput } from "@/components/PasswordInput";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ShieldCheck } from "@phosphor-icons/react";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { SEGMENTS, INDUSTRY_SEGMENT, money, priceFor, bestValue } from "@/lib/pricing";
import { TIER_COPY } from "@/data/pricing.copy";
import { INDUSTRY_NAV } from "@/data/site.copy";
import { PasswordRules, passwordOk } from "@/components/PasswordRules";

const STATES = ["NSW", "VIC", "QLD", "WA", "SA", "TAS", "ACT", "NT"];
const ROLES = [["owner", "Owner or director", "owner"], ["safety_lead", "Safety or quality manager", "safety_lead"], ["manager", "Operations or store manager", "manager"]];
const SIZE_Q = {
  trades: [["qty", "Workers on the tools", "number"], ["sites", "Active sites", "number"], ["trade", "Main trade", "text"], ["subs", "Subcontractor businesses you engage (0 if none)", "number"]],
  hospitality: [["qty", "Venues", "number"], ["staff", "Staff across all venues", "number"], ["licensed", "Licensed to serve alcohol", "yesno"], ["gaming", "Gaming machines", "yesno", (a) => a.licensed === "yes"]],
  transport: [["qty", "Drivers", "number"], ["vehicles", "Heavy vehicles", "number"], ["sites", "Depots", "number"], ["fatigue", "Fatigue scheme", ["Standard hours", "Basic fatigue management", "Advanced fatigue management"]], ["accreditation", "Accreditation held (if any)", "text"]],
  healthcare: [["service", "Service type", ["Residential Aged Care", "NDIS and Home Care", "Allied Health"]], ["qty", (a) => ({ "Residential Aged Care": "In-service beds", "NDIS and Home Care": "Active participants", "Allied Health": "Clinicians" }[a.service]), "number", (a) => !!a.service], ["sites", "Sites", "number", (a) => !!a.service], ["clinical", "Clinical staff", "number", (a) => !!a.service]],
  retail: [["qty", "Stores", "number"], ["staff", "Staff across all stores", "number"], ["sells", "Do you sell food, alcohol, tobacco or vaping products", "yesno"], ["alone", "Does anyone ever work alone", "yesno"]],
};
const SERVICE_SEG = { "Residential Aged Care": "aged_care", "NDIS and Home Care": "ndis", "Allied Health": "allied" };
const STEP_TITLES = ["Choose your industry", "Tell us your size", "Choose a plan to compare", "Create your account", "Set up your business"];
const STEP_LEDES = ["We’ll use it to set up your dashboard, terminology and workplace checks.", "Enter an estimate to see prices. You don’t need to enter individual staff or participant names here.", "Your trial gives you full access. When you subscribe, the features available will depend on your paid plan.", "Use an email address you can access. Already invited by your workplace? Open your invitation to join that team.", "Add the details your team will recognise. You can invite colleagues now or come back to People later."];
const input = "mt-1 w-full h-11 px-3 rounded-md border border-border-strong bg-surface text-[15px]";

function Field({ q, a, set }) {
  const [k, labelOrFn, type, show] = q;
  if (show && !show(a)) return null;
  const label = typeof labelOrFn === "function" ? labelOrFn(a) : labelOrFn;
  if (Array.isArray(type)) {
    return (
      <fieldset><legend className="text-[13.5px] font-medium">{label}<span className="req-tag">Required</span></legend>
        <div className="mt-1 grid gap-1.5">{type.map((o) => <button key={o} type="button" aria-pressed={a[k] === o} onClick={() => set(k, o)} className={`h-10 px-3 text-left rounded-md border text-[14px] ${a[k] === o ? "border-brand bg-brand-tint" : "border-border-subtle"}`} data-testid={`signup-${k}-${o.split(" ")[0].toLowerCase()}`}>{o}</button>)}</div>
      </fieldset>
    );
  }
  if (type === "yesno") {
    return (
      <fieldset><legend className="text-[13.5px] font-medium">{label}<span className="req-tag">Required</span></legend>
        <div className="mt-1 flex gap-2">{["yes", "no"].map((o) => <button key={o} type="button" aria-pressed={a[k] === o} onClick={() => set(k, o)} className={`h-10 px-4 rounded-md border text-[14px] ${a[k] === o ? "border-brand bg-brand-tint" : "border-border-subtle"}`} data-testid={`signup-${k}-${o}`}>{o === "yes" ? "Yes" : "No"}</button>)}</div>
      </fieldset>
    );
  }
  return <label className="block text-[13.5px] font-medium">{label}{type !== "text" && <span className="req-tag">Required</span>}<input className={`${input} ${type === "number" ? "font-mono" : ""}`} type={type} min="0" value={a[k] ?? ""} onChange={(e) => set(k, type === "number" ? Math.max(0, parseInt(e.target.value || "0", 10)) : e.target.value)} data-testid={`signup-${k}`} /></label>;
}

export default function Signup() {
  usePageMeta("/register");
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { registerEmail } = useAuth();
  const initialInd = params.get("industry") || Object.entries(INDUSTRY_SEGMENT).find(([, s]) => s === params.get("segment"))?.[0] || (["ndis", "allied"].includes(params.get("segment")) ? "healthcare" : null);
  const [step, setStep] = useState(initialInd ? 1 : 0);
  const [industry, setIndustry] = useState(initialInd);
  const [size, setSize] = useState({ qty: parseInt(params.get("qty") || "", 10) || undefined, sites: parseInt(params.get("sites") || "1", 10) });
  const [plan, setPlan] = useState(params.get("plan") && params.get("plan") !== "network" ? params.get("plan") : "professional");
  const [annual, setAnnual] = useState(false);
  const [acct, setAcct] = useState({ name: "", email: "", password: "", role: "owner" });
  const [biz, setBiz] = useState({ company_name: "", state: "" });
  const [logo, setLogo] = useState(null);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const segKey = industry === "healthcare" ? SERVICE_SEG[size.service] || "aged_care" : INDUSTRY_SEGMENT[industry || "trades"];
  const seg = SEGMENTS[segKey];
  const setS = (k, v) => setSize((x) => ({ ...x, [k]: v }));
  const qty = size.qty || seg.tiers[0].incl;
  useEffect(() => {
    const id = params.get("quote");
    if (!id) return;
    api.get(`/quotes/${encodeURIComponent(id)}`).then((r) => {
      const q = r.data;
      const ind = Object.entries(INDUSTRY_SEGMENT).find(([, s]) => s === q.segment)?.[0] || (["ndis", "allied", "aged_care"].includes(q.segment) ? "healthcare" : "trades");
      const service = { aged_care: "Residential Aged Care", ndis: "NDIS and Home Care", allied: "Allied Health" }[q.segment];
      setIndustry(ind); setSize((x) => ({ ...x, qty: q.qty, sites: q.sites, ...(service ? { service } : {}) })); setPlan(q.tier); setAnnual(q.interval === "annual"); setStep(2);
    }).catch((e) => setErr(e?.response?.data?.detail?.message || "This quote link is not valid. Choose your plan again."));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const sizeOk = industry && SIZE_Q[industry].filter((q) => !q[3] || q[3](size)).every((q) => q[2] === "text" || size[q[0]] !== undefined && size[q[0]] !== "");
  const canNext = [!!industry, sizeOk, !!plan, acct.name && /.+@.+\..+/.test(acct.email) && passwordOk(acct.password), biz.company_name && biz.state][step];
  const prices = useMemo(() => seg.tiers.map((t) => ({ t, p: priceFor(segKey, t.key, qty, size.sites || 1) })), [seg, segKey, qty, size.sites]);

  const finish = async () => {
    setBusy(true); setErr(null);
    try {
      const role = ROLES.find((r) => r[0] === acct.role);
      const q = (await api.post("/quotes", { segment: segKey, tier: plan, qty, sites: size.sites || 1, interval: annual ? "annual" : "monthly" })).data;
      if (!q.eligible) { setErr(`${q.reason} Choose Professional or Enterprise.`); setStep(2); return; }
      await registerEmail({ name: acct.name, email: acct.email, password: acct.password, company_name: biz.company_name, role: "owner", industry, role_title: role[0], role_variant: role[2], quote_id: q.quote_id });
      await api.put("/account/signup-profile", { size, plan, segment: segKey, billing_cycle: annual ? "annual" : "monthly", state: biz.state, role_label: role[1] }, { silent: true });
      if (logo) {
        const fd = new FormData();
        fd.append("file", logo);
        await api.post("/branding/logo", fd, { silent: true }).catch(() => {});
      }
      navigate("/dashboard?welcome=1");
    } catch (e) {
      const d = e?.response?.data?.detail;
      setErr(typeof d === "string" ? d : Array.isArray(d) ? d.map((x) => x?.msg).filter(Boolean).join(". ") || "Check your details and try again." : "That did not work. Check your details and try again.");
    } finally { setBusy(false); }
  };

  return (
    <div className="min-h-screen bg-[image:var(--gradient-wash)]">
      <div className="max-w-[640px] mx-auto px-6 py-10">
        <Link to="/" className="inline-flex items-center gap-2"><span className="w-8 h-8 rounded-md bg-brand text-ink-inverse inline-flex items-center justify-center"><ShieldCheck size={18} weight="fill" aria-hidden="true" /></span><span className="font-display font-semibold text-[18px]">SafeBase</span></Link>
        <ol className="mt-8 flex gap-1.5" aria-label="Signup progress">{STEP_TITLES.map((t, i) => <li key={t} className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-brand" : "bg-data-track"}`}><span className="sr-only">{t}{i === step ? ", current" : ""}</span></li>)}</ol>
        <p className="mt-3 text-[13px] text-ink-muted font-mono">Step {step + 1} of 5</p>
        <div className="mt-2 bg-surface border border-border-subtle rounded-pricing shadow-sm p-6 md:p-8" data-testid={`signup-step-${step + 1}`}>
          <h1 className="font-display font-semibold text-[28px]">{STEP_TITLES[step]}</h1>
          <p className="mt-1 text-[15px] text-ink-secondary" data-testid="signup-step-lede">{STEP_LEDES[step]}</p>
          <p className="mt-1 text-[12.5px] text-ink-muted">Fields marked <span className="req-tag ml-0">Required</span> must be filled to continue.</p>
          {step === 0 && <><p className="context-line mt-1"><span className="req-tag ml-0 mr-1">Required</span>This decides every module, document, credential and regulator clock that follows.</p>
            <div className="mt-5 grid gap-2">{INDUSTRY_NAV.map((i) => <button key={i.slug} type="button" aria-pressed={industry === i.slug} onClick={() => setIndustry(i.slug)} className={`h-12 px-4 text-left rounded-md border text-[15px] ${industry === i.slug ? "border-brand bg-brand-tint font-semibold" : "border-border-subtle hover:bg-surface-hover"}`} data-testid={`signup-industry-${i.slug}`}>{i.name}</button>)}</div></>}
          {step === 1 && <div className="mt-5 space-y-4">{SIZE_Q[industry].map((q) => <Field key={q[0]} q={q} a={size} set={setS} />)}</div>}
          {step === 2 && <>
            <div className="mt-4 inline-flex rounded-md border border-border-subtle p-1">{[["Monthly", false], ["Annual, ten months", true]].map(([l, v]) => <button key={l} type="button" aria-pressed={annual === v} onClick={() => setAnnual(v)} className={`px-3 h-8 rounded-sm text-[13.5px] ${annual === v ? "bg-brand-tint text-brand font-semibold" : ""}`} data-testid={`signup-cycle-${v ? "annual" : "monthly"}`}>{l}</button>)}</div>
            <div className="mt-4 grid gap-2">{prices.map(({ t, p }, i) => (
              <button key={t.key} type="button" aria-pressed={plan === t.key} onClick={() => setPlan(t.key)} disabled={p.siteBlocked} className={`text-left p-4 rounded-lg border ${plan === t.key ? "border-brand bg-brand-tint" : "border-border-subtle"} disabled:opacity-50`} data-testid={`signup-plan-${t.key}`}>
                <span className="flex items-baseline justify-between"><span className="font-semibold">{t.name}{t.key === bestValue(segKey, qty, size.sites || 1) && <span className="ml-2 text-[12px] text-brand">Best value for your numbers</span>}</span><span className="font-mono">{p.eligible ? <>{money(annual ? p.annual : p.monthly)}<span className="text-[12px] text-ink-muted font-sans"> {annual ? "a year" : "a month"}</span></> : <span className="text-[12px] font-sans">Not covered</span>}</span></span>
                <span className="block text-[13px] text-ink-secondary mt-1">{p.eligible ? `For your ${qty} ${qty === 1 ? seg.unit : seg.units}: ${p.arithmetic}${annual ? ", times ten months" : ""}.` : `Does not cover ${size.sites || 1} sites.`}</span>
                <span className="block text-[12px] text-ink-muted mt-1">{TIER_COPY[t.key].limit}</span>
              </button>))}</div>
            <p className="mt-3 text-[13px] text-ink-muted">No credit card, now or during the 14 day trial. Prices exclude GST.</p></>}
          {step === 3 && <div className="mt-5 space-y-4">
            <label className="block text-[13.5px] font-medium">Full name<span className="req-tag">Required</span><input className={input} value={acct.name} onChange={(e) => setAcct({ ...acct, name: e.target.value })} autoComplete="name" data-testid="signup-name" /></label>
            <label className="block text-[13.5px] font-medium">Work email<span className="req-tag">Required</span><input className={input} type="email" value={acct.email} onChange={(e) => setAcct({ ...acct, email: e.target.value })} autoComplete="email" data-testid="signup-email" /></label>
            <label className="block text-[13.5px] font-medium">Password<span className="req-tag">Required</span><PasswordInput className={input} value={acct.password} onChange={(e) => setAcct({ ...acct, password: e.target.value })} autoComplete="new-password" data-testid="signup-password" /><PasswordRules value={acct.password} testid="signup-password-rules" /></label>
            <label className="block text-[13.5px] font-medium">Your role<span className="req-tag">Required</span><select className={input} value={acct.role} onChange={(e) => setAcct({ ...acct, role: e.target.value })} data-testid="signup-role">{ROLES.map((r) => <option key={r[0]} value={r[0]}>{r[1]}</option>)}</select></label>
          </div>}
          {step === 4 && <div className="mt-5 space-y-4">
            <label className="block text-[13.5px] font-medium">Business name<span className="req-tag">Required</span><input className={input} value={biz.company_name} onChange={(e) => setBiz({ ...biz, company_name: e.target.value })} autoComplete="organization" data-testid="signup-business" /></label>
            <label className="block text-[13.5px] font-medium">Your logo <span className="text-ink-secondary font-normal">(optional, shown on your dashboard)</span>
              <span className="mt-1 flex items-center gap-3">
                {logo && <img src={URL.createObjectURL(logo)} alt="Logo preview" className="h-12 max-w-[120px] object-contain rounded border border-border-subtle bg-surface p-1" data-testid="signup-logo-preview" />}
                <input type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" onChange={(e) => setLogo(e.target.files?.[0] || null)} className="text-[14px]" data-testid="signup-logo" />
              </span>
            </label>
            {plan && <p className="rounded-md border border-brand-200 bg-brand-50 p-3 text-[14px]" data-testid="signup-trial-plan">Your 14 day trial runs on the <strong>{plan[0].toUpperCase() + plan.slice(1)}</strong> plan, with exactly what that plan includes. You can change plan at any time in Settings.</p>}
            <label className="block text-[13.5px] font-medium">Primary state<span className="req-tag">Required</span><select className={input} value={biz.state} onChange={(e) => setBiz({ ...biz, state: e.target.value })} data-testid="signup-state"><option value="">Choose a state or territory</option>{STATES.map((s) => <option key={s}>{s}</option>)}</select></label>
            <p className="text-[13px] text-ink-muted">State decides which regulator, which legislation and which document variants apply. We ask for your ABN when your first document needs it.</p>
          </div>}
          {err && <p role="alert" className="mt-4 text-[13.5px] text-danger" data-testid="signup-error">{err}</p>}
          <div className="mt-6 flex gap-2">
            {step > 0 && <button type="button" onClick={() => setStep(step - 1)} className="h-11 px-4 rounded-md border border-border-subtle" data-testid="signup-back">Back</button>}
            <button type="button" disabled={!canNext || busy} onClick={() => (step === 4 ? finish() : setStep(step + 1))} className="flex-1 h-11 rounded-md bg-brand text-ink-inverse font-semibold hover:bg-brand-hover disabled:opacity-50" data-testid="signup-next">{step === 4 ? (busy ? "Creating your account…" : "Start 14 Day Free Trial") : "Continue"}</button>
          </div>
        </div>
        <p className="mt-4 text-[13.5px] text-ink-secondary">Already have an account? <Link to="/login" className="text-brand font-semibold">Log In</Link></p>
      </div>
    </div>
  );
}
