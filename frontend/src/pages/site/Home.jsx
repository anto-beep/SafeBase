import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle, Gear, UsersThree, UserSwitch, PlugsConnected, HardHat, ForkKnife, Truck, FirstAidKit, Storefront, FileText, CalendarCheck, HandPalm, Timer, BellRinging, Gift, Calculator, ShieldCheck } from "@phosphor-icons/react";

const PROOF_ICON = { BellRinging, Gift, Calculator, ShieldCheck };
// One shade per industry so each stands out: [background, text, border]
const IND_SHADE = {
  trades: ["#fff7ed", "#9a3412", "#fed7aa"],
  hospitality: ["#fdf2f8", "#9d174d", "#fbcfe8"],
  transport: ["#eff6ff", "#1e40af", "#bfdbfe"],
  healthcare: ["#ecfdf5", "#065f46", "#a7f3d0"],
  retail: ["#f5f3ff", "#5b21b6", "#ddd6fe"],
};
import MarketingLayout from "@/components/marketing/Layout";
import { Band, Container, H2, PrimaryCta, SecondaryCta } from "@/components/site/Primitives";
import { RecordCard } from "@/components/site/Records";
import { HOME, PHOTOS, PROOF, INDUSTRY_NAV } from "@/data/site.copy";
import { INDUSTRY_PAGES } from "@/data/industryPages.copy";
import { siteCase } from "@/lib/titleCase";
import { HOME_EXTRAS } from "@/data/industryExtras.copy";
import { StartingPriceChart } from "@/components/site/SiteCharts";

const IND_ICON = { trades: HardHat, hospitality: ForkKnife, transport: Truck, healthcare: FirstAidKit, retail: Storefront };
const DO_ICON = [FileText, CalendarCheck, HandPalm, Timer];
const PAY_ICON = [Gear, UsersThree, UserSwitch, PlugsConnected];

function Hero() {
  return (
    <section className="relative overflow-hidden bg-surface" data-testid="home-hero">
      <div className="absolute inset-0 bg-[image:var(--gradient-wash)]" aria-hidden="true" />
      <Container className="relative grid lg:grid-cols-12 gap-12 items-center pt-14 pb-16 md:pt-20 md:pb-24">
        <div className="lg:col-span-6 min-w-0">
          <span className="inline-flex items-center gap-2 h-8 px-3 rounded-full bg-brand-100 text-brand-800 text-[13px] font-semibold">
            <span className="w-1.5 h-1.5 rounded-full bg-brand-600" aria-hidden="true" />WHS and compliance software, built in Australia
          </span>
          <h1 className="font-display font-semibold text-[36px] min-[400px]:text-[42px] sm:text-[64px] lg:text-[76px] leading-[1.0] tracking-[-0.04em] mt-6 [overflow-wrap:anywhere]" data-testid="home-h1">
            Be ready<br /><span className="bg-gradient-to-r from-brand-500 to-brand-800 bg-clip-text text-transparent">before they ask.</span>
          </h1>
          <p className="mt-6 text-[18px] leading-[28px] text-ink-secondary max-w-[50ch]" data-testid="home-what">
            SafeBase writes your safety documents, tracks every licence and ticket, warns about uncleared workers on Essential and stops them starting on Professional, and runs the regulator clocks. Built for trades, hospitality, transport, healthcare and retail.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <PrimaryCta to="/register" testid="hero-start-trial">Start 14 Day Free Trial</PrimaryCta>
            <SecondaryCta to="/pricing#quote" testid="hero-build-quote">Build a Quote in 2 Minutes</SecondaryCta>
          </div>
          <p className="mt-4 text-[13.5px] text-ink-muted">{HOME.reassurance}</p>
        </div>
        <div className="lg:col-span-6 min-w-0">
          <div className="relative rounded-[20px] bg-gradient-to-br from-brand-500 via-brand-700 to-brand-900 p-5 sm:p-8 shadow-md overflow-hidden" data-testid="hero-visual">
            <div className="absolute inset-0 opacity-20 [background-image:radial-gradient(white_1px,transparent_1px)] [background-size:18px_18px]" aria-hidden="true" />
            <div className="relative"><RecordCard type="clearance" /></div>
            <div className="relative mt-4 sm:-mt-8 sm:ml-24"><RecordCard type="block" /></div>
          </div>
        </div>
      </Container>
      <Container className="relative pb-10">
        <ul className="flex flex-wrap gap-2" aria-label="Industries SafeBase is built for">
          {Object.entries(INDUSTRY_PAGES).map(([slug, p]) => {
            const Icon = IND_ICON[slug];
            const [bg, fg, bd] = IND_SHADE[slug] || ["#eef2ff", "#4338ca", "#c7d2fe"];
            return <li key={slug}><Link to={`/industries/${slug}`} className="inline-flex items-center gap-2 h-11 px-5 rounded-full border text-[15px] font-semibold shadow-sm transition-[transform,box-shadow] duration-150 hover:-translate-y-0.5 hover:shadow-md" style={{ background: bg, color: fg, borderColor: bd }} data-testid={`home-industry-chip-${slug}`}><Icon size={20} weight="duotone" aria-hidden="true" />{siteCase(p.name)}</Link></li>;
          })}
        </ul>
      </Container>
    </section>
  );
}

