import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { CaretDown, CheckCircle } from "@phosphor-icons/react";
import { Container } from "@/components/site/Primitives";
import { titleCase } from "@/lib/titleCase";
import { META } from "@/data/website.v2";

const setTag = (sel, attr, key, val) => {
  let el = document.head.querySelector(sel);
  if (!el) { el = document.createElement(sel.startsWith("link") ? "link" : "meta"); el.setAttribute(attr, key); document.head.appendChild(el); }
  el.setAttribute(sel.startsWith("link") ? "href" : "content", val);
};

// Title, description, social preview, canonical on the public domain, and noindex on preview hosts.
export function usePageMeta(path) {
  useEffect(() => {
    const m = META[path];
    if (!m) return;
    document.title = m[0];
    setTag('meta[name="description"]', "name", "description", m[1]);
    setTag('meta[property="og:title"]', "property", "og:title", m[0]);
    setTag('meta[property="og:description"]', "property", "og:description", m[1]);
    const site = process.env.REACT_APP_PUBLIC_SITE_URL;
    if (site) setTag('link[rel="canonical"]', "rel", "canonical", `${site.replace(/\/$/, "")}${path}`);
    if (/preview\.emergentagent\.com$|localhost/.test(window.location.hostname)) setTag('meta[name="robots"]', "name", "robots", "noindex, nofollow");
  }, [path]);
}

// Scrolls to #hash after render; aliases map old anchors onto their new group.
export function useHashScroll(aliases = {}, onArrive) {
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash) return;
    const id = aliases[hash.slice(1)] || hash.slice(1);
    onArrive?.(id);
    const t = setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
    return () => clearTimeout(t);
  }, [hash]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function Cta({ to, children, primary, testid }) {
  const cls = `${primary ? "sbx-cta-1" : "sbx-cta-2"} group inline-flex shrink-0 whitespace-nowrap items-center justify-center gap-2 min-h-12 px-6 rounded-full text-[16px] font-semibold text-center transition-[background-color,transform,box-shadow] duration-200 hover:-translate-y-0.5 ${primary ? "bg-gradient-to-r from-brand-700 via-brand to-[#4f46e5] text-ink-inverse shadow-[0_12px_30px_-12px_rgba(67,56,202,0.8)] hover:shadow-[0_18px_36px_-12px_rgba(67,56,202,0.9)]" : "border-2 border-brand-700 text-brand-800 bg-surface/80 backdrop-blur hover:bg-brand-50"}`;
  const label = <>{typeof children === "string" ? titleCase(children) : children}<span aria-hidden="true" className="transition-transform duration-200 group-hover:translate-x-1">→</span></>;
  return to.startsWith("#") ? <a href={to} className={cls} data-testid={testid}>{label}</a> : <Link to={to} className={cls} data-testid={testid}>{label}</Link>;
}

export function CtaRow({ ctas, testid = "cta" }) {
  return <div className={`mt-8 flex flex-wrap lg:flex-nowrap gap-3 ${ctas.length > 3 ? "[&>a]:px-4 [&>a]:text-[15px]" : ""}`}>{ctas.map(([l, to], i) => <Cta key={l} to={to} primary={i === 0} testid={`${testid}-${i}`}>{l}</Cta>)}</div>;
}

export function PageHero({ eyebrow, h1, lede, ctas, aside, note, testid = "page-hero" }) {
  return (
    <section className="relative overflow-hidden bg-[#f5f6ff] border-b border-brand-100" data-testid={testid}>
      <div className="absolute inset-0 sbx-grid-bg [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_75%)]" aria-hidden="true" />
      <div className="sbx-blob absolute -top-40 -right-32 w-[560px] h-[560px] rounded-full bg-brand-300/45 blur-3xl" aria-hidden="true" />
      <div className="sbx-blob absolute -bottom-48 -left-32 w-[480px] h-[480px] rounded-full bg-[#7dd3fc]/35 blur-3xl [animation-delay:-6s]" aria-hidden="true" />
      <Container className={`relative grid ${aside ? "lg:grid-cols-12" : ""} gap-10 items-center py-14 md:py-24`}>
        <div className={aside ? "lg:col-span-7 min-w-0" : "max-w-[1120px]"}>
          {eyebrow && <p className="sb-rise inline-flex items-center gap-2 rounded-full bg-surface/80 backdrop-blur border border-brand-200 px-4 py-1.5 text-[14px] font-semibold text-brand-800 shadow-xs"><span className="w-2 h-2 rounded-full bg-brand sbx-pulse" aria-hidden="true" />{titleCase(eyebrow)}</p>}
          <h1 className="sb-rise mt-5 font-display font-extrabold text-[34px] sm:text-[44px] xl:text-[50px] leading-[1.08] tracking-[-0.03em] [overflow-wrap:anywhere]" style={{ animationDelay: "80ms" }} data-testid={`${testid}-h1`}>
            <span className="bg-gradient-to-br from-ink via-brand-900 to-brand bg-clip-text text-transparent">{titleCase(h1)}</span>
          </h1>
          {lede && <p className="sb-rise mt-6 text-[17px] sm:text-[18.5px] leading-[30px] text-ink-secondary" style={{ animationDelay: "160ms" }}>{lede}</p>}
          {ctas?.length > 0 && <div className="sb-rise" style={{ animationDelay: "240ms" }}><CtaRow ctas={ctas} testid={`${testid}-cta`} /></div>}
          {note && <p className="mt-4 text-[14px] text-ink-secondary">{note}</p>}
        </div>
        {aside && <div className="lg:col-span-5 min-w-0 sb-rise" style={{ animationDelay: "200ms" }}>{aside}</div>}
      </Container>
    </section>
  );
}

