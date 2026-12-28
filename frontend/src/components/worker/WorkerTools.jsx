import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { CheckCircle, Circle, UploadSimple, XCircle } from "@phosphor-icons/react";

import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCapabilities } from "@/context/CapabilitiesContext";
import { useAuth } from "@/context/AuthContext";

const msg = (e) => { const d = e?.response?.data?.detail; return typeof d === "string" ? d : d?.message || "Not saved"; };
const auDate = (d) => (d ? new Date(d).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "");

// One tap to say "ready to start" once SWMS, pre-start and credentials are all green.
export function ReadyCheck() {
  const [c, setC] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.get("/shift/ready").then((r) => setC(r.data)).catch(() => setC(false)), []);
  useEffect(() => { load(); }, [load]);
  if (c === false) return null;
  const go = async () => {
    setBusy(true);
    try { setC((await api.post("/shift/ready")).data); toast.success("You are checked in and ready to start"); }
    catch (e) { const d = e?.response?.data?.detail; if (d?.items) setC({ ...c, items: d.items, ready: false }); toast.error(msg(e)); } finally { setBusy(false); }
  };
  const done = !!c?.checked_in;
  return (
    <section className={`rounded-lg border-2 p-5 sm:p-6 ${done ? "border-brand-100 bg-brand-50" : "border-border-subtle bg-surface"}`} data-testid="ready-check">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-[20px] sm:text-[22px] font-semibold">{done ? "Ready to start" : "Before you start"}</h2>
        {done ? <span className="text-[14px] font-semibold" data-testid="ready-done">Checked in at {new Date(c.checked_in.at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}</span>
          : <Button onClick={go} disabled={!c || busy || !c.ready} className="h-11 px-5" data-testid="ready-start-btn">I'm Ready to Start</Button>}
      </div>
      {!c ? <div className="mt-4 h-14 rounded-md bg-surface-sunken animate-pulse" /> : (
        <ul className="mt-4 grid sm:grid-cols-3 gap-3">{c.items.map((i) => (
          <li key={i.key} data-testid={`ready-item-${i.key}`}>
            <Link to={i.path} className={`flex items-center gap-3 rounded-md border px-4 py-3 min-h-[56px] ${i.ok ? "border-border-subtle bg-surface" : "border-warning bg-warning-tint"}`}>
              {i.ok ? <CheckCircle size={24} weight="fill" className="text-brand shrink-0" aria-hidden="true" /> : i.detail.includes("failed") ? <XCircle size={24} weight="fill" className="text-danger shrink-0" aria-hidden="true" /> : <Circle size={24} className="text-warning shrink-0" aria-hidden="true" />}
              <span><span className="block font-semibold text-[15px]">{i.label}</span><span className="block text-[13px] text-ink-secondary">{i.detail}</span></span>
            </Link>
          </li>))}</ul>)}
      {c && !c.ready && !done && <p className="mt-3 text-[14px] text-ink-secondary" data-testid="ready-hint">Tap an amber item to finish it, then come back.</p>}
    </section>
  );
}

// Workers photograph a new licence; a supervisor approves it before it counts.
export function CredentialUpload({ onDone, renew, autoOpen, onClose }) {
  const [open, setOpenRaw] = useState(!!autoOpen);
  const setOpen = (v) => { setOpenRaw(v); if (!v) onClose?.(); };
  const [f, setF] = useState({ licence_type: renew?.type || "", licence_number: "", issuing_authority: renew?.issuer || "", expiry_date: "" });
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState([]);
  const load = useCallback(() => api.get("/credentials/submissions").then((r) => setMine(r.data)).catch(() => {}), []);
  useEffect(() => { load(); }, [load]);
  const submit = async () => {
    setBusy(true);
    try {
      const fd = new FormData(); fd.append("file", file); fd.append("purpose", "credential");
      const up = await api.post("/files", fd);
      await api.post("/credentials/submissions", { ...f, file_id: up.data.file_id, renews_licence_id: renew?.licence_id });
      toast.success("Sent to your supervisor to approve"); setOpen(false); setFile(null); setF({ licence_type: "", licence_number: "", issuing_authority: "", expiry_date: "" }); load(); onDone?.();
    } catch (e) { toast.error(msg(e)); } finally { setBusy(false); }
  };
  const pending = mine.filter((m) => m.status !== "approved").slice(0, 3);
  const input = "mt-1 w-full h-11 px-3 rounded-md border border-border-strong bg-surface font-normal";
  return (
    <>
      {!renew && <Button variant="outline" onClick={() => setOpen(true)} className="h-10" data-testid="cred-upload-btn"><UploadSimple className="mr-2" />Upload New Credential</Button>}
      {!renew && pending.length > 0 && <ul className="mt-3 space-y-1 text-[14px]" data-testid="cred-submissions">{pending.map((p) => (
        <li key={p.submission_id} data-testid={`cred-sub-${p.submission_id}`}>{p.licence_type}: <span className={p.status === "rejected" ? "text-danger font-semibold" : "font-semibold"}>{p.status === "pending" ? "Waiting for approval" : `Not approved${p.reason ? `, ${p.reason}` : ""}`}</span></li>))}</ul>}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="rounded-md max-w-md border-border-strong" data-testid="cred-upload-dialog">
          <DialogHeader><DialogTitle className="font-display text-2xl">{renew ? `Renew Your ${renew.type}` : "Upload A Credential"}</DialogTitle><DialogDescription>{renew ? "Take a photo of the new card and enter the new expiry date. The old one is replaced once your supervisor approves it." : "Add the details and a photo. Your supervisor approves it."}</DialogDescription></DialogHeader>
          <div className="space-y-3 text-[14px]" data-no-draft>
            <label className="block font-semibold">Credential<span className="req-tag ml-1">Required</span><input className={input} value={f.licence_type} onChange={(e) => setF({ ...f, licence_type: e.target.value })} placeholder="White Card, First Aid, Forklift" data-testid="cred-type" /></label>
            <label className="block font-semibold">Number<input className={input} value={f.licence_number} onChange={(e) => setF({ ...f, licence_number: e.target.value })} data-testid="cred-number" /></label>
            <label className="block font-semibold">Issued by<input className={input} value={f.issuing_authority} onChange={(e) => setF({ ...f, issuing_authority: e.target.value })} data-testid="cred-issuer" /></label>
            <label className="block font-semibold">Expiry date<span className="req-tag ml-1">Required</span><input type="date" className={input} value={f.expiry_date} onChange={(e) => setF({ ...f, expiry_date: e.target.value })} data-testid="cred-expiry" /></label>
            <label className="block font-semibold">Photo of the card<span className="req-tag ml-1">Required</span>
              <input type="file" accept="image/*,application/pdf" capture="environment" className="mt-1 block w-full text-[14px] font-normal" onChange={(e) => setFile(e.target.files?.[0] || null)} data-testid="cred-file" /></label>
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button onClick={submit} disabled={busy || !file || !f.licence_type || !f.expiry_date} data-testid="cred-submit">Send for Approval</Button></div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

// Approvers see uploads waiting for a decision at the top of Credentials.
export function CredentialReview() {
  const { caps } = useCapabilities() || {};
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  const [reason, setReason] = useState({});
  const load = useCallback(() => api.get("/credentials/submissions?status=pending").then((r) => setRows(r.data)).catch(() => setRows([])), []);
  useEffect(() => { load(); }, [load]);
  if (!rows.length || caps?.is_worker) return null;
  const act = async (id, ok) => {
    try {
      if (!ok && !(reason[id] || "").trim()) { toast.error("Type why you are sending it back, so the worker can fix it"); document.querySelector(`[data-testid="cred-reason-${id}"]`)?.focus(); return; }
      if (ok) await api.post(`/credentials/submissions/${id}/approve`); else await api.post(`/credentials/submissions/${id}/reject`, { reason: reason[id] || "" });
      toast.success(ok ? "Approved and added to their credentials" : "Sent back to the worker"); load();
    } catch (e) { toast.error(msg(e)); }
  };
  return (
    <section className="rounded-lg border-2 border-brand-100 bg-brand-50 p-5 space-y-3" data-testid="cred-review" data-no-draft>
      <h2 className="font-display text-[20px] font-semibold">Credentials To Approve ({rows.length})</h2>
      {rows.map((r) => (
        <div key={r.submission_id} className="rounded-md bg-surface border border-border-subtle p-4 flex flex-wrap items-center gap-3" data-testid={`cred-review-${r.submission_id}`}>
          <div className="flex-1 min-w-[200px] text-[14px]"><p className="font-semibold text-[15px]">{r.user_name}: {r.licence_type}</p><p className="text-ink-secondary">{r.licence_number || "No number"} · expires {auDate(r.expiry_date)}</p>
            <button type="button" onClick={() => api.get(`/files/${r.file_id}`, { responseType: "blob" }).then((x) => window.open(URL.createObjectURL(x.data), "_blank")).catch(() => toast.error("Photo not available"))} className="font-semibold text-brand-700 underline" data-testid={`cred-photo-${r.submission_id}`}>View Photo</button></div>
          {r.user_id === user?.user_id ? <p className="text-[14px] font-semibold text-ink-secondary" data-testid={`cred-own-${r.submission_id}`}>Your own upload. Another manager approves it.</p> : <>
          <input value={reason[r.submission_id] || ""} onChange={(e) => setReason({ ...reason, [r.submission_id]: e.target.value })} placeholder="Reason if sending back" className="h-10 px-3 rounded-md border border-border-strong text-[14px]" data-testid={`cred-reason-${r.submission_id}`} />
          <Button variant="outline" onClick={() => act(r.submission_id, false)} data-testid={`cred-reject-${r.submission_id}`}>Send Back</Button>
          <Button onClick={() => act(r.submission_id, true)} data-testid={`cred-approve-${r.submission_id}`}>Approve</Button></>}
        </div>))}
    </section>
  );
}