function WhatItDoes() {
  const [i, setI] = useState(0);
  const f = HOME.four[i];
  return (
    <Band testid="home-what-it-does">
      <p className="text-[13.5px] font-semibold text-brand-600">What SafeBase delivers</p>
      <H2 className="mt-2">{HOME.fourTitle}</H2>
      <div className="mt-10 grid lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 space-y-2" role="tablist" aria-label="What SafeBase does">
          {HOME.four.map((x, k) => {
            const Icon = DO_ICON[k];
            const on = k === i;
            return (
              <button key={x.title} type="button" role="tab" aria-selected={on} onClick={() => setI(k)} onMouseEnter={() => setI(k)}
                className={`w-full text-left rounded-xl p-5 border transition-[background-color,border-color,box-shadow] duration-150 ${on ? "bg-surface border-brand-300 shadow-md" : "bg-transparent border-transparent hover:bg-surface"}`} data-testid={`does-tab-${k}`}>
                <span className="flex items-center gap-3">
                  <span className={`w-10 h-10 rounded-lg inline-flex items-center justify-center ${on ? "bg-brand-600 text-ink-inverse" : "bg-brand-100 text-brand-700"}`}><Icon size={20} aria-hidden="true" /></span>
                  <span className="font-display font-semibold text-[19px]">{siteCase(x.title.replace(/\.$/, ""))}</span>
                </span>
                {on && <span className="block mt-3 text-[15px] text-ink-secondary">{x.text.split(". ").slice(0, 2).join(". ").replace(/\.?$/, ".")}</span>}
              </button>
            );
          })}
        </div>
        <div className="lg:col-span-7 rounded-[20px] bg-brand-50 border border-brand-100 p-5 sm:p-8" role="tabpanel"><RecordCard type={f.record} /></div>
      </div>
    </Band>
  );
}

