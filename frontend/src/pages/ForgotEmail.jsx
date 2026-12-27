import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, EnvelopeSimple } from "@phosphor-icons/react";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errText } from "@/lib/usePolicy";
import { SafeBaseLogo } from "@/pages/Login";

export default function ForgotEmail() {
  const [f, setF] = useState({ name: "", company_name: "" });
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    if (!f.name.trim() || !f.company_name.trim()) return setErr("Complete the required fields: Full name, Business name");
    setLoading(true); setErr("");
    try { await api.post("/auth/forgot-email", f); setSent(true); } catch (x) { setErr(errText(x)); } finally { setLoading(false); }
  };
  return (
    <div className="min-h-screen flex items-center justify-center p-8 bg-[image:var(--gradient-wash)]" data-testid="forgot-email-page">
      <div className="w-full max-w-md surface-card p-8">
        <SafeBaseLogo />
        {!sent ? (
          <>
            <h1 className="mt-6 font-display text-[34px] font-bold">Forgot Your Email?</h1>
            <p className="mt-2 text-[16px] text-ink-secondary">Your SafeBase username is the email address you signed up with. Tell us your name and business and we will send a reminder to that address.</p>
            <form onSubmit={submit} className="mt-6 space-y-4">
              <div><Label className="label-eyebrow">Full Name <span className="req-tag">Required</span></Label><Input className="mt-2 h-12" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="forgot-email-name" /></div>
              <div><Label className="label-eyebrow">Business Name <span className="req-tag">Required</span></Label><Input className="mt-2 h-12" value={f.company_name} onChange={(e) => setF({ ...f, company_name: e.target.value })} data-testid="forgot-email-company" /></div>
              {err && <p role="alert" className="text-[15px] font-semibold text-danger" data-testid="forgot-email-error">{err}</p>}
              <Button type="submit" disabled={loading} className="w-full h-12" data-testid="forgot-email-submit">{loading ? "Sending" : "Send Reminder"}</Button>
            </form>
          </>
        ) : (
          <div className="mt-6" data-testid="forgot-email-sent">
            <EnvelopeSimple size={36} className="text-brand-700" aria-hidden="true" />
            <h1 className="mt-3 font-display text-[30px] font-bold">Check Your Inbox</h1>
            <p className="mt-2 text-[16px] text-ink-secondary">If those details match an account, we have emailed a reminder to the address it uses. Still stuck? Ask the owner of your SafeBase account, who can see every user's sign-in email under Team.</p>
          </div>
        )}
        <Link to="/login" className="mt-6 inline-flex items-center gap-2 text-[15px] font-semibold text-brand-700" data-testid="forgot-email-back"><ArrowLeft size={16} />Back to log in</Link>
      </div>
    </div>
  );
}
