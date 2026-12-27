import { Link } from "react-router-dom";
import { FileText, IdentificationBadge, Warning, ShieldWarning, ClipboardText, ChartLineUp, Timer, PlugsConnected, CheckCircle } from "@phosphor-icons/react";
import MarketingLayout from "@/components/marketing/Layout";
import { Container, PrimaryCta, SecondaryCta } from "@/components/site/Primitives";
import { RecordCard } from "@/components/site/Records";
import { siteCase } from "@/lib/titleCase";

const CAPS = [
  { id: "documents", icon: FileText, name: "Documents and SWMS", line: "Written for your business, your state and your site, then yours to amend and sign.",
    points: ["A template, a draft, an issued record and an evidence pack are four different things", "Issued records cannot be edited after the fact", "A correction creates an amendment with a reason and a reviewer"], record: "document" },
  { id: "credentials", icon: IdentificationBadge, name: "Credentials and Expiry", line: "Every licence, ticket, registration and certificate, with the validity period that type actually carries.",
    points: ["Verified by a named person, with the verification recorded", "Alerts at 90, 30 and 7 days", "Escalates from the worker to the supervisor to the manager"], record: "expiry" },
  { id: "incidents", icon: Warning, name: "Incidents and Regulators", line: "Reported by anyone, including anonymously, which matters for bullying and psychosocial reports.",
    points: ["Classified at intake and routed to the right regulator pathway", "Investigated by one person and closed by another", "Statutory clocks start from first awareness"], record: "clock" },
  { id: "risk", icon: ShieldWarning, name: "Risk Register", line: "Arrives populated for your industry with real processes, activities and controls, then you adjust it.",
    points: ["You are not handed an empty grid", "Controls ranked by the hierarchy of control", "Reviews scheduled and assigned to a person"], record: "document" },
  { id: "inspections", icon: ClipboardText, name: "Inspections and Checks", line: "Pre starts, open and close checks, store walks and site inspections on the phone in your pocket.",
    points: ["A failed check creates a corrective action, not a red number", "Photos and signatures attached to the record", "Out of service plant or vehicles flagged automatically"], record: "temperature" },
  { id: "analytics", icon: ChartLineUp, name: "Analytics", line: "Build a view by role, metric, site group and period, save it and it becomes a dashboard widget.",
    points: ["Every number shows its denominator", "Every number shows the date it was computed", "Drill from any chart to the records behind it"], record: "dispatch" },
  { id: "regulators", icon: Timer, name: "Regulator Pipelines", line: "A reportable incident starts a countdown against the real statutory deadline, with the draft started.",
    points: ["SIRS, NDIS, NHVR and state notifiable incident pathways", "One person drafts and a different person submits", "Every step timestamped for the regulator"], record: "clock" },
  { id: "api", icon: PlugsConnected, name: "API and Webhooks", line: "On every plan, including the cheapest. Growing should not cost you your integrations.",
    points: ["Events for credential expiry and incident creation", "Events for regulator deadlines and score changes", "Keys scoped per business, revocable at any time"], record: "checkin" },
];

export default function Platform() {
  return (
    <MarketingLayout>
      <section className="bg-[image:var(--gradient-wash)]" data-testid="platform-hero">
        <Container className="py-16 md:py-24 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 min-w-0">
            <p className="text-[13.5px] font-semibold text-brand-600">The SafeBase Platform</p>
            <h1 className="mt-2 font-display font-semibold text-[34px] md:text-[40px] lg:text-[36px] leading-[1.1] tracking-[-0.03em]">One record, from the moment it happens to the day an auditor asks.</h1>
            <p className="mt-5 text-[17px] text-ink-secondary max-w-[56ch]">Everything is versioned, everything is attributed, and nothing important can be quietly deleted.</p>
            <div className="mt-8 flex flex-wrap gap-3"><PrimaryCta to="/register" testid="platform-trial">Start 14 Day Free Trial</PrimaryCta><SecondaryCta to="/pricing" testid="platform-pricing">See Pricing</SecondaryCta></div>
          </div>
          <div className="lg:col-span-5 rounded-[20px] bg-gradient-to-br from-brand-500 to-brand-900 p-6 shadow-md"><RecordCard type="clock" /></div>
        </Container>
      </section>
      <nav className="sticky top-16 z-30 bg-surface/95 backdrop-blur border-y border-border-subtle" aria-label="Platform sections">
        <Container className="flex gap-1 overflow-x-auto py-2">
          {CAPS.map((c) => <a key={c.id} href={`#${c.id}`} className="shrink-0 h-9 px-3 inline-flex items-center rounded-full text-[13.5px] font-medium text-ink-secondary hover:bg-brand-50 hover:text-brand-800" data-testid={`platform-jump-${c.id}`}>{c.name}</a>)}
        </Container>
      </nav>
      {CAPS.map((c, i) => {
        const Icon = c.icon;
        return (
          <section key={c.id} id={c.id} className={`scroll-mt-32 py-14 md:py-20 ${i % 2 ? "bg-surface-sunken" : "bg-surface"}`} data-testid={`platform-section-${c.id}`}>
            <Container className="grid lg:grid-cols-12 gap-10 items-center">
              <div className={`lg:col-span-5 ${i % 2 ? "lg:order-2" : ""}`}>
                <span className="w-12 h-12 rounded-xl bg-brand-600 text-ink-inverse inline-flex items-center justify-center"><Icon size={24} aria-hidden="true" /></span>
                <h2 className="mt-4 font-display font-semibold text-[28px] md:text-[34px] leading-[1.1] tracking-[-0.02em] [text-wrap:balance]">{c.name}</h2>
                <p className="mt-3 text-[16px] text-ink-secondary">{c.line}</p>
                <ul className="mt-5 space-y-2.5">{c.points.map((p) => <li key={p} className="flex gap-2 text-[15px]"><CheckCircle size={18} weight="fill" className="text-brand-600 shrink-0 mt-0.5" aria-hidden="true" />{p}</li>)}</ul>
              </div>
              <div className={`lg:col-span-7 rounded-[20px] bg-brand-50 border border-brand-100 p-5 sm:p-8 ${i % 2 ? "lg:order-1" : ""}`}><RecordCard type={c.record} /></div>
            </Container>
          </section>
        );
      })}
      <section className="py-16 bg-brand-900 text-ink-inverse" data-testid="platform-close">
        <Container className="flex flex-wrap items-center gap-6 justify-between">
          <h2 className="font-display font-semibold text-[28px] md:text-[36px] leading-[1.15] max-w-[34ch] [text-wrap:balance]">{siteCase("See it against one real job, free for fourteen days")}</h2>
          <Link to="/register" className="inline-flex items-center h-12 px-6 rounded-md bg-surface text-brand-800 font-semibold hover:bg-brand-50">Start 14 Day Free Trial</Link>
        </Container>
      </section>
    </MarketingLayout>
  );
}