const TONE = {
  light: "bg-surface",
  tint: "bg-gradient-to-b from-[#f5f6ff] to-surface",
  dark: "bg-brand-900 text-ink-inverse",
};

export function Section({ id, title, lede, wash, tone, eyebrow, children, testid }) {
  const t = tone || (wash ? "tint" : "light");
  const dark = t === "dark";
  return (
    <section id={id} className={`relative overflow-hidden scroll-mt-20 py-14 md:py-24 ${TONE[t]}`} data-tone={t} data-testid={testid || `section-${id}`}>
      {dark && <><div className="absolute inset-0 opacity-[0.12] [background-image:radial-gradient(white_1px,transparent_1px)] [background-size:22px_22px]" aria-hidden="true" /><div className="sbx-blob absolute -top-40 right-0 w-[520px] h-[520px] rounded-full bg-brand-500/40 blur-3xl" aria-hidden="true" /></>}
      {!dark && <div className="absolute left-1/2 -translate-x-1/2 top-0 h-px w-[min(1100px,90%)] bg-gradient-to-r from-transparent via-brand-300 to-transparent" aria-hidden="true" />}
      <Container className="relative">
        {eyebrow && <p className={`text-[14px] font-bold uppercase tracking-[0.12em] ${dark ? "text-brand-300" : "text-brand"}`}>{eyebrow}</p>}
        {title && (
          <h2 className={`mt-2 font-display font-extrabold text-[30px] md:text-[44px] leading-[1.08] tracking-[-0.03em] max-w-[26ch] [text-wrap:balance] ${dark ? "!text-white" : ""}`}>
            {dark ? titleCase(title) : <span className="bg-gradient-to-r from-brand-900 via-brand to-[#0284c7] bg-clip-text text-transparent">{titleCase(title)}</span>}
            <span aria-hidden="true" className="block mt-4 h-1.5 w-16 rounded-full bg-gradient-to-r from-brand-400 to-[#38bdf8]" />
          </h2>
        )}
        {lede && <p className={`mt-4 text-[17.5px] max-w-[62ch] ${dark ? "text-brand-100" : "text-ink-secondary"}`}>{lede}</p>}
        <div className="mt-10">{children}</div>
      </Container>
    </section>
  );
}

export const Cards = ({ items, cols = 3, dark }) => (
  <ul className={`grid sm:grid-cols-2 ${cols === 3 ? "lg:grid-cols-3" : ""} gap-5`}>
    {items.map(([t, d], i) => (
      <li key={t} className={`sbx-card rounded-2xl border p-7 ${dark ? "bg-white/[0.06] border-white/15 backdrop-blur" : "bg-surface text-ink border-border-subtle shadow-xs"}`}>
        <span className={`inline-flex w-10 h-10 rounded-xl items-center justify-center font-mono text-[15px] font-bold ${dark ? "bg-brand-500 text-white" : "bg-gradient-to-br from-brand-100 to-[#e0f2fe] text-brand-800"}`} aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
        <h3 className={`mt-4 font-display font-bold text-[19px] leading-[1.25] ${dark ? "!text-white" : ""}`}>{titleCase(t)}</h3>
        <p className={`mt-2 text-[15.5px] leading-[25px] ${dark ? "text-brand-100" : "text-ink-secondary"}`}>{d}</p>
      </li>
    ))}
  </ul>
);

