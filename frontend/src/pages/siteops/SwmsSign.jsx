import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { CheckCircle } from "@phosphor-icons/react";
import api from "@/lib/api";
import { SignaturePad } from "@/components/siteops/SignaturePad";

const err = (e) => toast.error(e?.response?.data?.detail?.message || (typeof e?.response?.data?.detail === "string" ? e.response.data.detail : "That did not work"));

// Read the SWMS (changes first), type full name, tick, draw. One electronic signature per version.
export default function SwmsSign() {
  const { id } = useParams();
  const [d, setD] = useState(null);
  const [name, setName] = useState("");
  const [ok, setOk] = useState(false);
  const [sig, setSig] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.get(`/swms-sign/${id}`).then((r) => setD(r.data)).catch((e) => { err(e); setD(false); }), [id]);
  useEffect(() => { load(); }, [load]);
  const submit = async () => {
    setBusy(true);
    try { await api.post(`/swms-sign/${id}`, { typed_name: name, confirm: ok, signature_svg: sig, client: "web" }); toast.success("Signed. Your supervisor can see it now"); load(); } catch (e) { err(e); } finally { setBusy(false); }
  };
  if (d === null) return <div className="h-60 rounded-lg bg-surface-sunken animate-pulse" />;
  if (d === false) return <p data-testid="swms-sign-error">This SWMS is not available to you. <Link className="underline" to="/dashboard">Back to Today</Link></p>;
  return (
    <div className="space-y-5 max-w-3xl" data-testid="swms-sign-page">
      <div><p className="text-[13px] font-bold uppercase tracking-wider text-ink-secondary">{d.reference} · Version {d.version}</p>
        <h1 className="font-display text-[30px] font-bold">{d.title}</h1><p className="text-[15px]">{[d.company, d.site].filter(Boolean).join(" · ")}</p></div>
      {d.change && <section className="rounded-lg border-2 border-[#fbbf24] bg-[#fef7e0] p-4" data-testid="swms-sign-change"><p className="font-bold">What Changed In Version {d.change.version}</p><p className="text-[15px]">{d.change.summary}</p>
        {d.change.grace_until && <p className="text-[14px] mt-1">Sign before {new Date(d.change.grace_until).toLocaleString("en-AU")}</p>}</section>}
      <section className="rounded-lg border border-border-strong bg-surface p-4" data-testid="swms-sign-content">
        <h2 className="font-display text-[20px] font-semibold">The Work And Its Controls</h2>
        <ol className="mt-2 space-y-3">{d.rows.map((r, i) => (
          <li key={i} className="border-b border-border-subtle pb-3 last:border-0"><p className="font-semibold">{i + 1}. {r.step}</p>
            {r.hazards && <p className="text-[14px]"><b>Hazards:</b> {Array.isArray(r.hazards) ? r.hazards.join(", ") : r.hazards}</p>}
            {r.controls && <p className="text-[14px]"><b>Controls:</b> {Array.isArray(r.controls) ? r.controls.join(", ") : r.controls}</p>}</li>))}</ol>
        {d.ppe.length > 0 && <p className="mt-2 text-[15px]"><b>PPE:</b> {d.ppe.join(", ")}</p>}
      </section>
      {d.signed ? <section className="rounded-lg border-2 border-[#4338ca] bg-[#eef2ff] p-5 flex items-center gap-3" data-testid="swms-sign-done"><CheckCircle size={28} weight="fill" className="text-[#4338ca]" />
        <p className="text-[17px] font-semibold">You signed version {d.version} on {new Date(d.signed_at).toLocaleString("en-AU")}</p></section> : (
        <section className="rounded-lg border border-border-strong bg-surface p-5 space-y-4" data-testid="swms-sign-form" data-no-draft>
          <h2 className="font-display text-[20px] font-semibold">Sign Electronically</h2>
          <label className="block font-semibold">Type your full name<input className="mt-1 w-full h-12 px-3 rounded-md border border-border-strong font-normal text-[17px]" value={name} onChange={(e) => setName(e.target.value)} placeholder={d.expected_name} data-testid="swms-sign-name" /></label>
          <label className="flex items-start gap-3 text-[15px]"><input type="checkbox" className="mt-1 w-5 h-5" checked={ok} onChange={(e) => setOk(e.target.checked)} data-testid="swms-sign-confirm" />{d.statement}</label>
          <SignaturePad onChange={setSig} testid="swms-sign-pad" />
          <button type="button" disabled={busy || !ok || !sig || name.trim().length < 3} onClick={submit} className="w-full min-h-[64px] rounded-lg bg-brand text-ink-inverse text-[19px] font-bold disabled:opacity-50" data-testid="swms-sign-submit">Sign Version {d.version}</button>
        </section>)}
    </div>
  );
}
