import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CameraPlus, CheckCircle, Clock, IdentificationBadge, Warning, XCircle } from "@phosphor-icons/react";
import api from "@/lib/api";
import { CredentialUpload } from "@/components/worker/WorkerTools";

const TONE = { expired: ["Expired", "bg-[#fee2e2] text-[#7f1d1d]", XCircle], expiring: ["Expiring Soon", "bg-[#fef7e0] text-[#8a3a06]", Warning], current: ["Current", "bg-[#eef2ff] text-[#312e81]", CheckCircle], pending: ["Waiting For Approval", "bg-surface-sunken", Clock] };

function Badge({ status }) {
  const [l, c, I] = TONE[status] || TONE.pending;
  return <span className={`inline-flex items-center gap-1 h-8 px-3 rounded-full text-[13px] font-bold ${c}`}><I size={16} weight="bold" />{l}</span>;
}

// Every credential the worker holds, worst first, with one-tap renew straight from an expiry reminder.
export default function MyCredentials() {
  const [params, setParams] = useSearchParams();
  const [d, setD] = useState(null);
  const load = useCallback(() => api.get("/me/credentials").then((r) => setD(r.data)).catch(() => setD(false)), []);
  useEffect(() => { load(); }, [load]);
  const renewId = params.get("renew");
  const renewing = d?.credentials?.find((c) => c.licence_id === renewId);
  const close = () => { const n = new URLSearchParams(params); n.delete("renew"); setParams(n, { replace: true }); };
  if (d === null) return <div className="h-60 rounded-lg bg-surface-sunken animate-pulse" data-testid="my-creds-loading" />;
  if (d === false) return <div className="rounded-lg border border-border-strong p-5" data-testid="my-creds-error">Could not load your credentials. <button type="button" className="underline" onClick={load}>Try again</button></div>;
  const left = (c) => c.days_until_expiry == null ? "No expiry date" : c.days_until_expiry < 0 ? `Expired ${-c.days_until_expiry} day${c.days_until_expiry === -1 ? "" : "s"} ago` : `${c.days_until_expiry} days left`;
  return (
    <div className="space-y-5 max-w-4xl" data-testid="my-credentials-page">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="font-display text-[32px] font-bold">My Credentials</h1>
          <p className="text-[15px] text-ink-secondary" data-testid="my-creds-summary">{d.counts.total} on file · {d.counts.expired} expired · {d.counts.expiring} expiring soon · {d.counts.pending} waiting for approval</p></div>
        <CredentialUpload onDone={load} />
      </div>
      {renewing && <CredentialUpload key={renewing.licence_id} renew={renewing} autoOpen onDone={() => { close(); load(); }} onClose={close} />}
      <ul className="space-y-3" data-testid="my-creds-list">{d.credentials.map((c) => (
        <li key={c.licence_id} className="rounded-lg border border-border-strong bg-surface p-4 flex flex-wrap items-center gap-4" data-testid={`my-cred-${c.licence_id}`}>
          <IdentificationBadge size={32} className="text-brand shrink-0" />
          <div className="flex-1 min-w-[200px]">
            <p className="text-[18px] font-bold capitalize">{c.type}</p>
            <p className="text-[14px] text-ink-secondary">{[c.number && `No. ${c.number}`, c.issuer, c.expiry_date && `Expires ${new Date(c.expiry_date).toLocaleDateString("en-AU")}`].filter(Boolean).join(" · ")}</p>
            <p className="text-[13px] text-ink-secondary">{c.provenance}</p>
          </div>
          <div className="flex flex-col items-end gap-2"><Badge status={c.status} /><span className="text-[13px] font-semibold">{left(c)}</span></div>
          {c.renewal_pending ? <span className="text-[14px] font-semibold" data-testid={`my-cred-renewing-${c.licence_id}`}>Renewal waiting for approval</span> :
            c.can_renew && <button type="button" onClick={() => setParams({ renew: c.licence_id })} className="h-12 px-4 inline-flex items-center gap-2 rounded-md bg-brand text-ink-inverse font-semibold" data-testid={`my-cred-renew-${c.licence_id}`}><CameraPlus size={20} />Renew: Retake Photo</button>}
        </li>))}</ul>
      {!d.credentials.length && <div className="rounded-lg border border-border-strong p-6" data-testid="my-creds-empty"><p className="text-[17px] font-semibold">No credentials on file yet</p><p className="text-[14px] text-ink-secondary">Add your White Card, licences and tickets. Your supervisor approves each one.</p></div>}
      {d.submissions.length > 0 && <section className="rounded-lg border border-border-strong bg-surface p-4" data-testid="my-creds-submissions"><h2 className="font-display text-[20px] font-semibold">Sent For Approval</h2>
        <ul className="mt-2 divide-y divide-border-subtle">{d.submissions.map((s) => (
          <li key={s.submission_id} className="py-2 flex flex-wrap gap-3 items-center"><span className="flex-1 font-semibold">{s.licence_type}{s.renews_licence_id ? " (renewal)" : ""}</span>
            <span className={s.status === "rejected" ? "text-danger font-semibold" : "font-semibold"}>{s.status === "pending" ? "Waiting for approval" : `Not approved${s.reason ? `: ${s.reason}` : ""}`}</span></li>))}</ul></section>}
      <p className="text-[14px]"><Link to="/dashboard/passport" className="underline" data-testid="my-creds-passport">Show my worker card and access pass</Link></p>
    </div>
  );
}