function Chooser() {
  const slugs = Object.keys(INDUSTRY_PAGES);
  const [s, setS] = useState("trades");
  const p = INDUSTRY_PAGES[s];
  const line = HOME.chooser.find((c) => c.slug === s).line;
  return (
    <section className="py-14 md:py-24 bg-surface-sunken" data-testid="home-industry-chooser">
      <Container>
        <p className="text-[13.5px] font-semibold text-brand-600">Your industry, configured on day one</p>
        <H2 className="mt-2">{HOME.chooserTitle}</H2>
        <p className="mt-3 text-ink-secondary max-w-[56ch]">{HOME.chooserLede}</p>
        <div className="mt-8 flex flex-wrap gap-2" role="tablist" aria-label="Industry">
          {slugs.map((k) => {
            const Icon = IND_ICON[k];
            return (
              <button key={k} type="button" role="tab" aria-selected={k === s} onClick={() => setS(k)}
                className={`inline-flex items-center gap-2 h-11 px-5 rounded-full text-[14.5px] font-semibold border transition-colors duration-150 ${k === s ? "bg-brand-700 text-ink-inverse border-brand-700" : "bg-surface border-border-subtle hover:border-brand-300"}`} data-testid={`chooser-${k}`}>
                <Icon size={18} aria-hidden="true" />{siteCase(INDUSTRY_PAGES[k].name)}
              </button>
            );
          })}
        </div>
        <div className="mt-6 grid lg:grid-cols-12 gap-6 items-stretch" role="tabpanel" data-testid={`chooser-panel-${s}`}>
          <div className="lg:col-span-7 relative rounded-[20px] overflow-hidden min-h-[360px] lg:min-h-[520px]">
            <img key={s} src={PHOTOS[s].src} alt={PHOTOS[s].alt} className="absolute inset-0 w-full h-full object-cover animate-fade-in" />
            <div className="absolute inset-0 bg-gradient-to-t from-brand-900/85 via-brand-900/20 to-transparent" aria-hidden="true" />
            <div className="absolute left-0 right-0 bottom-0 p-6 md:p-8 text-ink-inverse">
              <p className="font-display font-semibold text-[20px] md:text-[26px] lg:text-[30px] leading-[1.15] lg:whitespace-nowrap lg:truncate">{siteCase(p.h1)}</p>
              <p className="mt-2 text-[15px] opacity-90 max-w-[52ch]">{line}</p>
            </div>
          </div>
          <div className="lg:col-span-5 flex flex-col gap-4">
            <RecordCard type={p.record} />
            <ul className="bg-surface rounded-xl border border-border-subtle p-5 space-y-3">
              {p.covers.slice(0, 3).map(([t]) => <li key={t} className="flex gap-2 text-[14.5px] font-medium"><CheckCircle size={18} weight="fill" className="text-brand-600 shrink-0" aria-hidden="true" />{siteCase(t.replace(/[.,]$/, ""))}</li>)}
            </ul>
            <Link to={`/industries/${s}`} className="inline-flex items-center justify-center gap-2 h-12 rounded-md bg-brand text-ink-inverse font-semibold hover:bg-brand-hover" data-testid="chooser-explore">Explore {siteCase(p.name)} <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
        </div>
      </Container>
    </section>
  );
}

function StandOut() {
  return (
    <section className="py-14 md:py-24 bg-brand-900 text-ink-inverse relative overflow-hidden" data-testid="home-paying">
      <div className="absolute -top-40 -right-40 w-[520px] h-[520px] rounded-full bg-brand-600/40 blur-3xl" aria-hidden="true" />
      <Container className="relative">
        <p className="text-[13.5px] font-semibold text-brand-300">How SafeBase stands out</p>
        <h2 className="mt-3 font-display font-bold text-[34px] md:text-[48px] lg:text-[56px] leading-[1.05] tracking-[-0.03em] max-w-[20ch] [text-wrap:balance]" data-testid="home-paying-title">
          <span className="bg-gradient-to-r from-white via-brand-100 to-brand-300 bg-clip-text text-transparent">{siteCase(HOME.payingTitle)}</span>
        </h2>
        <span className="mt-5 block h-1 w-24 rounded-full bg-brand-400" aria-hidden="true" />
        <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {HOME.paying.map((p, k) => {
            const Icon = PAY_ICON[k];
            return (
              <div key={p.title} className="rounded-xl bg-ink-inverse/[0.06] border border-ink-inverse/10 p-6 backdrop-blur">
                <span className="w-11 h-11 rounded-lg bg-brand-500 inline-flex items-center justify-center"><Icon size={22} aria-hidden="true" /></span>
                <h3 className="mt-4 font-semibold text-[17px]">{siteCase(p.title.replace(/\.$/, ""))}</h3>
                <p className="mt-2 text-[14px] text-brand-200">{p.text.split(". ")[0]}.</p>
              </div>
            );
          })}
        </div>
      </Container>
    </section>
  );
}

