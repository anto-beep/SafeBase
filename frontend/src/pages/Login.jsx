import { useState } from "react";
import { PasswordInput } from "@/components/PasswordInput";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { GoogleLogo, ShieldCheck, CheckCircle } from "@phosphor-icons/react";
import { toast } from "sonner";
import { errText } from "@/lib/usePolicy";
import { PASSWORD_RULES } from "@/components/PasswordRules";
import { LoginHero, SigningIn } from "@/components/auth/LoginHero";

const INDUSTRIES = ["Trades and Construction", "Hospitality", "Transport and Logistics", "Healthcare and Aged Care", "Retail"];

export function SafeBaseLogo({ size = "md", testid = "brand-back" }) {
  const big = size === "lg";
  return (
    <Link to="/" className="inline-flex items-center gap-2.5" data-testid={testid}>
      <span className={`${big ? "w-11 h-11" : "w-9 h-9"} rounded-md bg-brand text-ink-inverse inline-flex items-center justify-center`}><ShieldCheck size={big ? 24 : 20} weight="fill" aria-hidden="true" /></span>
      <span className={`font-display font-semibold ${big ? "text-[24px]" : "text-[20px]"}`}>SafeBase</span>
    </Link>
  );
}

export default function Login() {
  const { loginEmail, verifyMfa } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mfa, setMfa] = useState(location.state?.mfa || null);
  const [code, setCode] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [welcome, setWelcome] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (mfa) {
        await verifyMfa(mfa.mfa_token, code);
      } else {
        const res = await loginEmail(email, password);
        if (res?.mfa) { setMfa(res.mfa); setCode(""); return; }
      }
      setWelcome(true);
      await new Promise((ok) => setTimeout(ok, 900));
      navigate("/dashboard");
    } catch (err) {
      toast.error(errText(err, "Login failed"));
    } finally {
      setLoading(false);
    }
  };

  const googleLogin = () => {
    // REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
    const redirectUrl = window.location.origin + "/dashboard";
    window.location.href = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2">
      {welcome && <SigningIn done />}
      <div className="hidden lg:flex relative overflow-hidden bg-[#4338ca] rounded-r-[28px]">
        <div className="relative z-10 p-12 flex flex-col justify-between text-white w-full">
          <Link to="/" className="self-start" data-testid="brand-back"><LoginHero /></Link>
          <div>
            <h1 className="sb-rise font-display font-extrabold text-[48px] xl:text-[56px] leading-[1.04] tracking-[-0.035em] text-white" style={{ animationDelay: ".55s" }} data-testid="login-hero">Your Industry.<br />Your Compliance.</h1>
            <div className="sb-rise mt-5 h-1.5 w-20 rounded-full bg-[#fbbf24]" style={{ animationDelay: ".6s" }} aria-hidden="true" />
            <ul className="mt-8 space-y-3 text-[17px] text-white" data-testid="login-taglines">
              {["WHS compliance for every industry.", "From the kitchen to the clinic. From the depot to the store.", "Australian-built, with every claim dated and checked."].map((t, i) => (
                <li key={t} className="sb-rise flex items-start gap-2.5" style={{ animationDelay: `${0.7 + i * 0.08}s` }}><CheckCircle size={22} weight="fill" className="text-[#fbbf24] shrink-0" aria-hidden="true" />{t}</li>
              ))}
            </ul>
            <div className="sb-rise mt-8 flex flex-wrap gap-2" style={{ animationDelay: ".95s" }} data-testid="login-industries">
              {INDUSTRIES.map((i) => <span key={i} className="inline-flex items-center h-9 px-4 rounded-full bg-white/10 border-2 border-white/30 text-[15px] font-semibold text-white">{i}</span>)}
            </div>
          </div>
          <div className="text-[14px] text-[#e0e7ff] pr-24">Australian data. AWS Sydney. Privacy Act compliant.</div>
        </div>
      </div>
      <div className="flex items-start lg:items-center justify-center p-8">
        <div className="w-full max-w-md">
          <Link to="/" className="lg:hidden -mx-8 -mt-8 mb-8 block bg-[#4338ca] px-8 pt-8 pb-8 rounded-b-[28px]" data-testid="brand-back-mobile"><LoginHero compact /></Link>
          <h2 className="font-display text-[40px] font-bold tracking-[-0.02em] mb-2">Welcome Back</h2>
          <p className="text-[16px] text-ink-secondary mb-8">Log in to your SafeBase account.</p>

          <Button onClick={googleLogin} variant="outline" className="w-full h-12 border-border-strong mb-4" data-testid="google-login-btn">
            <GoogleLogo weight="bold" className="mr-2" /> Continue with Google
          </Button>
          <div className="flex items-center gap-3 my-6"><div className="flex-1 h-px bg-border" /><span className="label-eyebrow">or</span><div className="flex-1 h-px bg-border" /></div>

          {mfa ? <form onSubmit={handleSubmit} className="space-y-4" data-testid="mfa-form">
            <div className="rounded-lg border-2 border-brand-200 bg-brand-50 p-4">
              <p className="font-semibold text-[16px]">Two-Step Sign-In</p>
              <p className="text-[14px] text-ink-secondary mt-1">Open your authenticator app and enter the 6-digit code for SafeBase. Lost your phone? Enter one of your backup codes.</p>
            </div>
            <div>
              <Label htmlFor="mfa-code" className="label-eyebrow">Code <span className="req-tag">Required</span></Label>
              <Input id="mfa-code" autoFocus inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required className="mt-2 h-12 rounded-md border-border-strong text-[20px] tracking-[0.3em] font-mono" data-testid="mfa-code-input" />
            </div>
            <Button type="submit" disabled={loading} className="w-full h-12" data-testid="mfa-submit-btn">{loading ? "Checking" : "Submit Code"}</Button>
            <button type="button" onClick={() => { setMfa(null); setCode(""); }} className="text-[14px] font-semibold text-brand-700 underline" data-testid="mfa-back">Use a different account</button>
          </form> : <form onSubmit={handleSubmit} className="space-y-4" data-testid="login-form">
            <div>
              <Label htmlFor="email" className="label-eyebrow">Email <span className="req-tag">Required</span></Label>
              <Input id="email" data-testid="login-email-input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required className="mt-2 h-12 rounded-md border-border-strong" />
            </div>
            <div>
              <Label htmlFor="password" className="label-eyebrow">Password <span className="req-tag">Required</span></Label>
              <PasswordInput as={Input} id="password" data-testid="login-password-input" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required className="mt-2 h-12 rounded-md border-border-strong" />
              <details open className="mt-2 rounded-md border border-border-subtle bg-surface-sunken px-3 py-2" data-testid="login-password-rules">
                <summary className="cursor-pointer text-[14px] font-semibold text-ink">Password requirements</summary>
                <ul className="mt-2 space-y-1 text-[14px] text-ink-secondary">{PASSWORD_RULES.map(([l]) => <li key={l}>• {l}</li>)}</ul>
              </details>
              <div className="mt-3 flex flex-wrap justify-between gap-2 text-[14px]">
                <Link to="/forgot-email" className="font-semibold text-brand-700 hover:underline" data-testid="forgot-email-link">Forgot your email?</Link>
                <Link to="/forgot-password" className="font-semibold text-brand-700 hover:underline" data-testid="forgot-password-link">Forgot your password?</Link>
              </div>
            </div>
            <Button type="submit" disabled={loading} className="w-full h-12" data-testid="login-submit-btn">
              {loading ? "Signing in" : "Sign In"}
            </Button>
          </form>}
          <div className="mt-6 text-[14px] text-ink-secondary">Australian data. AWS Sydney. Privacy Act compliant.</div>
        </div>
      </div>
    </div>
  );
}
