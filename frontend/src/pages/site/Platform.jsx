import { Link } from "react-router-dom";
import { FileText, IdentificationBadge, Warning, ShieldWarning, ClipboardText, ChartLineUp, Timer, PlugsConnected, CheckCircle } from "@phosphor-icons/react";
import MarketingLayout from "@/components/marketing/Layout";
import { Container, PrimaryCta, SecondaryCta } from "@/components/site/Primitives";
import { RecordCard } from "@/components/site/Records";
import { siteCase } from "@/lib/titleCase";

const CAPS = [
  { id: "clearance", icon: CheckCircle, name: "Assignment and Clearance Blocking", line: "The mechanic the product is organised around: is this person cleared for this place, today.",
    points: ["Clearance is computed from requirement profiles, never set by hand", "Professional refuses a non-compliant assignment with the reason and the fix; Essential warns", "Overrides need a typed reason, end with the shift and notify the WHS officer"], record: "block" },
  { id: "contractors", icon: IdentificationBadge, name: "Contractor and Subcontractor Management", line: "The subcontractor business maintains its own workers and insurances, and every head contractor reads what it needs.",
    points: ["Prequalify once, invite your own crew", "Bulk assignment shows how many will be refused, and why, before anything is written", "Auditor, regulator and contractor admin roles are free"], record: "clearance" },
  { id: "attendance", icon: ClipboardText, name: "Site Attendance and Sign-In", line: "Presence and authorisation are two different facts, recorded separately.",
    points: ["QR at the gate, a site device with a per-person PIN, or a typed reason", "A blocked worker is still on the evacuation register", "No sign-out time is ever invented; unresolved presence raises a welfare task"], record: "checkin" },
  { id: "worker-app", icon: CheckCircle, name: "Worker Mobile App", line: "Where am I working, and am I cleared to start. One screen, one action.", points: ["Works with no signal and syncs later", "A portable passport with a QR identity code", "Workers without email sign in on a site device with their own PIN"], record: "checkin", link: "/platform/workers" },
  { id: "plant", icon: ClipboardText, name: "Plant, Equipment and Pre-Starts", line: "Every asset with its inspection schedule, pre-start and Do Not Operate tag.", points: ["A failed pre-start tags the asset out of service", "Service reminders before they are due", "Verifications of competency attached to the operator"], record: "temperature" },
  { id: "chemicals", icon: Warning, name: "Chemicals and Safety Data Sheets", line: "A hazardous chemicals register with the safety data sheet attached to each product.", points: ["Hospitality venues start with cleaning chemicals and beer line glycol", "Review dates tracked", "Linked to the risk register"], record: "document" },
  { id: "training", icon: IdentificationBadge, name: "Training, Competency and the Academy", line: "A training matrix showing who is competent for what, and the gaps.", points: ["Academy modules labelled accurately: not nationally recognised units", "Inductions completed on a phone", "Gaps feed straight into clearance"], record: "expiry" },
  { id: "emergency", icon: Timer, name: "Emergency, Evacuation and Roll-Call", line: "Because SafeBase knows who is on site, it can tell the wardens who is missing.", points: ["One tap starts the evacuation alert to everyone signed in", "Wardens mark people accounted for", "Drill reports with times, kept as evidence"], record: "clock" },
  { id: "consultation", icon: FileText, name: "Consultation and HSR", line: "Work groups, HSR elections, consultation records and issue resolution.", points: ["Meeting records with attendance", "Issues tracked to an outcome", "Evidence the officer can point to"], record: "document" },
  { id: "injury", icon: ShieldWarning, name: "Injury Management and Return to Work", line: "The handoff from incident to claim and return to work, with injury detail restricted.", points: ["Only injury management roles see the detail", "Suitable duties recorded in work terms", "Never a diagnosis on a site screen"], record: "document" },
  { id: "psychosocial", icon: ChartLineUp, name: "Psychosocial Risk", line: "Survey instruments, consultation records and control evidence, not another empty register.", points: ["Anonymous surveys with reminders and closing dates", "Results compared across rounds", "Controls tracked to a corrective action with an owner"], record: "dispatch" },
  { id: "notifications", icon: Timer, name: "Notifications and Escalation", line: "An exception engine, not an attendance feed. Routine sign-ins never page anyone.", points: ["Five tiers; life safety can never be muted", "Claim or escalate: an alert escalates only if nobody acted", "A monthly noise budget shows which alerts were worth sending"], record: "clock" },
  { id: "officers", icon: ChartLineUp, name: "Officer Due Diligence", line: "An officer pack mapped to section 27(5)(a) to (f) of the WHS Act, with monthly verification sampling.", points: ["Exception trends, override counts, overdue actions and notifiable events", "A random SWMS, closed action and induction each month for the officer to review and sign", "Lead indicators from data you already hold"], record: "dispatch" },
  { id: "documents", icon: FileText, name: "Documents and SWMS", line: "Written for your business, your state and your site, then yours to amend and sign.",
    points: ["A template, a draft, an issued record and an evidence pack are four different things", "Issued records cannot be edited after the fact", "A correction creates an amendment with a reason and a reviewer"], record: "document" },
  { id: "credentials", icon: IdentificationBadge, name: "Credentials and Expiry", line: "Every licence, ticket, registration and certificate, with the validity period that type actually carries.",
    points: ["Verified by a named person, with the verification recorded", "Alerts at 180, 90, 30, 14 and 3 days", "Escalates from the worker to the supervisor to the manager"], record: "expiry" },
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
                {c.link && <Link to={c.link} className="mt-4 inline-flex font-semibold text-brand-700 underline" data-testid={`platform-link-${c.id}`}>See The Worker App</Link>}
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
