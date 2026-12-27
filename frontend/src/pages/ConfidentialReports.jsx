import { useEffect, useState } from "react";
import { Copy, Printer } from "@phosphor-icons/react";
import { QRCodeSVG } from "qrcode.react";
import { useCapabilities } from "@/context/CapabilitiesContext";
import api from "@/lib/api";
import PageHeader from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { notify } from "@/lib/notify";
import { errText, inputCls, usePolicy } from "@/lib/usePolicy";

// A4 poster for break rooms and site sheds; printing shows only the poster.
function Poster({ link }) {
  const { caps } = useCapabilities();
  return (
    <div data-print-root className="rounded-xl border-2 border-brand-200 p-6 bg-surface print:border-0 print:p-0" data-testid="speakup-poster">
      <div className="mx-auto max-w-[180mm] text-center print:pt-[8mm]">
        <p className="text-[15px] font-semibold text-brand-700 print:text-[16pt]">{caps?.business_name || "Our workplace"}</p>
        <h2 className="mt-2 font-display font-extrabold !text-[34px] leading-[1.05] text-ink print:!text-[40pt]">See Something Unsafe?<br />Tell Us. Anonymously.</h2>
        <p className="mt-4 text-[17px] text-ink-secondary print:text-[15pt]">Scan the code with your phone camera. You do not need to give your name, and nobody can see who sent it.</p>
        <div className="mt-6 inline-block rounded-2xl border-4 border-brand p-4 bg-white"><QRCodeSVG value={link} size={260} level="M" data-testid="speakup-qr" /></div>
        <ul className="mt-6 grid grid-cols-3 gap-3 text-left text-[15px] print:text-[12pt]">
          {[["1. Scan", "Point your camera at the code."], ["2. Tell us", "Hazards, near misses, bullying, anything unsafe."], ["3. Follow up", "Keep your private code to read our reply."]].map(([t, d]) => <li key={t} className="rounded-lg bg-brand-50 p-3"><p className="font-bold text-brand-900">{t}</p><p className="text-ink-secondary">{d}</p></li>)}
        </ul>
        <p className="mt-5 font-mono text-[13px] break-all text-ink-secondary">{link}</p>
        <p className="mt-2 text-[13px] text-ink-secondary">Reports go only to the named reviewers. Prepared with SafeBase.</p>
      </div>
    </div>
  );
}

function Settings() {
  const [s, setS] = useState(null);
  const pol = usePolicy();
  useEffect(() => { api.get("/speak-up/settings").then((r) => setS(r.data)); }, []);
  if (!s) return null;
  const link = `${window.location.origin}/speak-up/${s.token}`;
  const pick = (k, uid) => setS({ ...s, [k]: s[k].includes(uid) ? s[k].filter((x) => x !== uid) : [...s[k], uid] });
  const save = async () => { try { await api.put("/speak-up/settings", { reviewers: s.reviewers, alternates: s.alternates }); notify("saved", "Reviewer group saved", "Reports naming a reviewer go to the alternates instead."); } catch (e) { notify("gap", "Not saved", errText(e)); } };
  return (
    <div className="surface-card p-5 space-y-4" data-testid="speakup-settings">
      <div><p className="font-semibold">Reporting Link</p><p className="font-mono text-[12.5px] break-all bg-surface-sunken rounded px-3 py-2 mt-1" data-testid="speakup-link">{link}</p>
        <div className="mt-2 flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => navigator.clipboard?.writeText(link)} data-testid="speakup-copy"><Copy size={14} className="mr-1" />Copy</Button>
        <Button size="sm" onClick={() => window.print()} data-testid="speakup-print-poster"><Printer size={14} className="mr-1" />Print QR Poster</Button></div></div>
      <Poster link={link} />
      {pol.caps.includes("override") && <div className="grid md:grid-cols-2 gap-4">
        {[["reviewers", "Reviewers"], ["alternates", "Alternates, used when a reviewer is named"]].map(([k, l]) => (
          <div key={k}><p className="text-[13.5px] font-medium">{l}<span className="req-tag">Required</span></p>
            <div className="mt-2 flex flex-wrap gap-1">{s.users.map((u) => <button key={u.user_id} type="button" onClick={() => pick(k, u.user_id)} className={`h-8 px-3 rounded-sm text-[12.5px] border ${s[k].includes(u.user_id) ? "bg-brand-50 border-brand text-brand-800" : "border-border-subtle"}`} data-testid={`speakup-${k}-${u.user_id}`}>{u.name}</button>)}</div></div>
        ))}
        <Button onClick={save} className="w-fit" data-testid="speakup-settings-save">Save Reviewer Group</Button>
      </div>}
    </div>
  );
}

export default function ConfidentialReports() {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState("");
  const [reply, setReply] = useState({});
  const load = () => api.get("/speak-up/reports").then((r) => setRows(r.data.reports)).catch((e) => setErr(errText(e)));
  useEffect(() => { load(); }, []);
  const send = async (r, status) => { try { await api.post(`/speak-up/reports/${r.report_id}/reply`, { text: reply[r.report_id] || `Status changed to ${status}`, status }); setReply({ ...reply, [r.report_id]: "" }); load(); } catch (e) { notify("gap", "Not sent", errText(e)); } };
  return (
    <div data-testid="confidential-page">
      <PageHeader title="Confidential Reports" context="Named, confidential and anonymous reports. Visible only to the reviewer group, and every view is logged." />
      <Settings />
      {err && <p className="mt-6 text-danger" data-testid="confidential-error">{err}</p>}
      <ul className="mt-6 space-y-4">
        {rows?.map((r) => (
          <li key={r.report_id} className="surface-card p-5" data-testid={`report-${r.report_id}`}>
            <div className="flex flex-wrap gap-2 items-center"><span className="font-semibold">{r.report_type}</span><span className="text-[12px] px-2 h-6 inline-flex items-center rounded-sm bg-surface-sunken capitalize">{r.level}</span><span className="text-[12.5px] text-ink-muted">{r.received_day}, {r.received_shift}</span><span className="ml-auto text-[12.5px] capitalize">{r.status}</span></div>
            {r.reporter && <p className="mt-1 text-[13px]">From {r.reporter.name} {r.reporter.contact}</p>}
            <p className="mt-2 text-[14px] whitespace-pre-wrap">{r.what_happened}</p>
            {r.where && <p className="text-[13px] text-ink-muted">Where: {r.where}</p>}
            {r.thread.map((m, i) => <p key={i} className="mt-2 text-[13px] rounded bg-surface-sunken px-3 py-1.5"><b>{m.from}</b> · {m.day}: {m.text}</p>)}
            <div className="mt-3 flex gap-2"><input className={inputCls} placeholder="Reply to the reporter" value={reply[r.report_id] || ""} onChange={(e) => setReply({ ...reply, [r.report_id]: e.target.value })} data-testid={`report-reply-${r.report_id}`} />
              <Button onClick={() => send(r, "reviewing")} data-testid={`report-send-${r.report_id}`}>Reply</Button><Button variant="outline" onClick={() => send(r, "closed")}>Close</Button></div>
          </li>
        ))}
        {rows?.length === 0 && <li className="text-ink-muted">No reports yet.</li>}
      </ul>
    </div>
  );
}
