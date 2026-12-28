import { CheckCircle } from "@phosphor-icons/react";
import MarketingLayout from "@/components/marketing/Layout";
import { siteCase, titleCase } from "@/lib/titleCase";
import { Band, Container, Eyebrow, H2, PrimaryCta, SecondaryCta } from "@/components/site/Primitives";
import { RecordCard } from "@/components/site/Records";
import { INDUSTRY_PAGES } from "@/data/industryPages.copy";
import { PHOTOS } from "@/data/site.copy";
import { ChangedSection, DayOneSection, HonestLine } from "@/components/site/IndustryExtras";
import Faq from "@/components/site/Faq";
import { PlanPriceChart } from "@/components/site/SiteCharts";
import { INDUSTRY_SEGMENT, fillPrices } from "@/lib/pricing";
import { INDUSTRY_EXTRAS } from "@/data/industryExtras.copy";

export default function IndustryPage({ slug }) {
  const p = INDUSTRY_PAGES[slug];
  const x = INDUSTRY_EXTRAS[slug];
  return (
    <MarketingLayout>
      <section className="relative overflow-hidden bg-[image:var(--gradient-wash)]" data-testid={`industry-hero-${slug}`}>
        <div aria-hidden="true" className="pointer-events-none absolute -top-32 -right-32 h-[520px] w-[520px] rounded-full bg-brand-200/40 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 [background-image:radial-gradient(rgba(67,56,202,0.08)_1px,transparent_1px)] [background-size:22px_22px]" />
        <Container className="relative grid lg:grid-cols-12 gap-10 lg:gap-14 items-start py-16 md:py-24">
          <div className="lg:col-span-7 min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center h-9 px-4 rounded-full bg-brand text-ink-inverse text-[15px] font-semibold shadow-sm" data-testid="industry-badge">{siteCase(p.name)}</span>
              <span className="text-[15px] font-semibold text-brand-800">{p.eyebrow}</span>
            </div>
            <h1 className="sb-rise font-display font-extrabold text-[38px] sm:text-[50px] lg:text-[58px] leading-[1.04] tracking-[-0.035em] mt-6 [text-wrap:balance]" data-testid="industry-h1">
              <span className="bg-gradient-to-r from-brand-900 via-brand to-[#0284c7] bg-clip-text text-transparent">{titleCase(p.h1)}</span>
            </h1>
            <div className="mt-6 h-1.5 w-20 rounded-full bg-gradient-to-r from-brand to-[#0284c7]" aria-hidden="true" />
            <p className="mt-6 text-[18px] leading-[29px] text-ink">{p.lede}</p>
            <div className="mt-8 flex flex-wrap gap-3 [&>a]:max-w-full [&>a]:whitespace-normal [&>a]:text-center">
              <PrimaryCta to={`/register?industry=${slug}`} testid="industry-start-trial">Start 14 Day Free Trial</PrimaryCta>
              <SecondaryCta to="#screen" testid="industry-secondary">{siteCase(p.secondary)}</SecondaryCta>
            </div>
            <ul className="mt-8 grid sm:grid-cols-3 gap-3" data-testid="industry-hero-points">
              {["Configured for your industry on day one", "Working in under an hour", "Published price, no setup fee"].map((t, i) => (
                <li key={t} className="sb-rise flex items-start gap-2 rounded-lg bg-surface/80 backdrop-blur border border-brand-100 p-3 text-[15px] font-medium text-ink shadow-xs" style={{ animationDelay: `${150 + i * 80}ms` }}><CheckCircle size={20} weight="fill" className="text-brand-600 shrink-0" aria-hidden="true" />{t}</li>
              ))}
            </ul>
            <p className="mt-5 text-[15px] text-ink-secondary">{p.from}</p>
          </div>
          <div className="lg:col-span-5 min-w-0 lg:mt-10 rounded-[24px] bg-gradient-to-br from-brand-500 via-brand-700 to-brand-900 p-5 sm:p-7 shadow-xl ring-1 ring-brand-300/40 lg:rotate-[0.6deg] hover:rotate-0 transition-transform duration-300"><RecordCard type={p.record} /></div>
        </Container>
      </section>

      <Band testid="industry-moment">
        <div className="grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 rounded-pricing overflow-hidden aspect-[4/3]">
            <img src={PHOTOS[slug].src} alt={PHOTOS[slug].alt} className="w-full h-full object-cover" />
          </div>
          <div className="lg:col-span-6">
            <Eyebrow>The moment</Eyebrow>
            <H2 className="mt-2">{p.momentTitle}</H2>
            {p.moment.map((t) => <p key={t.slice(0, 20)} className="mt-4 text-[16px] leading-[26px] text-ink-secondary">{t}</p>)}
          </div>
        </div>
      </Band>

      <Band wash testid="industry-screen">
        <div id="screen" className="grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5">
            <Eyebrow>The screen</Eyebrow>
            <H2 className="mt-2">{p.screenTitle}</H2>
            <p className="mt-4 text-[16px] leading-[25px] text-ink-secondary">{p.screen}</p>
          </div>
          <div className="lg:col-span-7"><RecordCard type={p.record} /></div>
        </div>
      </Band>

      <Band testid="industry-covers">
        <H2>What it covers</H2>
        <ul className="mt-10 grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {p.covers.map(([t, d], i) => (
            <li key={t} className="sb-rise bg-surface-sunken rounded-lg p-6 border border-transparent hover:border-brand-200 hover:-translate-y-1 hover:shadow-md transition-[transform,box-shadow,border-color] duration-200" style={{ animationDelay: `${i * 70}ms` }}>
              <h3 className="font-semibold text-[16px]">{siteCase(t.replace(/[.,]$/, ""))}</h3>
              <p className="mt-1.5 text-[15px] text-ink-secondary">{d}</p>
            </li>
          ))}
        </ul>
      </Band>

      <ChangedSection x={x} slug={slug} />

      <Band wash testid="industry-obligations">
        <div className="max-w-[68ch]">
          <H2>Obligations named</H2>
          <p className="mt-4 text-[16px] leading-[25px] text-ink-secondary">{p.obligations}</p>
          <p className="mt-4 text-[14px] font-medium text-brand-700" data-testid="industry-obligations-checked">Checked on 7 December 2026</p>
        </div>
      </Band>

      <DayOneSection x={x} slug={slug} />
      <Faq title="The eight questions" items={x.faq.map(([q, a]) => [q, fillPrices(a)])} testid="industry-faq" />

      <Band testid="industry-pricing">
        <div className="grid lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7">
            <H2>Pricing and limit</H2>
            <p className="mt-4 text-[16px] leading-[25px] text-ink-secondary"><span className="block font-mono text-[34px] text-brand-700 mb-2">{fillPrices(p.price).replace(/^.*?(A\$[\d,]+).*$/, "$1")}<span className="font-sans text-[14px] text-ink-muted"> a month</span></span> {fillPrices(p.priceText)}</p>
            <div className="mt-5 rounded-xl border-l-4 border-brand-600 bg-brand-50 p-4 text-[15px]" data-testid="industry-limit"><span className="font-semibold">Honest limit. </span>{p.limit}</div>
          </div>
          <div className="lg:col-span-5 flex flex-wrap gap-3 lg:justify-end items-end">
            <SecondaryCta to={`/pricing?industry=${slug}`} testid="industry-see-pricing">See {siteCase(p.name)} pricing</SecondaryCta>
            <PrimaryCta to={`/register?industry=${slug}`} testid="industry-bottom-trial">Start 14 Day Free Trial</PrimaryCta>
          </div>
        </div>
        <div className="mt-12"><PlanPriceChart segKey={INDUSTRY_SEGMENT[slug] || "trades"} testid="industry-price-chart" title={`What ${siteCase(p.name).toLowerCase()} pricing looks like as you grow`} /></div>
      </Band>
      <HonestLine text={x.honest} />
    </MarketingLayout>
  );
}
