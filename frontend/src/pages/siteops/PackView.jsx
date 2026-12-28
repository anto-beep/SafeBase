import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { CheckCircle, Circle } from "@phosphor-icons/react";
import api from "@/lib/api";
import { ProjectCard } from "@/components/siteops/ProjectCard";
import { runFix } from "@/components/siteops/TodayCards";

const err = (e) => toast.error(e?.response?.data?.detail?.message || (typeof e?.response?.data?.detail === "string" ? e.response.data.detail : "That did not work"));

// The pack the organisation sent before day one: details, map, access pass and a checklist that ticks itself off.
export default function PackView() {
  const { id } = useParams();
  const nav = useNavigate();
  const [d, setD] = useState(null);
  const [doc, setDoc] = useState(null);
  const load = useCallback(() => api.get(`/packs/mine/${id}`).then((r) => setD(r.data)).catch((e) => { err(e); setD(false); }), [id]);
  useEffect(() => { load(); }, [load]);
  const doItem = async (i) => {
    if (i.kind === "induction") { await runFix({ action: { type: "ack", doc_type: "induction", doc_id: i.ref_id } }, load); return; }
    if (i.kind === "document" && i.ref_id && doc?.item_id !== i.item_id) { try { setDoc({ item_id: i.item_id, ...(await api.get(`/packs/mine/${id}/documents/${i.ref_id}`)).data }); } catch (e) { err(e); } return; }
    if (["note", "document"].includes(i.kind)) { setDoc(null); try { setD((await api.post(`/packs/mine/${id}/items/${i.item_id}/read`)).data); } catch (e) { err(e); } return; }
    if (i.path) nav(i.path);
  };
  const rsvp = async (answer) => { const note = answer === "no" ? window.prompt("Tell your supervisor why (optional)") ?? "" : ""; try { await api.post(`/packs/mine/${id}/rsvp`, { answer, note }); toast.success(answer === "yes" ? "Thanks. Your supervisor knows you are coming" : "Your supervisor has been told"); load(); } catch (e) { err(e); } };
  if (d === null) return <div className="h-60 rounded-lg bg-surface-sunken animate-pulse" />;
  if (d === false) return <p>Pack not found. <Link className="underline" to="/dashboard">Back to Today</Link></p>;
  const action = { induction: "Do It Now", swms: "Read And Sign", credential: "Add Or Renew", note: "Mark As Read", document: "Mark As Read" };
  return (
    <div className="space-y-5 max-w-5xl" data-testid="pack-view-page">
      <div><h1 className="font-display text-[30px] font-bold">{d.title}</h1>{d.message && <p className="text-[16px] mt-1">{d.message}</p>}</div>
      <section className="rounded-lg border-2 border-brand-100 bg-surface p-5" data-testid="pack-checklist">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-display text-[22px] font-semibold">Before Day One</h2>
          <span className={`text-[16px] font-bold ${d.complete ? "text-[#312e81]" : "text-[#8a3a06]"}`} data-testid="pack-progress">{d.complete ? "All done. You are ready" : `${d.done} of ${d.total} done`}</span></div>
        <div className="h-2 rounded-full bg-surface-sunken mt-3"><div className="h-2 rounded-full bg-brand transition-[width]" style={{ width: `${d.total ? (d.done / d.total) * 100 : 100}%` }} /></div>
        <ul className="mt-4 space-y-2">{d.items.map((i) => (
          <li key={i.item_id} className="rounded-md border border-border-subtle p-3 flex flex-wrap items-center gap-3" data-testid={`pack-item-${i.item_id}`}>
            {i.done ? <CheckCircle size={26} weight="fill" className="text-[#4338ca]" /> : <Circle size={26} className="text-ink-secondary" />}
            <div className="flex-1 min-w-[200px]"><p className="font-semibold">{i.kind === "credential" ? `Hold a current ${i.label}` : i.label}</p>{i.detail && <p className="text-[14px] text-ink-secondary">{i.detail}</p>}</div>
            {!i.done && <button type="button" onClick={() => doItem(i)} className="h-12 px-4 rounded-md bg-brand text-ink-inverse font-semibold" data-testid={`pack-do-${i.item_id}`}>{i.kind === "document" && i.ref_id ? (doc?.item_id === i.item_id ? "I Have Read It" : "Read It") : action[i.kind]}</button>}
            {i.done && i.kind === "document" && i.ref_id && doc?.item_id !== i.item_id && <button type="button" onClick={async () => { try { setDoc({ item_id: i.item_id, ...(await api.get(`/packs/mine/${id}/documents/${i.ref_id}`)).data }); } catch (e) { err(e); } }} className="h-12 px-4 rounded-md border border-border-strong font-semibold" data-testid={`pack-open-${i.item_id}`}>Open</button>}
            {doc?.item_id === i.item_id && <div className="basis-full max-h-[480px] overflow-y-auto rounded-md bg-surface-sunken p-4 text-[15px] leading-6 [&_h1]:text-[22px] [&_h1]:font-bold [&_h2]:text-[18px] [&_h2]:font-semibold [&_h2]:mt-3 [&_table]:w-full [&_td]:border [&_td]:border-border-subtle [&_td]:p-1 [&_th]:border [&_th]:p-1 [&_ul]:list-disc [&_ul]:pl-5" data-testid={`pack-doc-${i.item_id}`} dangerouslySetInnerHTML={{ __html: doc.html }} />}</li>))}</ul>
      </section>
      <ProjectCard p={d.project} />
      <section className="rounded-lg border border-border-strong bg-surface p-5 flex flex-wrap items-center gap-3" data-testid="pack-rsvp">
        <p className="flex-1 font-semibold">{d.rsvp ? (d.rsvp === "yes" ? "You confirmed you will be there." : "You said you cannot make it.") : `Can you make the start${d.start_date ? ` on ${new Date(d.start_date).toLocaleDateString("en-AU")}` : ""}?`}</p>
        <button type="button" className="h-12 px-5 rounded-md bg-[#4338ca] text-white font-bold" onClick={() => rsvp("yes")} data-testid="pack-rsvp-yes">I Will Be There</button>
        <button type="button" className="h-12 px-5 rounded-md border border-border-strong font-semibold" onClick={() => rsvp("no")} data-testid="pack-rsvp-no">I Cannot Make It</button>
      </section>
    </div>
  );
}
