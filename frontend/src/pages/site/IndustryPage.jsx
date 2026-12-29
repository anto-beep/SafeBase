import MarketingLayout from "@/components/marketing/Layout";
import ProductScreen from "@/components/site/ProductScreens";
import { Cards, CtaRow, Details, Example, Note, PageHero, Paras, Section, Steps, Table, useHashScroll, usePageMeta } from "@/components/site/Blocks";
import { Link } from "react-router-dom";
import { INDUSTRIES_V2, INDUSTRY_ANALYTICS } from "@/data/website.v2";
import { titleCase } from "@/lib/titleCase";

function Body({ s }) {
  return (
    <>
      {s.type === "steps" && <Steps items={s.items} />}
      {s.type === "cards" && <Cards items={s.items} />}
      {s.type === "table" && <Table head={s.head} rows={s.rows} />}
      {s.paras && <Paras paras={s.paras} />}
      {s.list && <><h3 className="mt-6 font-display font-bold text-[19px]">{titleCase(s.listTitle)}</h3><ul className="mt-3 space-y-2 list-disc pl-5 text-[16px] text-ink-secondary">{s.list.map((l) => <li key={l}>{l}</li>)}</ul></>}
      {s.type === "service" && <div className="mt-6"><Cards items={s.items} /></div>}
      {s.note && <Note>{s.note}</Note>}
      {s.table && <div className="mt-6"><Table {...s.table} /></div>}
      {s.example && <Example label={s.example[0]} text={s.example[1]} />}
      {s.after && <p className="mt-5 text-[16px] leading-[26px] text-ink-secondary max-w-[70ch]">{s.after}</p>}
      {s.link && <Link to={s.link[1]} className="mt-6 inline-flex min-h-12 items-center px-5 rounded-md border-2 border-brand-700 text-brand-800 font-semibold hover:bg-brand-50" data-testid={`section-link-${s.id}`}>{titleCase(s.link[0])}</Link>}
    </>
  );
}

function IndustryAnalytics({ slug }) {
  const a = INDUSTRY_ANALYTICS[slug];
  if (!a) return null;
  return (
    <Section id="analytics" title={a.title} lede={a.lede} eyebrow="Analytics and Reporting" wash testid="industry-analytics">
      <ul className="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Example measures">
        {a.kpis.map(([l, v, n]) => (
          <li key={l} className="sbx-card relative overflow-hidden rounded-2xl border border-border-subtle bg-surface text-ink p-5 shadow-xs" data-testid={`industry-kpi-${l.toLowerCase().replace(/[^a-z]+/g, "-")}`}>
            <span className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-brand to-[#38bdf8]" aria-hidden="true" /><p className="text-[14px] font-semibold text-ink-secondary">{l}</p>
            <p className="mt-2 font-mono font-semibold text-[32px] leading-none text-brand-800">{v}</p>
            <p className="mt-2 text-[13.5px] text-ink-secondary">{n}</p>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[13px] text-ink-muted">Example figures from a sample business.</p>
      <div className="mt-8"><Cards items={a.items} /></div>
      <CtaRow ctas={[["Explore Analytics and Reporting", "/platform/analytics"], ["Compare Plans", `/pricing?industry=${slug === "healthcare" ? "aged_care" : slug}`]]} testid="industry-analytics-cta" />
    </Section>
  );
}

export default function IndustryPage({ slug }) {
  const p = INDUSTRIES_V2[slug];
  usePageMeta(`/industries/${slug}`);
  useHashScroll();
  return (
    <MarketingLayout>
      <PageHero testid={`industry-hero-${slug}`} eyebrow={p.eyebrow} h1={p.h1} lede={p.lede} ctas={p.ctas}
        aside={<ProductScreen name={p.screen} caption={p.caption} testid="industry-screen" float tilt={-1} />} />
      {p.sections.map((s, i) => (
        <Section key={s.id} id={s.id} title={s.title} lede={s.lede} wash={i % 2 === 0} testid={`industry-section-${s.id}`}>
          {s.sub && <h3 className="-mt-4 mb-6 font-display font-semibold text-[22px] text-brand-800">{titleCase(s.sub)}</h3>}
          {i === 0 ? (
            <div className="grid lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-7 min-w-0"><Body s={s} /></div>
              <div className="lg:col-span-5 min-w-0"><ProductScreen name={p.second} caption={p.secondCaption} testid="industry-second-screen" /></div>
            </div>
          ) : <Body s={s} />}
        </Section>
      ))}
      <IndustryAnalytics slug={slug} />
      <Section id="questions" title={p.faqTitle} tone="dark" eyebrow="Questions" testid="industry-faq-section">
        <Details items={p.faq} testid="industry-faq" />
        <CtaRow ctas={p.close} testid="industry-close" />
      </Section>
    </MarketingLayout>
  );
}
