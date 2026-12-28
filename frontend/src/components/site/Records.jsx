import { CheckCircle, WarningCircle, XCircle, Clock } from "@phosphor-icons/react";
import { siteCase } from "@/lib/titleCase";

const PILL = {
  ok: ["bg-success-tint text-success", CheckCircle],
  warn: ["bg-warning-tint text-warning", WarningCircle],
  bad: ["bg-danger-tint text-danger", XCircle],
  info: ["bg-info-tint text-info", Clock],
};

export function StatusPill({ tone = "ok", children }) {
  const [cls, Icon] = PILL[tone];
  return (
    <span className={`inline-flex items-center gap-1 h-6 px-2 rounded-sm text-[12px] font-medium whitespace-nowrap ${cls}`}>
      <Icon size={12} weight="bold" aria-hidden="true" />{children}
    </span>
  );
}

function Frame({ title, meta, children, caption }) {
  return (
    <figure className="m-0">
      <div className="bg-surface border border-border-subtle rounded-pricing shadow-md overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-5 h-12 border-b border-border-subtle">
          <span className="font-semibold text-[14px]">{siteCase(title)}</span>
        </div>
        {meta && <div className="px-5 py-2 text-[12px] text-ink-muted bg-surface-sunken border-b border-border-subtle">{meta}</div>}
        <div>{children}</div>
      </div>
      {caption && <figcaption className="mt-3 text-[13px] text-ink-muted">{caption}</figcaption>}
    </figure>
  );
}

function Rows({ rows }) {
  return (
    <table className="w-full text-[13px]">
      <tbody>
        {rows.map((r) => (
          <tr key={r[0]} className="border-b border-border-subtle last:border-0">
            <td className="px-3 sm:px-5 py-2.5 font-medium">{r[0]}</td>
            <td className="px-2 py-2.5 text-ink-secondary">{r[1]}</td>
            <td className="px-3 sm:px-5 py-2.5 text-right">{r[2]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const RECORDS = {
  clearance: () => (
    <Frame title="Tomorrow on site" meta="Fri 28/11/2026 · Marrickville fit out · 6 due">
      <Rows rows={[
        ["Dale Mwangi", "Carpenter · white card, EWP", <StatusPill key="a">Cleared</StatusPill>],
        ["Priya Nair", "Electrician · licence EC 214775", <StatusPill key="b">Cleared</StatusPill>],
        ["Josh Taylor", "Apprentice · white card expired 21/11", <StatusPill key="c" tone="bad">Not cleared</StatusPill>],
        ["Bayside Plumbing", "Subcontractor · public liability lapsed", <StatusPill key="d" tone="warn">Insurance due</StatusPill>],
      ]} />
    </Frame>
  ),
  temperature: () => (
    <Frame title="Cool room 1 · overnight" meta="Mon 24/11/2026 · Surry Hills kitchen">
      <Rows rows={[
        ["06:02", "Reading 8.1°C · limit 5°C", <StatusPill key="a" tone="bad">Out of range</StatusPill>],
        ["06:10", "Discarded 4 kg cooked chicken", <StatusPill key="b" tone="info">Discard logged</StatusPill>],
        ["06:25", "Door seal replaced · re-read 3.4°C", <StatusPill key="c">Corrected</StatusPill>],
        ["06:40", "Signed off by M. Rossi, FSS", <StatusPill key="d">Closed</StatusPill>],
      ]} />
    </Frame>
  ),
  clock: () => (
    <Frame title="Reportable incident · SIRS priority 1" meta="Aware 23:04 Tue · occurred 22:50 · due 23:04 Wed">
      <div className="px-5 py-4">
        <div className="flex items-baseline justify-between">
          <span className="text-[13px] text-ink-secondary">Time remaining</span>
          <span className="font-mono text-[28px] leading-none">14:51:08</span>
        </div>
        <div className="mt-3 h-2 rounded-sm bg-data-track overflow-hidden"><div className="h-full w-[38%] bg-warning" /></div>
      </div>
      <Rows rows={[
        ["Investigator", "A. Okafor, quality manager", <StatusPill key="a" tone="info">Assigned</StatusPill>],
        ["Draft", "Started 23:19 by team leader", <StatusPill key="b" tone="warn">In review</StatusPill>],
      ]} />
    </Frame>
  ),
  document: () => (
    <Frame title="SWMS-2026-0142 · Working at heights" meta="NSW · Revision 3 · generated 27/11/2026">
      <Rows rows={[
        ["Fall from scaffold edge", "Edge protection, harness on EWP", <StatusPill key="a">Controlled</StatusPill>],
        ["Falling objects", "Exclusion zone below, toe boards", <StatusPill key="b">Controlled</StatusPill>],
        ["Signatures", "5 of 6 workers signed on phone", <StatusPill key="c" tone="warn">1 to sign</StatusPill>],
      ]} />
    </Frame>
  ),
  expiry: () => (
    <Frame title="Credentials due" meta="Alerts at 180, 90, 30, 14 and 3 days">
      <Rows rows={[
        ["White card · J. Taylor", "Expired 21/11/2026", <StatusPill key="a" tone="bad">Expired</StatusPill>],
        ["HRW licence LF · S. Chen", "Expires 03/12/2026", <StatusPill key="b" tone="warn">7 days</StatusPill>],
        ["First aid · D. Mwangi", "Expires 26/12/2026", <StatusPill key="c" tone="warn">30 days</StatusPill>],
        ["Electrical licence · P. Nair", "Expires 14/03/2027", <StatusPill key="d">Current</StatusPill>],
      ]} />
    </Frame>
  ),
  block: () => (
    <Frame title="Assignment stopped" meta="Roster · Fri 28/11/2026 · Marrickville fit out">
      <div className="px-5 py-4 text-[13.5px]">
        <p><span className="font-medium">Josh Taylor</span> cannot be assigned to this site.</p>
        <p className="text-ink-secondary mt-1">White card expired 21/11/2026. Upload a current card or choose another worker.</p>
        <div className="mt-3"><StatusPill tone="bad">Blocked at assignment</StatusPill></div>
      </div>
    </Frame>
  ),
  dispatch: () => (
    <Frame title="Dispatch board · today" meta="Wetherill Park depot · basic fatigue management">
      <Rows rows={[
        ["K. Brennan · XQG 41R", "6.5 h left · fit for duty signed", <StatusPill key="a">Dispatch</StatusPill>],
        ["L. Haddad · XV 22 HT", "4 h left · run needs 14 h", <StatusPill key="b" tone="bad">Do not dispatch</StatusPill>],
        ["M. Seru · XQG 88P", "Pre start failed: brakes", <StatusPill key="c" tone="bad">Out of service</StatusPill>],
      ]} />
    </Frame>
  ),
  checkin: () => (
    <Frame title="Lone worker check ins" meta="Closing shift · Penrith store">
      <Rows rows={[
        ["T. Ward", "Check in due 21:00 · 15 min overdue", <StatusPill key="a" tone="bad">Escalating</StatusPill>],
        ["Escalation", "Push 21:05 · duty manager call 21:10", <StatusPill key="b" tone="info">Step 2 of 3</StatusPill>],
        ["R. Lim", "Next check in 21:30", <StatusPill key="c">On time</StatusPill>],
      ]} />
    </Frame>
  ),
};

export function RecordCard({ type, caption }) {
  const R = RECORDS[type] || RECORDS.document;
  return <div data-testid={`record-${type}`}>{R()}{caption && <p className="mt-3 text-[13px] text-ink-muted">{caption}</p>}</div>;
}
