import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { EnvelopeSimple, UsersThree } from "@phosphor-icons/react";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

const EMAIL = /[^\s,;<>]+@[^\s,;<>]+\.[^\s,;<>]+/g;
const err = (e) => toast.error(e?.response?.data?.detail?.message || (typeof e?.response?.data?.detail === "string" ? e.response.data.detail : "That did not work"));

function RoleCard({ r, value, onChange }) {
  const n = (value.match(EMAIL) || []).length;
  const over = n > r.remaining;
  return (
    <section className="rounded-lg border border-border-subtle bg-surface p-5" data-testid={`team-role-${r.policy_group}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-[20px] font-semibold">{r.label}</h2>
        <span className={`text-[13px] font-semibold ${over ? "text-danger" : "text-ink-secondary"}`} data-testid={`team-role-left-${r.policy_group}`}>{n ? `${n} of ` : "Up to "}{r.remaining} {r.remaining === 1 ? "place" : "places"}</span>
      </div>
      <p className="text-[15px] text-ink-secondary mt-1">{r.summary}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">{r.permissions.map((p) => <span key={p} className="text-[12px] px-2 py-0.5 rounded-full bg-brand-50 text-brand-800 font-semibold">{p}</span>)}</div>
      <label className="block mt-3 text-[14px] font-semibold">Email Addresses
        <textarea rows={2} value={value} onChange={(e) => onChange(e.target.value)} placeholder="name@business.com.au, another@business.com.au"
          className="mt-1 w-full px-3 py-2 rounded-md border border-border-strong bg-surface font-normal text-[15px]" data-testid={`team-emails-${r.policy_group}`} /></label>
      {over && <p className="text-[13px] text-danger mt-1">This role allows {r.remaining} more {r.remaining === 1 ? "person" : "people"}.</p>}
    </section>
  );
}

// Offered once after sign-up: give people a role now, they get an email and set their own password.
export default function TeamSetup() {
  const { checkAuth } = useAuth();
  const nav = useNavigate();
  const [d, setD] = useState(null);
  const [emails, setEmails] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get("/team-setup").then((r) => setD(r.data)).catch(() => setD(false)); }, []);
  const finish = async (skipped) => { await api.post("/team-setup/done", { skipped }).catch(() => {}); await checkAuth(); nav("/dashboard", { replace: true }); };
  const picks = d ? d.roles.filter((r) => (emails[r.policy_group] || "").match(EMAIL)) : [];
  const send = async () => {
    setBusy(true);
    let sent = 0;
    try {
      for (const r of picks) {
        const res = await api.post("/people/invites/bulk", { policy_group: r.policy_group, emails: emails[r.policy_group] });
        sent += res.data.sent.length;
        res.data.skipped.forEach((x) => toast.message(`${x.email}: ${x.reason}`));
      }
      toast.success(`${sent} ${sent === 1 ? "invitation" : "invitations"} sent. Each person gets an email explaining their role`);
      await finish(false);
    } catch (e) { err(e); } finally { setBusy(false); }
  };
  if (d === false) { finish(true); return null; }
  return (
    <div className="min-h-screen bg-background px-4 py-8 sm:py-12" data-testid="team-setup-page">
      <div className="max-w-3xl mx-auto space-y-5">
        <div>
          <span className="w-12 h-12 rounded-xl bg-brand text-white grid place-items-center"><UsersThree size={26} weight="duotone" /></span>
          <h1 className="font-display text-[32px] sm:text-[40px] font-extrabold tracking-[-0.02em] text-brand-900 mt-4">Bring In Your Team</h1>
          <p className="text-[17px] text-ink-secondary mt-2">Give people a role now. Each person gets an email explaining their role and sets their own password. When they sign in they have that role's access straight away. You can skip this and do it later in People.</p>
        </div>
        {!d ? <div className="h-60 rounded-lg bg-surface-sunken animate-pulse" /> : d.roles.map((r) => <RoleCard key={r.policy_group} r={r} value={emails[r.policy_group] || ""} onChange={(v) => setEmails({ ...emails, [r.policy_group]: v })} />)}
        <div className="flex flex-wrap gap-3 sticky bottom-0 bg-background py-4">
          <button type="button" onClick={send} disabled={!picks.length || busy || picks.some((r) => (emails[r.policy_group].match(EMAIL) || []).length > r.remaining)}
            className="h-12 px-6 rounded-md bg-brand text-ink-inverse font-semibold inline-flex items-center gap-2 disabled:opacity-50" data-testid="team-setup-send"><EnvelopeSimple size={18} />{busy ? "Sending…" : "Send Invitations"}</button>
          <button type="button" onClick={() => finish(true)} className="h-12 px-6 rounded-md border border-border-strong font-semibold" data-testid="team-setup-skip">Skip For Now</button>
        </div>
      </div>
    </div>
  );
}
