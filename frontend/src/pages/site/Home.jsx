import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ForkKnife, FirstAidKit, HardHat, Storefront, Truck } from "@phosphor-icons/react";
import MarketingLayout from "@/components/marketing/Layout";
import { Container } from "@/components/site/Primitives";
import ProductScreen, { TrendSwitcher } from "@/components/site/ProductScreens";
import { Cards, CtaRow, Note, Paras, Section, Steps, Table, useHashScroll, usePageMeta } from "@/components/site/Blocks";
import { HOME_V2 as H } from "@/data/website.v2";
import { titleCase } from "@/lib/titleCase";

const ICON = { trades: HardHat, hospitality: ForkKnife, transport: Truck, healthcare: FirstAidKit, retail: Storefront };

function Hero() {
  return (
    <section className="relative overflow-hidden bg-[#f5f6ff] border-b border-brand-100" data-testid="home-hero">
      <div className="absolute inset-0 sbx-grid-bg [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_75%)]" aria-hidden="true" />
      <div className="sbx-blob absolute -top-40 -right-32 w-[620px] h-[620px] rounded-full bg-brand-300/45 blur-3xl" aria-hidden="true" />
      <div className="sbx-blob absolute -bottom-48 -left-32 w-[480px] h-[480px] rounded-full bg-[#7dd3fc]/35 blur-3xl [animation-delay:-6s]" aria-hidden="true" />
      <Container className="relative grid lg:grid-cols-12 gap-12 items-center py-12 md:py-20">
        <div className="lg:col-span-6 min-w-0">
          <p className="sb-rise inline-flex items-center gap-2 rounded-full bg-surface/80 backdrop-blur border border-brand-200 px-4 py-1.5 text-[14px] font-semibold text-brand-800 shadow-xs" data-testid="home-eyebrow"><span className="w-2 h-2 rounded-full bg-brand sbx-pulse" aria-hidden="true" />{titleCase(H.eyebrow)}</p>
          <h1 className="sb-rise mt-4 font-display font-extrabold text-[36px] sm:text-[52px] lg:text-[62px] leading-[1.02] tracking-[-0.035em] [text-wrap:balance] [overflow-wrap:anywhere]" data-testid="home-h1"><span className="bg-gradient-to-br from-ink via-brand-900 to-brand bg-clip-text text-transparent">{titleCase(H.h1)}</span></h1>
          <p className="mt-5 text-[17px] sm:text-[18px] leading-[29px] text-ink-secondary" data-testid="home-what">{H.lede}</p>
          <CtaRow ctas={[["Explore your industry", "#industries"], ["Start a 14-day free trial", "/register"]]} testid="home-hero-cta" />
          <p className="mt-4 text-[14px] text-ink-secondary">No credit card required. <Link to="/pricing" className="font-semibold text-brand-800 underline" data-testid="home-hero-pricing">Compare Plans and Pricing</Link></p>
        </div>
        <div className="lg:col-span-6 min-w-0">
          <ProductScreen name="supervisor" testid="home-hero-screen" float tilt={-1} />
          <Link to="/industries/trades#project" className="mt-3 inline-flex items-center gap-2 text-[15px] font-semibold text-brand-800 hover:underline" data-testid="home-hero-crew-link">See How the Site Manager Handles It <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
      </Container>
    </section>
  );
}