function Moments() {
  return (
    <Band testid="home-moments">
      <H2>{HOME.momentsTitle}</H2>
      <ol className="mt-10 grid lg:grid-cols-3 gap-6">
        {HOME.moments.map((m, k) => (
          <li key={m.when} className="relative rounded-xl border border-border-subtle bg-surface p-6 shadow-xs">
            <span className="font-mono text-[13px] text-brand-600">0{k + 1}</span>
            <p className="mt-2 font-display font-semibold text-[22px]">{m.when.replace(/\.$/, "")}</p>
            <p className="mt-2 text-[15px] text-ink-secondary">{m.text}</p>
          </li>
        ))}
      </ol>
    </Band>
  );
}

function Proof() {
  return (
    <section className="relative overflow-hidden bg-brand-900 text-white py-16 md:py-20" data-testid="home-proof">
      <div className="absolute inset-0 opacity-[0.12] [background-image:radial-gradient(white_1px,transparent_1px)] [background-size:22px_22px]" aria-hidden="true" />
      <Container className="relative">
        <div className="max-w-2xl">
          <p className="text-[14px] font-semibold text-brand-200">Why teams switch</p>
          <h2 className="mt-2 font-display font-semibold text-[28px] md:text-[36px] leading-[1.15] tracking-[-0.02em] !text-white">Four promises you can check before you sign up.</h2>
        </div>
        <ul className="mt-10 grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {PROOF.map((p, k) => {
            const Icon = PROOF_ICON[p.icon];
            return (
              <li key={p.title} className="group flex flex-col rounded-2xl bg-white/[0.06] border border-white/10 p-6 backdrop-blur-sm transition-[transform,background-color,border-color] duration-300 hover:-translate-y-1 hover:bg-white/[0.1] hover:border-white/25" data-testid={`home-proof-${k + 1}`}>
                <span className="w-11 h-11 rounded-xl inline-flex items-center justify-center" style={{ background: `${p.tone}26`, color: p.tone }}><Icon size={24} weight="fill" aria-hidden="true" /></span>
                <p className="mt-5 flex items-baseline gap-2"><span className="font-mono text-[34px] lg:text-[30px] xl:text-[36px] leading-none whitespace-nowrap tracking-[-0.04em]" style={{ color: p.tone }}>{p.big}</span><span className="text-[14px] font-semibold text-brand-200 whitespace-nowrap">{p.unit}</span></p>
                <h3 className="mt-3 text-[18px] xl:text-[15px] 2xl:text-[17px] font-bold !text-white whitespace-nowrap tracking-[-0.01em]">{p.title}</h3>
                <p className="mt-2 text-[15px] leading-[24px] text-brand-100 flex-1">{p.label}</p>
                <Link to={p.to} className="mt-5 inline-flex items-center gap-2 text-[15px] font-semibold text-white group-hover:underline" data-testid={`home-proof-link-${k + 1}`}>{p.cta}<ArrowRight size={16} className="transition-transform duration-200 group-hover:translate-x-1" aria-hidden="true" /></Link>
              </li>
            );
          })}
        </ul>
      </Container>
    </section>
  );
}

