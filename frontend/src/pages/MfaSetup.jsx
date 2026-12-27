import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ShieldCheck, Copy } from "@phosphor-icons/react";
import { toast } from "sonner";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// Set up two-step sign-in. Owners and admins are sent here until it is on.
export default function MfaSetup() {
  const { user, loading, checkAuth } = useAuth();
  const nav = useNavigate();
  const [status, setStatus] = useState(null);
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState(null);
  useEffect(() => { if (user) api.get("/auth/mfa/status").then((r) => setStatus(r.data)).catch(() => {}); }, [user]);
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  const start = async () => setSetup((await api.post("/auth/mfa/setup")).data);
  const enable = async (e) => {
    e.preventDefault();
    try { const r = await api.post("/auth/mfa/enable", { code }); setCodes(r.data.backup_codes); toast.success("Two-step sign-in is on"); }
    catch (err) { toast.error(err?.response?.data?.detail || "That code did not match"); }
  };
  const copy = (t) => navigator.clipboard?.writeText(t).then(() => toast.success("Copied"));
  return (
    <div className="min-h-screen bg-canvas flex items-start justify-center px-4 py-12">
      <div className="w-full max-w-lg rounded-2xl border border-border-subtle bg-surface p-6 sm:p-8 shadow-sm" data-testid="mfa-setup-page">
        <span className="w-12 h-12 rounded-xl bg-brand-50 text-brand-800 inline-flex items-center justify-center"><ShieldCheck size={26} weight="fill" aria-hidden="true" /></span>
        <h1 className="mt-4 font-display text-[30px] font-semibold">Two-Step Sign-In</h1>
        {status?.required && !status?.enabled && <p className="mt-2 text-[15px] text-warning font-semibold" data-testid="mfa-required-note">Owners and admins must turn this on before using SafeBase. It keeps your business safe even if your password leaks.</p>}
        {codes ? (
          <div className="mt-5 space-y-4" data-testid="mfa-backup-codes">
            <p className="text-[15px]">Save these 8 backup codes somewhere safe. Each one works once if you lose your phone. They will not be shown again.</p>
            <ul className="grid grid-cols-2 gap-2 font-mono text-[16px]">{codes.map((c) => <li key={c} className="rounded-md border border-border-subtle bg-surface-sunken px-3 py-2 text-center">{c}</li>)}</ul>
            <Button variant="outline" onClick={() => copy(codes.join("\n"))} data-testid="mfa-copy-codes"><Copy className="mr-2" />Copy Codes</Button>
            <Button className="w-full h-12" onClick={async () => { await checkAuth(); nav("/dashboard"); }} data-testid="mfa-done">I Have Saved My Codes, Continue</Button>
          </div>
        ) : status?.enabled ? (
          <div className="mt-5 space-y-3" data-testid="mfa-enabled">
            <p className="text-[15px]">Two-step sign-in is on for {user.email}. {status.backup_codes_left} backup codes left.</p>
            <Link to="/dashboard" className="inline-flex h-11 items-center px-5 rounded-md bg-brand-800 text-white font-semibold">Back to Dashboard</Link>
          </div>
        ) : !setup ? (
          <div className="mt-5 space-y-3">
            <p className="text-[15px] text-ink-secondary">You need an authenticator app on your phone, such as Google Authenticator, Microsoft Authenticator or 1Password.</p>
            <Button className="h-12" onClick={start} data-testid="mfa-start">Set Up Two-Step Sign-In</Button>
          </div>
        ) : (
          <form onSubmit={enable} className="mt-5 space-y-4">
            <p className="text-[15px]"><strong>1.</strong> Scan this code with your authenticator app.</p>
            <img src={setup.qr} alt="QR code to add SafeBase to your authenticator app" className="w-48 h-48 border border-border-subtle rounded-md bg-white p-2" data-testid="mfa-qr" />
            <p className="text-[14px] text-ink-secondary">Can't scan? Enter this key instead: <button type="button" onClick={() => copy(setup.secret)} className="font-mono font-semibold text-ink underline break-all" data-testid="mfa-secret">{setup.secret}</button></p>
            <p className="text-[15px]"><strong>2.</strong> Enter the 6-digit code it shows.</p>
            <Input autoFocus inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} required className="h-12 text-[20px] tracking-[0.3em] font-mono" data-testid="mfa-enable-code" />
            <Button type="submit" className="w-full h-12" data-testid="mfa-enable-submit">Submit and Turn On</Button>
          </form>
        )}
      </div>
    </div>
  );
}