function Industries() {
  const [s, setS] = useState(H.industries[0].slug);
  const cur = H.industries.find((i) => i.slug === s);
  return (
    <Section id="industries" title={H.industriesTitle} lede={H.industriesLede} eyebrow="Industries" testid="home-industries">
      <ul className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3" aria-label="Industries">
        {H.industries.map((i) => {
          const Icon = ICON[i.slug];
          const on = i.slug === s;
          return (
            <li key={i.slug} className={`sbx-card rounded-2xl border p-5 flex flex-col ${on ? "border-brand-600 bg-brand-50 shadow-md" : "border-border-subtle bg-surface"}`} data-testid={`home-industry-card-${i.slug}`}>
              <Icon size={28} weight="duotone" className="text-brand-700" aria-hidden="true" />
              <Link to={`/industries/${i.slug}`} className="mt-3 font-display font-bold text-[18px] hover:underline" data-testid={`home-industry-link-${i.slug}`}>{titleCase(i.name)}</Link>
              <p className="mt-2 text-[14.5px] leading-[23px] text-ink-secondary flex-1">{i.text}</p>
              <button type="button" aria-pressed={on} onClick={() => setS(i.slug)} className="mt-4 min-h-11 rounded-md border border-border-strong text-[14px] font-semibold hover:bg-surface-hover" data-testid={`home-industry-preview-${i.slug}`}>{on ? "Showing Screen" : "Show Screen"}</button>
            </li>
          );
        })}
      </ul>
      <div className="mt-8 grid lg:grid-cols-12 gap-8 items-center" aria-live="polite" data-testid={`home-industry-switcher-${s}`}>
        <div className="lg:col-span-7 min-w-0" key={s}><ProductScreen name={cur.screen} caption={`Example · ${cur.caption}`} testid="home-switcher-screen" /></div>
        <div className="lg:col-span-5">
          <p className="font-display font-bold text-[26px]">{titleCase(cur.name)}</p>
          <p className="mt-2 text-[16px] text-ink-secondary">{cur.text}</p>
          <Link to={cur.to} className="mt-5 inline-flex items-center gap-2 min-h-12 px-6 rounded-full bg-brand text-ink-inverse font-semibold hover:bg-brand-hover" data-testid="home-switcher-link">{titleCase(cur.cta)} <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
      </div>
    </Section>
  );
}

export default function Home() {
  usePageMeta("/");
  useHashScroll();
  return (
    <MarketingLayout>
      <Hero />
      <Industries />
      <Section id="incident" title={H.incidentTitle} eyebrow="Incident Management" wash testid="home-incident">
        <div className="grid lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7"><Steps items={H.incident} /><Link to="/platform#incidents" className="mt-6 inline-flex items-center gap-2 font-semibold text-brand-800 hover:underline" data-testid="home-incident-link">Explore Incident Management <ArrowRight size={16} aria-hidden="true" /></Link></div>
          <div className="lg:col-span-5"><ProductScreen name="stages" caption="Example · Each corrective action has an owner and a due date" /></div>
        </div>
      </Section>
      <Section id="capabilities" title={H.capTitle} eyebrow="Platform" testid="home-capabilities">
        <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {H.caps.map(([t, d, to]) => <li key={t} className="sbx-card rounded-2xl border border-border-subtle bg-surface p-7 flex flex-col shadow-xs"><h3 className="font-display font-bold text-[19px]">{titleCase(t)}</h3><p className="mt-2 text-[15.5px] leading-[25px] text-ink-secondary flex-1">{d}</p><Link to={to} className="mt-4 text-[15px] font-semibold text-brand-800 hover:underline">Learn More →</Link></li>)}
        </ul>
        <CtaRow ctas={[["Explore the full platform", "/platform"]]} testid="home-platform" />
      </Section>
      <Section id="reporting" title={H.showTitle} eyebrow="Reporting and Evidence" wash testid="home-reporting">
        <div className="grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7"><Paras paras={H.show} /><Note>{H.showNote}</Note><div><Link to="/platform/analytics" className="mt-5 inline-flex items-center gap-2 font-semibold text-brand-800 hover:underline" data-testid="home-reporting-link">See Reporting and Evidence Packs <ArrowRight size={16} aria-hidden="true" /></Link></div></div>
          <div className="lg:col-span-5"><TrendSwitcher testid="home-trend" /></div>
        </div>
      </Section>
      <Section id="roles" title={H.rolesTitle} tone="dark" eyebrow="Roles" testid="home-roles">
        <Table head={["Your role", "What you can see and do"]} rows={H.roles} />
        <Note>{H.rolesNote}</Note>
      </Section>
      <Section id="go-ahead" title={H.goTitle} eyebrow="Clearance" wash testid="home-go-ahead">
        <Paras paras={[H.go]} />
        <Cards cols={2} items={[["Essential", "Flags a missing or expired credential."], ["Professional and Enterprise", "Can block the assignment. An override needs a recorded reason."]]} />
        <CtaRow ctas={[["Compare plans", "/pricing"]]} testid="home-go-compare" />
      </Section>
      <Section id="start" title={H.closeTitle} tone="dark" eyebrow="Get Started" testid="home-close">
        <p className="text-[18px] leading-[29px] text-brand-100 max-w-[62ch]">{H.close}</p>
        <CtaRow ctas={[["Start a 14-day free trial", "/register"], ["Work out my price", "/pricing#quote"]]} testid="home-close-cta" />
      </Section>
    </MarketingLayout>
  );
}