function BeforeLunch() {
  return (
    <Band testid="home-before-lunch">
      <div className="grid lg:grid-cols-12 gap-10">
        <div className="lg:col-span-5">
          <p className="text-[14px] font-semibold text-brand-600">Live in under an hour</p>
          <H2 className="mt-2">{HOME_EXTRAS.lunchTitle}</H2>
          <Link to="/live-in-a-day" className="mt-6 inline-flex items-center gap-2 text-[15px] font-semibold text-brand-700 hover:underline" data-testid="home-live-in-a-day">See What the First Hour Looks Like <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
        <div className="lg:col-span-7 space-y-4">{HOME_EXTRAS.lunch.map((t) => <p key={t.slice(0, 20)} className="text-[16px] leading-[27px] text-ink-secondary">{t}</p>)}</div>
      </div>
      <ol className="mt-12 grid sm:grid-cols-2 lg:grid-cols-4 gap-4" data-testid="home-steps">
        {HOME_EXTRAS.steps.map(([t, d], k) => (
          <li key={t} className="sb-step group relative rounded-xl bg-brand-50 border border-brand-100 p-6 overflow-hidden transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-1.5 hover:shadow-lg hover:border-brand-300" style={{ "--sb-step": `${k * 140}ms` }} data-testid={`home-step-${k + 1}`}>
            <span aria-hidden="true" className="sb-step-bar absolute left-0 top-0 h-1 bg-gradient-to-r from-brand-500 to-[#0284c7]" />
            <span className="sb-step-num relative inline-flex items-center justify-center w-12 h-12 rounded-full bg-surface border border-brand-200 font-mono text-[24px] text-brand-700 leading-none transition-transform duration-300 group-hover:scale-110 group-hover:rotate-[-6deg]">{k + 1}</span>
            <p className="mt-3 font-semibold text-[17px]">{t}</p>
            <p className="mt-1.5 text-[15px] text-ink-secondary">{d}</p>
          </li>
        ))}
      </ol>
      <p className="mt-6 text-[15px] text-ink-secondary italic">{HOME_EXTRAS.stepsCaption}</p>
      <div className="mt-14 grid lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-5">
          <p className="text-[14px] font-semibold text-brand-600">Published, not negotiated</p>
          <p className="mt-2 font-display font-semibold text-[28px] md:text-[34px] leading-[1.15] tracking-[-0.02em]">Every industry has a price you can see before you talk to anyone.</p>
          <Link to="/pricing" className="mt-5 inline-flex items-center gap-2 text-[15px] font-semibold text-brand-700 hover:underline" data-testid="home-chart-pricing-link">Work Out Your Own Price <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
        <div className="lg:col-span-7"><StartingPriceChart /></div>
      </div>
    </Band>
  );
}

function WhatChanged() {
  return (
    <Band wash testid="home-what-changed">
      <div className="grid lg:grid-cols-12 gap-10">
        <div className="lg:col-span-5">
          <p className="text-[14px] font-semibold text-brand-600">What changed</p>
          <H2 className="mt-2">{HOME_EXTRAS.changedTitle}</H2>
          <p className="mt-4 text-[16px] leading-[26px] text-ink-secondary">{HOME_EXTRAS.changedLead}</p>
          <ul className="mt-6 space-y-2">{INDUSTRY_NAV.map((i) => <li key={i.slug}><Link to={`/industries/${i.slug}`} className="inline-flex items-center gap-2 text-[15px] font-semibold text-brand-700 hover:underline" data-testid={`home-changed-link-${i.slug}`}>See what applies to {i.name.toLowerCase()} <ArrowRight size={14} aria-hidden="true" /></Link></li>)}</ul>
        </div>
        <ul className="lg:col-span-7 space-y-3">
          {HOME_EXTRAS.changed.map((t) => <li key={t.slice(0, 24)} className="flex gap-3 rounded-xl bg-surface border border-border-subtle p-5 text-[15.5px] leading-[24px]"><CheckCircle size={20} weight="fill" className="text-brand-600 shrink-0 mt-0.5" aria-hidden="true" />{t}</li>)}
        </ul>
      </div>
      <p className="mt-8 text-[14px] font-medium text-brand-800" data-testid="home-changed-checked">{HOME_EXTRAS.changedClose}</p>
    </Band>
  );
}

