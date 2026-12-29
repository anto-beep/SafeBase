import { Link } from "react-router-dom";
import ContentPage from "@/components/site/ContentPage";
import { fillPrices } from "@/lib/pricing";
import MarketingLayout from "@/components/marketing/Layout";
import ProductScreen from "@/components/site/ProductScreens";
import { CtaRow, PageHero, Paras, Section, Table, usePageMeta } from "@/components/site/Blocks";
import { WORKERS_V2 as W } from "@/data/website.v2";

const Aside = ({ to = "/register", label = "Start 14 Day Free Trial" }) => (
  <div className="rounded-lg border border-border-strong bg-surface p-5 sticky top-24"><p className="font-semibold">See it on your own crew.</p>
    <Link to={to} className="mt-3 flex items-center justify-center h-11 rounded-md bg-brand-800 text-ink-inverse font-semibold" data-testid="content-aside-cta">{label}</Link></div>
);

export function WorkerAppPage() {
  usePageMeta("/platform/workers");
  return (
    <MarketingLayout>
      <PageHero testid="worker-app-page" eyebrow="For workers" h1={W.h1} lede={W.lede} aside={<ProductScreen name="today" caption="Example · Today and My Work" testid="worker-today-screen" />} />
      <Section id="tabs" title="What each tab does" testid="worker-tabs"><Table head={["Tab", "What you can do"]} rows={W.tabs} /></Section>
      {W.sections.map(([t, paras], i) => (
        <Section key={t} id={`worker-${i}`} title={t} eyebrow={`0${i + 1}`} wash={i % 2 === 0} testid={`worker-section-${i}`}>
          {i === 2 ? <div className="grid lg:grid-cols-12 gap-8"><div className="lg:col-span-7"><Paras paras={paras} /></div><div className="lg:col-span-5"><ProductScreen name="outbox" caption="Example · Offline outbox with a pending entry" /></div></div> : <Paras paras={paras} />}
        </Section>
      ))}
      <Section id="supervisor" testid="worker-next"><CtaRow ctas={[["Explore the supervisor’s view", "/platform#site-operations"], ["Start a 14-day free trial", "/register"]]} testid="worker-next-cta" /></Section>
    </MarketingLayout>
  );
}

export function NdisPage() {
  return (
    <ContentPage testid="ndis-page" eyebrow="Industries · NDIS and Home Care" title="NDIS and home care is its own regulator, its own screening and its own workforce." aside={<Aside to="/pricing?industry=ndis" label="See NDIS Pricing" />}
      lede={fillPrices("Priced separately from residential aged care: from {ndis.e.base} a month including {ndis.e.incl} active participants, then {ndis.e.rate} a participant.")}
      blocks={[
        { title: "Worker screening is the gate", text: ["The NDIS Practice Standards (Worker Screening) Rules allow a worker into a risk assessed role only with a clearance. SafeBase stores the outcome only: status, expiry, date checked and who checked. No clearance, no start.", "There is no screening API, so when the portal emails you a status change, SafeBase raises a re-check task for the person who manages screening."] },
        { title: "Need-to-know before the visit", text: ["A participant's risk note must be acknowledged before the visit can start, and only the assigned worker sees it, for the visit. When the visit ends it is cleared from the phone, because a support worker's phone should not carry a list of vulnerable people's addresses."] },
        { title: "Reportable incidents and the clock", text: ["Reportable incidents to the NDIS Commission run against the 24 hour and 5 business day deadlines from when a worker became aware, with the draft started and a different person submitting."] },
        { title: "Lone visits", text: ["A worker turns on a lone visit check-in for the visit. A missed check-in escalates through your responder chain until someone claims it. SafeBase is not a monitored service; you choose who responds."] },
        { title: "Transporting a participant", text: ["A worker who drives a participant somewhere can end the visit at a different place, without being stuck signed in at the home."] },
        { title: "Occupational violence", text: ["Reporting aligned to the regulator guidance for disability and youth care, with a support task for the worker afterwards."] },
      ]} />
  );
}
