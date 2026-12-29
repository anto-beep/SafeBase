import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Books, Star } from "@phosphor-icons/react";
import { useSearchParams } from "react-router-dom";
import api from "@/lib/api";

const err = (e) => toast.error(e?.response?.data?.detail?.message || (typeof e?.response?.data?.detail === "string" ? e.response.data.detail : "That did not work"));
const TONE = { Mandatory: "bg-[#fde8e8] text-[#9b1c1c]", Conditional: "bg-[#fef7e0] text-[#8a3a06]", "Good Practice": "bg-brand-50 text-brand-800", Check: "bg-surface-sunken text-ink-secondary" };
const chip = (on) => `h-9 px-3 rounded-full border text-[14px] shrink-0 ${on ? "bg-brand text-white border-brand" : "border-border-strong"}`;

function Editor({ id, onClose, onSaved }) {
  const [d, setD] = useState(null);
  const [text, setText] = useState("");
  const [edit, setEdit] = useState(false);
  const get = () => api.get(`/doc-catalogue/docs/${id}`).then((r) => { setD(r.data); setText(r.data.content); }).catch(err);
  useEffect(() => { get(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (d?.generation_status !== "generating") return undefined; const t = setInterval(get, 5000); return () => clearInterval(t); }, [d?.generation_status]); // eslint-disable-line react-hooks/exhaustive-deps
  const ai = async () => { try { await api.post(`/doc-catalogue/docs/${id}/ai-draft`); toast.success("Writing a first draft from your business details"); get(); } catch (e) { err(e); } };
  const save = async (approve) => { try { const r = await api.put(`/doc-catalogue/docs/${id}`, { content: text, approve }); setD(r.data); setEdit(false); toast.success(approve ? "Approved" : "Saved"); onSaved(); } catch (e) { err(e); } };
  if (!d) return <div className="h-40 rounded-md bg-surface-sunken animate-pulse" />;
  return (
    <div className="rounded-lg border-2 border-brand p-4 space-y-3 bg-surface" data-testid="catalogue-editor">
      <div className="flex flex-wrap items-center gap-2"><p className="flex-1 font-display text-[20px] font-semibold">{d.label} <span className="text-[14px] font-mono text-ink-secondary">{d.reference}</span></p>
        <span className="text-[13px] font-semibold">{d.status === "final" ? `Approved by ${d.approved_by_name}` : "Draft"}</span></div>
      {d.generation_status === "failed" && <p className="text-danger text-[14px]" data-testid="catalogue-ai-failed">The AI draft did not finish. Your text is unchanged. Try again.</p>}
      {d.ai_generated && <p className="text-[13px] text-[#8a3a06]">AI first draft. A qualified person must review it before approval.</p>}
      {edit ? <textarea rows={22} className="w-full font-mono text-[14px] p-3 rounded-md border border-border-strong" value={text} onChange={(e) => setText(e.target.value)} data-testid="catalogue-editor-text" />
        : <div className="max-h-[520px] overflow-y-auto rounded-md bg-surface-sunken p-4 text-[15px] leading-6 [&_h1]:text-[22px] [&_h1]:font-bold [&_h2]:text-[18px] [&_h2]:font-semibold [&_h2]:mt-3 [&_table]:w-full [&_td]:border [&_td]:p-1 [&_th]:border [&_th]:p-1 [&_blockquote]:border-l-4 [&_blockquote]:border-[#fbbf24] [&_blockquote]:pl-3" dangerouslySetInnerHTML={{ __html: d.html }} />}
      <div className="flex flex-wrap gap-2">
        {edit ? <><button type="button" className="h-11 px-4 rounded-md bg-brand text-white font-semibold" onClick={() => save(false)} data-testid="catalogue-save">Save Draft</button>
          <button type="button" className="h-11 px-4 rounded-md border border-border-strong font-semibold" onClick={() => save(true)} data-testid="catalogue-approve">Save And Approve</button></>
          : <><button type="button" className="h-11 px-4 rounded-md bg-brand text-white font-semibold" onClick={() => setEdit(true)} data-testid="catalogue-edit">Edit</button>
            {d.status !== "final" && <button type="button" className="h-11 px-4 rounded-md border-2 border-brand text-brand-800 font-semibold disabled:opacity-50" disabled={d.generation_status === "generating"} onClick={ai} data-testid="catalogue-ai-draft">{d.generation_status === "generating" ? "Writing Draft…" : d.ai_generated ? "Rewrite With AI" : "Fill With AI"}</button>}</>}
        <button type="button" className="h-11 px-4 rounded-md border border-border-strong font-semibold" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}

export default function DocCatalogue() {
  const [d, setD] = useState(null);
  const [set, setSet] = useState("all");
  const [only, setOnly] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(null);
  const [params] = useSearchParams();
  const load = () => api.get("/doc-catalogue").then((r) => setD(r.data)).catch(() => setD(false));
  useEffect(() => { load(); }, []);
  useEffect(() => {
    const want = params.get("open");
    if (!d || !want) return;
    const it = d.items.find((x) => x.id === want);
    if (!it) return;
    if (it.doc_id) setOpen(it.doc_id); else setQ(it.name);
  }, [d, params]);
  const sets = useMemo(() => (d ? [...new Map(d.items.map((i) => [i.set, i.set_label])).entries()] : []), [d]);
  const rows = useMemo(() => (d ? d.items.filter((i) => (set === "all" || i.set === set) && (!only || (only === "week" ? i.week_one : only === "launch" ? i.priority === "launch" : i.legal === only)) && (!q || i.name.toLowerCase().includes(q.toLowerCase()))) : []), [d, set, only, q]);
  const start = async (i) => { try { const r = await api.post(`/doc-catalogue/${i.id}/start`); setOpen(r.data.doc_id); load(); } catch (e) { err(e); } };
  if (d === false) return <p>Could not load the catalogue.</p>;
  return (
    <div className="space-y-4" data-testid="doc-catalogue-page">
      <div><h1 className="font-display text-[32px] font-bold flex items-center gap-2"><Books weight="duotone" />Document Catalogue</h1>
        <p className="text-ink-secondary max-w-3xl">Every WHS document your industry needs: the core set, contractor and incident documents, and your industry documents. Start one to get a structured draft, fill it in, then approve it. Legal status and evidence notes show how firm each requirement is.</p>
        {d && <p className="mt-1 font-semibold" data-testid="catalogue-progress">{d.started} of {d.total} started</p>}</div>
      <div className="flex gap-2 overflow-x-auto pb-1">{[["all", "All"], ...sets].map(([k, l]) => <button key={k} type="button" className={chip(set === k)} onClick={() => setSet(k)} data-testid={`catalogue-set-${k}`}>{l}</button>)}</div>
      <div className="flex flex-wrap gap-2 items-center">{[["", "Any Status"], ["week", "Week One Essentials"], ["launch", "Launch Priority"], ["Mandatory", "Mandatory"], ["Conditional", "Conditional"], ["Good Practice", "Good Practice"]].map(([k, l]) => <button key={k} type="button" className={chip(only === k)} onClick={() => setOnly(k)} data-testid={`catalogue-filter-${k || "any"}`}>{l}</button>)}
        <input className="h-9 px-3 rounded-md border border-border-strong" placeholder="Search documents" value={q} onChange={(e) => setQ(e.target.value)} data-testid="catalogue-search" /></div>
      {open && <Editor id={open} onClose={() => setOpen(null)} onSaved={load} />}
      {!d ? <div className="h-60 rounded-lg bg-surface-sunken animate-pulse" /> : (
        <ul className="divide-y divide-border-subtle rounded-lg border border-border-subtle bg-surface" data-testid="catalogue-list">{rows.map((i) => (
          <li key={i.id} className="p-4 flex flex-wrap items-center gap-3" data-testid={`catalogue-item-${i.id}`}>
            <div className="flex-1 min-w-[240px]"><p className="font-semibold text-[16px]">{i.week_one && <Star weight="fill" className="inline text-[#fbbf24] mr-1" aria-label="Week one essential" />}{i.name}</p>
              <p className="text-[13px] text-ink-secondary">{i.set_label} · {i.category}{i.type ? ` · ${i.type}` : ""}{i.purpose ? ` · ${i.purpose}` : ""}</p>
              {(i.status || i.notes) && <p className="text-[12px] text-ink-secondary mt-0.5">{[i.status, i.notes].filter(Boolean).join(". ")}{i.evidence ? ` (${i.evidence})` : ""}</p>}</div>
            <span className={`text-[12px] font-semibold px-2 py-1 rounded ${TONE[i.legal]}`}>{i.legal}</span>
            {i.doc_id ? <button type="button" className="h-10 px-3 rounded-md border border-border-strong font-semibold text-[14px]" onClick={() => setOpen(i.doc_id)} data-testid={`catalogue-open-${i.id}`}>{i.doc_status === "final" ? "Approved, Open" : "Draft, Continue"}</button>
              : <button type="button" className="h-10 px-3 rounded-md bg-brand text-white font-semibold text-[14px]" onClick={() => start(i)} data-testid={`catalogue-start-${i.id}`}>Start</button>}
          </li>))}{!rows.length && <li className="p-4 text-ink-secondary">No documents match.</li>}</ul>)}
    </div>
  );
}
