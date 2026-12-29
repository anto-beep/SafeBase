import { titleCase } from "@/lib/titleCase";
import { usePageMeta } from "@/components/site/Blocks";
import { HEROES_V2 } from "@/data/website.v2";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { MagnifyingGlass, BookOpen, Clock, FileArrowDown, Phone, Sparkle, ArrowRight } from "@phosphor-icons/react";
import MarketingLayout from "@/components/marketing/Layout";
import { Container } from "@/components/site/Primitives";
import { INDUSTRY_NAV } from "@/data/site.copy";
import { siteCase } from "@/lib/titleCase";

const API_URL = process.env.REACT_APP_BACKEND_URL;
const TYPES = [["guides", "Guides", BookOpen], ["templates", "Templates", FileArrowDown], ["regulators", "Regulator contacts", Phone]];

function AskBox({ industry }) {
  const [q, setQ] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [sid, setSid] = useState(null);
  const ask = async (e) => {
    e.preventDefault();
    if (q.trim().length < 5) return;
    setBusy(true); setAnswer("");
    try {
      const r = await axios.post(`${API_URL}/api/resources/ai/ask`, { question: q.trim(), industry, session_id: sid });
      setAnswer(r.data.answer); setSid(r.data.session_id);
    } catch { setAnswer("The assistant is unavailable right now. Try again in a moment."); } finally { setBusy(false); }
  };
  return (
    <div className="rounded-[20px] bg-brand-900 text-ink-inverse p-6 md:p-8" data-testid="resources-ai-section">
      <p className="inline-flex items-center gap-2 text-[13px] font-semibold text-brand-300"><Sparkle size={16} weight="fill" aria-hidden="true" />Ask a WHS question</p>
      <form onSubmit={ask} className="mt-3 flex gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="For example: do I need a SWMS for roof work in QLD?" aria-label="Your question" className="flex-1 h-12 px-4 rounded-md bg-surface text-ink text-[15px]" data-testid="resources-ai-input" />
        <button type="submit" disabled={busy} className="h-12 px-5 rounded-md bg-brand-500 font-semibold hover:bg-brand-400 disabled:opacity-60" data-testid="resources-ai-ask">{busy ? "Thinking…" : "Ask"}</button>
      </form>
      {answer && <div className="mt-4 rounded-lg bg-ink-inverse/10 p-4 text-[14.5px] leading-[23px] whitespace-pre-wrap" data-testid="resources-ai-answer">{answer}</div>}
      <p className="mt-3 text-[12px] text-brand-300">General information, not legal advice. Check the regulator's own guidance for your situation.</p>
    </div>
  );
}

