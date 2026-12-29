import { ReadyHistory } from "@/pages/siteops/Passport";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Key, UserCircle } from "@phosphor-icons/react";

import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { PASSWORD_RULES } from "@/components/PasswordRules";

const err = (e) => { const d = e?.response?.data?.detail; return typeof d === "string" ? d : d?.message || "Not saved"; };
const Field = ({ label, testid, ...rest }) => (
  <label className="block text-[14px] font-semibold">{label}
    <input {...rest} className="mt-1 w-full h-11 px-3 rounded-md border border-border-strong bg-surface font-normal disabled:bg-surface-sunken" data-testid={testid} />
  </label>
);

function Details() {
  const { user, setUser } = useAuth();
  const [f, setF] = useState({ name: "", phone: "", job_title: "" });
  useEffect(() => { setF({ name: user?.name || "", phone: user?.phone || "", job_title: user?.job_title || "" }); }, [user]);
  const save = async () => {
    try { const r = await api.patch("/auth/me/profile", f); setUser?.({ ...user, ...r.data }); toast.success("Your details are saved"); } catch (e) { toast.error(err(e)); }
  };
  return (
    <section className="rounded-xl border border-border bg-surface p-6 space-y-4" data-testid="settings-my-details">
      <h2 className="font-display text-[22px] font-semibold flex items-center gap-2"><UserCircle size={24} aria-hidden="true" />My details</h2>
      <div className="grid md:grid-cols-2 gap-4">
        <Field label="Full name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} testid="profile-name" />
        <Field label="Email" value={user?.email || ""} disabled testid="profile-email" />
        <Field label="Mobile" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" testid="profile-phone" />
        {["owner", "administrator", "safety_manager"].includes(user?.policy_group)
          ? <Field label="Job title" value={f.job_title} onChange={(e) => setF({ ...f, job_title: e.target.value })} testid="profile-job-title" />
          : <div><Field label="Job title" value={f.job_title} disabled testid="profile-job-title" /><p className="text-[13px] text-ink-secondary mt-1">Set by an owner, administrator or safety manager.</p></div>}
      </div>
      <p className="text-[13px] text-ink-secondary">Your email is your sign-in. Ask your manager to change it.</p>
      <Button onClick={save} data-testid="profile-save">Save Details</Button>
    </section>
  );
}

function Password() {
  const { user } = useAuth();
  const [f, setF] = useState({ current_password: "", new_password: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  if (user?.auth_provider === "google") {
    return <section className="rounded-xl border border-border bg-surface p-6" data-testid="settings-password-google"><h2 className="font-display text-[22px] font-semibold">Password</h2><p className="mt-2 text-[14px]">You sign in with Google, so your password is managed by Google.</p></section>;
  }
  const failing = PASSWORD_RULES.filter(([, t]) => !t(f.new_password));
  const save = async () => {
    if (f.new_password !== f.confirm) return toast.error("The new passwords do not match");
    setBusy(true);
    try { await api.post("/auth/change-password", { current_password: f.current_password, new_password: f.new_password }); toast.success("Password changed"); setF({ current_password: "", new_password: "", confirm: "" }); }
    catch (e) { toast.error(err(e)); } finally { setBusy(false); }
  };
  return (
    <section className="rounded-xl border border-border bg-surface p-6 space-y-4" data-testid="settings-password">
      <h2 className="font-display text-[22px] font-semibold flex items-center gap-2"><Key size={22} aria-hidden="true" />Change password</h2>
      <div className="grid md:grid-cols-3 gap-4">
        <Field label="Current password" type="password" autoComplete="current-password" value={f.current_password} onChange={(e) => setF({ ...f, current_password: e.target.value })} testid="pw-current" />
        <Field label="New password" type="password" autoComplete="new-password" value={f.new_password} onChange={(e) => setF({ ...f, new_password: e.target.value })} testid="pw-new" />
        <Field label="Confirm new password" type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} testid="pw-confirm" />
      </div>
      {f.new_password && failing.length > 0 && <p className="text-[13px] text-warning font-semibold" data-testid="pw-rules">Needs {failing.map(([l]) => l.toLowerCase()).join(", ")}</p>}
      <Button onClick={save} disabled={busy || !f.current_password || failing.length > 0 || !f.confirm} data-testid="pw-save">Change Password</Button>
    </section>
  );
}

export function MyProfile() {
  return <div className="space-y-4 max-w-3xl" data-no-draft><Details /><Password /><ReadyHistory /></div>;
}