function WhyNotOthers() {
  const [lead, ...rest] = HOME_EXTRAS.others;
  return (
    <Band testid="home-why-not-others">
      <div className="grid lg:grid-cols-12 gap-10">
        <div className="lg:col-span-4">
          <H2>{HOME_EXTRAS.othersTitle}</H2>
          <p className="mt-4 text-[16px] text-ink-secondary">{lead}</p>
          <Link to="/compare" className="mt-6 inline-flex items-center gap-2 text-[15px] font-semibold text-brand-700 hover:underline" data-testid="home-compare-link">The Longer Comparison, Including What Each of Them Does Better Than Us <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
        <div className="lg:col-span-8 grid sm:grid-cols-2 gap-4">
          {rest.map((t, k) => <p key={t.slice(0, 20)} className={`rounded-xl p-6 text-[15px] leading-[24px] ${k === rest.length - 1 ? "bg-brand-900 text-ink-inverse" : "bg-surface-sunken text-ink-secondary"}`}>{t}</p>)}
        </div>
      </div>
    </Band>
  );
}

export default function Home() {
  return (
    <MarketingLayout>
      <Hero />
      <Proof />
      <BeforeLunch />
      <WhatItDoes />
      <Chooser />
      <StandOut />
      <Moments />
      <WhatChanged />
      <Band wash testid="home-limit">
        <div className="bg-surface border border-border-subtle rounded-[20px] shadow-sm p-8 md:p-12 grid lg:grid-cols-12 gap-6 border-l-4 border-l-brand-600">
          <H2 className="lg:col-span-4">{HOME.limitTitle}</H2>
          <p className="lg:col-span-8 text-[17px] leading-[27px] text-ink-secondary max-w-[68ch]">{HOME.limit}</p>
        </div>
      </Band>
      <WhyNotOthers />
      <section className="pb-16 md:pb-24 bg-[image:var(--gradient-wash)]" data-testid="home-pricing">
        <Container>
          <div className="rounded-[20px] bg-gradient-to-br from-brand-600 to-brand-900 text-ink-inverse p-8 md:p-14 grid lg:grid-cols-12 gap-8 items-center shadow-md">
            <div className="lg:col-span-7">
              <h2 className="font-display font-semibold text-[30px] md:text-[40px] leading-[1.1] tracking-[-0.02em] [text-wrap:balance] max-w-[30ch]">{siteCase(HOME.pricingTitle)}</h2>
              <p className="mt-3 text-[16px] text-brand-100 max-w-[56ch]">{HOME.pricingLede}</p>
            </div>
            <div className="lg:col-span-5 lg:text-right">
              <p className="text-[13.5px] text-brand-200">Plans from</p>
              <p className="font-mono text-[48px] leading-none">A$169</p>
              <p className="text-[14px] text-brand-200 mt-1">a month for a single retail store, A$199 for most other industries. Published and before GST.</p>
              <div className="mt-6 flex flex-wrap gap-3 lg:justify-end">
                <Link to="/pricing" className="inline-flex items-center h-11 px-5 rounded-md bg-surface text-brand-800 font-semibold hover:bg-brand-50" data-testid="home-see-pricing">See Pricing</Link>
                <Link to="/pricing#quote" className="inline-flex items-center h-11 px-5 rounded-md border border-ink-inverse/40 font-semibold hover:bg-ink-inverse/10" data-testid="home-build-quote">Build a Quote</Link>
              </div>
            </div>
          </div>
        </Container>
      </section>
      <Band testid="home-close">
        <div className="grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 min-w-0">
            <H2>{HOME.closeTitle}</H2>
            <p className="mt-4 text-[17px] leading-[27px] text-ink-secondary">{HOME.close}</p>
            <div className="mt-8"><PrimaryCta to="/register" testid="close-start-trial">Start 14 Day Free Trial</PrimaryCta></div>
            <p className="mt-4 text-[13.5px] text-ink-muted">{HOME.closeNote}</p>
          </div>
          <div className="lg:col-span-6 rounded-[20px] overflow-hidden aspect-[4/3]"><img src={PHOTOS.transport.src} alt={PHOTOS.transport.alt} loading="lazy" className="w-full h-full object-cover" /></div>
        </div>
      </Band>
    </MarketingLayout>
  );
}