export default function ResourcesHub() {
  usePageMeta("/resources");
  const [industry, setIndustry] = useState("trades");
  const [type, setType] = useState("guides");
  const [query, setQuery] = useState("");
  const [data, setData] = useState({ articles: [], templates: [], regulators: [] });
  useEffect(() => {
    Promise.all([
      axios.get(`${API_URL}/api/resources/articles?industry=${industry}`).then((r) => r.data || []).catch(() => []),
      axios.get(`${API_URL}/api/resources/templates?industry=${industry}`).then((r) => r.data?.templates || []).catch(() => []),
      axios.get(`${API_URL}/api/resources/regulators/${industry}`).then((r) => r.data || []).catch(() => []),
    ]).then(([articles, templates, regulators]) => setData({ articles, templates, regulators }));
  }, [industry]);
  const articles = useMemo(() => data.articles.filter((a) => !query || `${a.title} ${a.excerpt} ${a.tags}`.toLowerCase().includes(query.toLowerCase())), [data, query]);
  const counts = { guides: data.articles.length, templates: data.templates.length, regulators: data.regulators.length };

  return (
    <MarketingLayout>
      <section className="bg-[image:var(--gradient-wash)]" data-testid="resources-hub">
        <Container className="py-14 md:py-20 grid lg:grid-cols-12 gap-10 items-end">
          <div className="lg:col-span-7">
            <p className="text-[13.5px] font-semibold text-brand-600">Resources</p>
            <h1 className="mt-2 font-display font-semibold text-[34px] md:text-[48px] leading-[1.06] [text-wrap:balance] tracking-[-0.03em]" data-testid="resources-headline">{titleCase(HEROES_V2.resources[0])}</h1>
            <p className="mt-5 text-[17px] text-ink-secondary max-w-[58ch]">{HEROES_V2.resources[1]}</p>
          </div>
          <div className="lg:col-span-5"><AskBox industry={industry} /></div>
        </Container>
      </section>
      <div className="sticky top-16 z-30 bg-surface/95 backdrop-blur border-y border-border-subtle">
        <Container className="py-3 flex flex-wrap items-center gap-3">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Industry">
            {INDUSTRY_NAV.map((i) => <button key={i.slug} type="button" role="tab" aria-selected={industry === i.slug} onClick={() => setIndustry(i.slug)} className={`h-9 px-4 rounded-full text-[13.5px] font-medium border transition-colors duration-150 ${industry === i.slug ? "bg-brand-700 text-ink-inverse border-brand-700" : "bg-surface border-border-subtle hover:border-brand-300"}`} data-testid={`resources-industry-${i.slug}`}>{siteCase(i.name)}</button>)}
          </div>
          <label className="ml-auto relative w-full md:w-72">
            <MagnifyingGlass size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search guides" aria-label="Search guides" className="w-full h-10 pl-9 pr-3 rounded-md border border-border-subtle bg-surface-sunken text-[14px]" data-testid="resources-search" />
          </label>
        </Container>
      </div>
      <Container className="py-12 grid lg:grid-cols-12 gap-8">
        <nav className="lg:col-span-3" aria-label="Content type">
          <ul className="space-y-1">{TYPES.map(([k, l, Icon]) => (
            <li key={k}><button type="button" onClick={() => setType(k)} aria-current={type === k ? "true" : undefined} className={`w-full flex items-center gap-3 h-11 px-3 rounded-lg text-[14.5px] font-medium ${type === k ? "bg-brand-50 text-brand-800" : "text-ink-secondary hover:bg-surface-hover"}`} data-testid={`resources-type-${k}`}><Icon size={18} aria-hidden="true" />{l}<span className="ml-auto font-mono text-[12px] text-ink-muted">{counts[k]}</span></button></li>
          ))}</ul>
        </nav>
        <div className="lg:col-span-9" data-testid="resources-content">
          {type === "guides" && (
            <ul className="grid md:grid-cols-2 gap-4">
              {articles.map((a) => (
                <li key={a.slug}>
                  <Link to={`/resources/${industry}/${a.slug}`} className="group h-full flex flex-col rounded-xl bg-surface border border-border-subtle p-6 hover:border-brand-300 hover:shadow-md transition-[border-color,box-shadow] duration-150" data-testid={`resource-article-${a.slug}`}>
                    <span className="flex items-center gap-2 text-[12px] text-ink-muted"><Clock size={14} aria-hidden="true" />{a.read_mins} min read{a.checked_on ? ` · Checked ${a.checked_on}` : ""}</span>
                    <h3 className="mt-2 font-display font-semibold text-[19px] leading-[1.25]">{siteCase(a.title.replace(/:\s.*$/, ""))}</h3>
                    <p className="mt-2 text-[14px] text-ink-secondary line-clamp-3 flex-1">{a.excerpt}</p>
                    <span className="mt-4 inline-flex items-center gap-1 text-[13.5px] font-semibold text-brand-700">Read guide <ArrowRight size={14} className="group-hover:translate-x-0.5 transition-transform" aria-hidden="true" /></span>
                  </Link>
                </li>
              ))}
              {!articles.length && <li className="text-ink-muted text-[14px]">No guides match that search.</li>}
            </ul>
          )}
          {type === "templates" && (
            <ul className="rounded-xl bg-surface border border-border-subtle divide-y divide-border-subtle">
              {data.templates.map((t) => <li key={t} className="flex items-center gap-3 p-4"><FileArrowDown size={20} className="text-brand-600" aria-hidden="true" /><span className="flex-1 font-medium">{siteCase(t)}</span><Link to="/register" className="text-[13.5px] font-semibold text-brand-700">Generate in SafeBase</Link></li>)}
            </ul>
          )}
          {type === "regulators" && (
            <ul className="grid sm:grid-cols-2 gap-4">
              {data.regulators.map((r) => <li key={r.name} className="rounded-xl bg-surface border border-border-subtle p-5"><p className="font-semibold">{r.name}</p><a href={`tel:${r.phone.replace(/\s/g, "")}`} className="mt-1 inline-flex items-center gap-2 font-mono text-[14px] text-brand-700"><Phone size={14} aria-hidden="true" />{r.phone}</a></li>)}
            </ul>
          )}
        </div>
      </Container>
    </MarketingLayout>
  );
}