const TIMED = /^(\d{1,2}\.\d{2}\s?[ap]m)\s*·\s*(.+)$/i;

function StepTitle({ t }) {
  const m = t.match(TIMED);
  const label = m ? m[2] : t.replace(/^\d+\.\s+/, "");
  return (
    <h3 className="font-display font-bold text-[19px] flex flex-wrap items-center gap-x-3 gap-y-1.5">
      {m && <span className="inline-flex items-center rounded-full bg-brand-50 border border-brand-200 px-3 py-0.5 font-mono text-[13.5px] font-semibold text-brand-800 lowercase" data-testid="step-time">{m[1]}</span>}
      <span>{titleCase(label)}</span>
    </h3>
  );
}

export const Steps = ({ items }) => (
  <ol className="relative space-y-5">
    <span className="absolute left-[23px] top-3 bottom-3 w-0.5 bg-gradient-to-b from-brand via-[#38bdf8] to-brand-100" aria-hidden="true" />
    {items.map(([t, d], i) => (
      <li key={t} className="relative pl-16">
        <span className="absolute left-0 top-1 w-12 h-12 rounded-full bg-gradient-to-br from-brand-600 to-brand-900 text-white font-mono font-bold text-[16px] inline-flex items-center justify-center shadow-[0_8px_20px_-8px_rgba(67,56,202,0.8)] ring-4 ring-surface" aria-hidden="true">{i + 1}</span>
        <div className="sbx-card rounded-2xl border border-border-subtle bg-surface text-ink p-5 md:p-6 shadow-xs">
          <StepTitle t={t} />
          <p className="mt-1.5 text-[15.5px] leading-[25px] text-ink-secondary max-w-[70ch]">{d}</p>
        </div>
      </li>
    ))}
  </ol>
);

export const Table = ({ head, rows, caption }) => (
  <div className="overflow-x-auto rounded-2xl border border-border-subtle bg-surface text-ink shadow-[0_20px_50px_-30px_rgba(49,46,129,0.4)]">
    <table className="w-full text-left text-[15px] min-w-[520px]">
      {caption && <caption className="text-left px-4 pt-4 font-semibold text-[14px] text-brand-800">{caption}</caption>}
      <thead className="bg-gradient-to-r from-brand-900 to-brand-700"><tr>{head.map((h) => <th key={h} scope="col" className="px-5 py-3.5 text-[13px] uppercase tracking-wide text-white">{titleCase(h)}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r[0]} className="border-t border-border-subtle hover:bg-brand-50/60 transition-colors">{r.map((c, i) => <td key={i} className={`px-5 py-4 align-top ${i === 0 ? "font-semibold" : "text-ink-secondary"}`}>{c}</td>)}</tr>)}</tbody>
    </table>
  </div>
);

export const Example = ({ label, text }) => (
  <div className="mt-6 rounded-2xl bg-gradient-to-r from-brand-900 to-brand-700 text-white p-6 shadow-lg" data-testid="example-callout"><p className="text-[12.5px] font-bold uppercase tracking-[0.12em] text-brand-200">{titleCase(label)}</p><p className="mt-2 font-mono text-[15px]">{text}</p></div>
);

export const Note = ({ children }) => <p className="mt-5 inline-flex gap-2 text-[14.5px] font-medium text-brand-900 bg-highlight-tint rounded-md px-3 py-2"><CheckCircle size={18} weight="fill" className="text-warning shrink-0 mt-0.5" aria-hidden="true" />{children}</p>;

export function Details({ items, testid = "faq" }) {
  return (
    <div className="space-y-3 text-ink" data-testid={testid}>
      <script type="application/ld+json">{JSON.stringify({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: items.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) })}</script>
      {items.map(([q, a], i) => (
        <details key={q} className="group sbx-card rounded-2xl border border-border-subtle bg-surface px-6 open:border-brand-300 open:shadow-md" data-testid={`${testid}-item-${i}`}>
          <summary className="flex items-center justify-between gap-4 py-4 cursor-pointer list-none font-semibold text-[16.5px] min-h-12">{q}<CaretDown size={18} className="shrink-0 transition-transform duration-150 group-open:rotate-180" aria-hidden="true" /></summary>
          <p className="pb-5 text-[15.5px] leading-[25px] text-ink-secondary">{a}</p>
        </details>
      ))}
    </div>
  );
}

export const Paras = ({ paras = [] }) => paras.map((p) => <p key={p.slice(0, 24)} className="mt-3 first:mt-0 text-[16.5px] leading-[27px] text-ink-secondary max-w-[70ch]">{p}</p>);
