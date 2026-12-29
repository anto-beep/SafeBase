import MarketingLayout from "@/components/marketing/Layout";
import ProductScreen, { TrendSwitcher } from "@/components/site/ProductScreens";
import { Cards, CtaRow, Note, PageHero, Paras, Section, Table, usePageMeta } from "@/components/site/Blocks";
import { ANALYTICS_V2 as A } from "@/data/website.v2";
import { titleCase } from "@/lib/titleCase";

const Split = ({ paras, screen, note, flip }) => (
  <div className="grid lg:grid-cols-12 gap-10 items-center">
    <div className={`lg:col-span-7 ${flip ? "lg:order-2" : ""}`}><Paras paras={paras} />{note && <Note>{note}</Note>}</div>
    <div className="lg:col-span-5 min-w-0"><ProductScreen name={screen} /></div>
  </div>
);

const Stats = () => (
  <ul className="grid grid-cols-2 lg:grid-cols-4 gap-4" data-testid="analytics-stats">
    {A.stats.map(([t, d]) => (
      <li key={t} className="sbx-card rounded-2xl border border-white/15 bg-white/[0.06] p-6">
        <p className="font-display font-extrabold text-[26px] !text-white">{titleCase(t)}</p>
        <p className="mt-1.5 text-[15px] leading-[23px] text-brand-100">{d}</p>
      </li>
    ))}
  </ul>
);

export default function AnalyticsPage() {
  usePageMeta("/platform/analytics");
  return (
    <MarketingLayout>
      <PageHero testid="analytics-page" eyebrow={A.eyebrow} h1={A.h1} lede={A.lede} ctas={A.ctas} aside={<TrendSwitcher testid="analytics-hero-screen" />} />
      <Section id="at-a-glance" tone="dark" testid="analytics-glance"><Stats /></Section>
      <Section id="trends" title={A.trendsTitle} testid="analytics-trends"><Split paras={A.trends} screen="analytics" /></Section>
      <Section id="ask" title={A.askTitle} wash testid="analytics-ask"><Split paras={A.ask} screen="ask" note={A.askNote} flip /></Section>
      <Section id="dashboards" title={A.dashTitle} testid="analytics-dashboards"><Cards items={A.dash} cols={2} /></Section>
      <Section id="reports" title={A.reportTitle} tone="dark" testid="analytics-reports"><Cards items={A.reports} dark /></Section>
      <Section id="access" title={A.accessTitle} testid="analytics-access"><Split paras={A.access} screen="pack" /></Section>
      <Section id="plans" title={A.plansTitle} wash testid="analytics-plans">
        <Table head={["Feature", "Essential", "Professional", "Enterprise"]} rows={A.plans} />
        <CtaRow ctas={[["Start 14 Day Free Trial", "/register"], ["See Full Pricing", "/pricing"]]} testid="analytics-plans-cta" />
      </Section>
    </MarketingLayout>
  );
}
