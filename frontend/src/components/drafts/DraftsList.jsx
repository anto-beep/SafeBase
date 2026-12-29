import { useEffect, useState } from "react";
const SHOWN = 3;
import { Link } from "react-router-dom";
import { FileDashed, ArrowRight, Trash } from "@phosphor-icons/react";
import api from "@/lib/api";
import { titleCase } from "@/lib/titleCase";

export const DRAFTS_CHANGED = "sb:drafts-changed";

const when = (iso) => (iso ? new Date(iso).toLocaleString("en-AU", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "");
const formName = (d) => titleCase((d.title || "Draft").replace(/^(add|new|create)\s+/i, ""));
const resumeHref = (d) => {
  const link = d.link || "/dashboard";
  return `${link}${link.includes("?") ? "&" : "?"}resume_draft=${d.draft_id}`;
};
const pathOf = (link) => (link || "").split("?")[0];

export function useDrafts() {
  const [drafts, setDrafts] = useState(null);
  useEffect(() => {
    const load = () => api.get("/drafts", { silent: true }).then((r) => setDrafts(r.data.drafts || [])).catch(() => setDrafts([]));
    load();
    window.addEventListener(DRAFTS_CHANGED, load);
    return () => window.removeEventListener(DRAFTS_CHANGED, load);
  }, []);
  return drafts;
}

function DraftRow({ d }) {
  const discard = async () => {
    await api.delete(`/drafts/${d.draft_id}`, { silent: true });
    window.dispatchEvent(new Event(DRAFTS_CHANGED));
  };
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] sm:grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-lg border border-amber-300 bg-surface px-3 py-2.5" data-testid={`draft-row-${d.draft_id}`}>
      <FileDashed size={20} className="text-amber-700" aria-hidden="true" />
      <div className="min-w-0">
        <Link to={resumeHref(d)} className="block font-semibold text-[15px] leading-snug truncate hover:underline underline-offset-2" title={formName(d)} data-testid={`draft-open-${d.draft_id}`}>{formName(d)}</Link>
        <p className="text-[13px] text-ink-secondary truncate" data-testid={`draft-date-${d.draft_id}`}>Saved {when(d.updated_at)}</p>
      </div>
      <div className="col-span-2 sm:col-span-1 flex items-center gap-2 justify-end">
        <Link to={resumeHref(d)} className="h-9 px-3 rounded-md bg-brand-800 text-white text-[14px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap flex-1 sm:flex-none justify-center" data-testid={`draft-submit-${d.draft_id}`}>Finish and Submit<ArrowRight size={14} weight="bold" aria-hidden="true" /></Link>
        <button type="button" onClick={discard} aria-label={`Discard draft ${formName(d)}`} className="h-9 w-9 shrink-0 rounded-md border border-border-strong inline-flex items-center justify-center" data-testid={`draft-discard-${d.draft_id}`}><Trash size={16} aria-hidden="true" /></button>
      </div>
    </li>
  );
}

export function DraftsSection({ drafts, title = "Drafts", testid = "drafts-section", empty }) {
  const [all, setAll] = useState(false);
  if (!drafts) return null;
  if (!drafts.length && !empty) return null;
  const list = all ? drafts : drafts.slice(0, SHOWN);
  return (
    <section className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-3 md:p-5 mb-6" data-testid={testid}>
      <h2 className="font-display text-[19px] font-semibold flex items-center gap-2">{title}<span className="min-w-[26px] h-[26px] px-2 rounded-full bg-amber-600 text-white text-[13px] font-bold inline-flex items-center justify-center" data-testid={`${testid}-count`}>{drafts.length}</span></h2>
      <p className="mt-1 text-[14px] text-ink-secondary">Not live yet. Open a draft and press Submit to make it a record.</p>
      {drafts.length ? <ul className={`mt-3 space-y-2 ${all ? "max-h-[360px] overflow-y-auto pr-1" : ""}`}>{list.map((d) => <DraftRow key={d.draft_id} d={d} />)}</ul> : <p className="mt-3 text-[14px]">{empty}</p>}
      {drafts.length > SHOWN && <button type="button" onClick={() => setAll(!all)} className="mt-2 h-9 px-3 text-[14px] font-semibold text-brand-800 underline underline-offset-2" data-testid={`${testid}-toggle`}>{all ? "Show fewer" : `Show all ${drafts.length} drafts`}</button>}
    </section>
  );
}

// Drafts belonging to the screen the user is on, shown above the submitted records.
export function PageDrafts({ pathname }) {
  const drafts = useDrafts();
  if (!drafts || pathname === "/dashboard/inbox" || pathname === "/dashboard") return null;
  const mine = drafts.filter((d) => { const p = pathOf(d.link); return p === pathname || p.startsWith(`${pathname}/`); });
  return <DraftsSection drafts={mine} testid="page-drafts" />;
}
