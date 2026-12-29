import { useState } from "react";
// Illustrated product screens filled with fictional sample records. Not clickable app controls.
const Pill = ({ tone = "ok", children }) => {
  const t = { ok: "bg-[#dcfce7] text-[#14532d]", warn: "bg-highlight-tint text-warning", bad: "bg-[#fee2e2] text-[#7f1d1d]", info: "bg-brand-100 text-brand-800", muted: "bg-surface-sunken text-ink-secondary" }[tone];
  return <span className={`inline-flex items-center h-7 px-2.5 rounded-full text-[12.5px] font-semibold whitespace-nowrap ${t}`}>{children}</span>;
};
let rowIdx = 0;
const Row = ({ a, b, pill, tone }) => (
  <li className="sbx-row flex items-center justify-between gap-3 py-2.5 border-t border-border-subtle first:border-t-0" style={{ animationDelay: `${(rowIdx++ % 6) * 110 + 200}ms` }}>
    <span className="min-w-0"><span className="block text-[14.5px] font-semibold truncate">{a}</span>{b && <span className="block text-[13px] text-ink-secondary truncate">{b}</span>}</span>
    {pill && <Pill tone={tone}>{pill}</Pill>}
  </li>
);
const Frame = ({ title, sub, children }) => (
  <div className="rounded-2xl bg-surface border border-brand-100 shadow-[0_30px_60px_-25px_rgba(49,46,129,0.45)] overflow-hidden text-ink ring-1 ring-black/5">
    <div className="flex items-center gap-2 px-4 h-9 bg-gradient-to-r from-brand-900 to-brand-700" aria-hidden="true">
      <span className="w-2.5 h-2.5 rounded-full bg-[#f87171]" /><span className="w-2.5 h-2.5 rounded-full bg-[#fbbf24]" /><span className="w-2.5 h-2.5 rounded-full bg-[#34d399]" />
      <span className="ml-3 h-5 flex-1 max-w-[220px] rounded bg-white/15 text-[10.5px] text-white/80 px-2 leading-5 truncate">app.safebase · {title}</span>
    </div>
    <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-border-subtle bg-surface-sunken">
      <span className="min-w-0"><span className="block font-semibold text-[15px] truncate">{title}</span>{sub && <span className="block text-[12.5px] text-ink-secondary truncate">{sub}</span>}</span>
      <span className="text-[11px] font-bold uppercase tracking-wide text-brand-800 bg-brand-100 rounded px-2 py-1 shrink-0">Example</span>
    </div>
    <div className="p-4">{children}</div>
  </div>
);
const Bar = ({ pct, label }) => (
  <div><div className="flex justify-between text-[13px] mb-1"><span>{label}</span><span className="font-mono">{pct}%</span></div><div className="h-2 rounded-full bg-surface-sunken"><div className="sbx-grow h-2 rounded-full bg-gradient-to-r from-brand to-[#0284c7]" style={{ width: `${pct}%` }} /></div></div>
);

const SCREENS = {
  supervisor: () => (
    <Frame title="Today at the Marrickville fit-out" sub="Supervisor overview · sample crew">
      <div className="grid grid-cols-3 gap-2 text-center mb-3">
        {[["10", "Expected"], ["8", "Cleared"], ["2", "Need attention"]].map(([n, l]) => <div key={l} className="rounded-lg bg-surface-sunken p-2"><p className="font-mono text-[24px] leading-none">{n}</p><p className="text-[12px] text-ink-secondary mt-1">{l}</p></div>)}
      </div>
      <ul><Row a="Dale Mwangi" b="Carpenter" pill="Cleared" /><Row a="Josh Taylor" b="Forklift operator · licence expired" pill="Not cleared" tone="bad" /><Row a="Priya Nair" b="Electrician · revised SWMS unsigned" pill="Sign needed" tone="warn" /></ul>
    </Frame>
  ),
  projects: () => (
    <Frame title="Projects and Packs" sub="Marrickville fit-out · active">
      <ul><Row a="Site-specific safety plan" b="Approved · in next pack" pill="Approved" /><Row a="Lifting SWMS rev 3" b="6 signatures required" pill="5 of 6 signed" tone="warn" /><Row a="Pack for Monday 7 am" b="Scheduled · reminders on" pill="Scheduled" tone="info" /></ul>
      <p className="mt-3 text-[13px] text-ink-secondary">Download project PDF · Close project (authorised managers)</p>
    </Frame>
  ),
  readtrack: () => (
    <Frame title="Updated traffic plan" sub="Read tracking · separate from signatures">
      <div className="space-y-3"><Bar pct={80} label="Opened · 8 of 10 recipients" /><Bar pct={83} label="SWMS signed · 5 of 6 required" /></div>
      <ul className="mt-3"><Row a="Sam Lee" b="Not opened" pill="Remind" tone="warn" /><Row a="Ana Costa" b="Not opened" pill="Remind" tone="warn" /></ul>
    </Frame>
  ),
  coolroom: () => (
    <Frame title="Cool room 1 · 6.02 am" sub="Temperature log · limit 5 °C">
      <ul><Row a="Reading 7.4 °C" b="Opening team" pill="Above limit" tone="bad" /><Row a="Critical control point: cold storage" b="Corrective action: stock moved, door seal checked" pill="Recorded" /><Row a="Next measurement 6.32 am" b="Kitchen lead" pill="Due" tone="info" /></ul>
    </Frame>
  ),
  venuereg: () => (
    <Frame title="IR-00042 · Front bar" sub="NSW and Queensland venue register">
      <ul><Row a="Location: Front bar" b="Witnesses: 2 recorded" pill="Complete" /><Row a="Edit history" b="Witness details added by duty manager, 11.40 pm" pill="2 edits" tone="info" /><Row a="Sign-off" b="Venue manager" pill="Signed off" /></ul>
    </Frame>
  ),
  defect: () => (
    <Frame title="Prime mover XQ-41-TR" sub="Fleet register · pre-trip 5.40 am">
      <ul><Row a="Lights" b="Damaged rear marker light" pill="Fail" tone="bad" /><Row a="Vehicle status" b="Marked by supervisor 5.55 am" pill="Do Not Operate" tone="bad" /><Row a="Repair" b="Workshop · due today 2 pm" pill="Assigned" tone="info" /></ul>
    </Frame>
  ),
  fatigue: () => (
    <Frame title="Fatigue log review" sub="Basic Fatigue Management · sample driver">
      <ul><Row a="Work time Tuesday" b="Entry flagged for a potential breach" pill="Review" tone="warn" /></ul>
      <p className="mt-3 text-[13px] font-semibold">HVA evidence map</p>
      <div className="mt-2 grid grid-cols-4 gap-1.5 text-center text-[11.5px]">{[["Present", "ok"], ["Suitable", "ok"], ["Operating", "warn"], ["Effective", "muted"]].map(([l, t]) => <Pill key={l} tone={t}>{l}</Pill>)}</div>
    </Frame>
  ),
  schemes: () => (
    <Frame title="Reporting Schemes" sub="Incident 11.04 pm · awareness time recorded">
      <ul><Row a="Workplace safety" b="Notification check complete" pill="Investigation assigned" tone="info" /><Row a="SIRS" b="Priority selected · countdown visible" pill="Draft to review" tone="warn" /><Row a="Occupational violence" b="Not applied to this event" pill="Not applied" tone="muted" /></ul>
      <p className="mt-3 text-[12.5px] text-ink-secondary">A countdown tracks your team’s work. It does not confirm regulator receipt.</p>
    </Frame>
  ),
  amendment: () => (
    <Frame title="SIRS report · submitted" sub="Original locked">
      <ul><Row a="Original report" b="Marked submitted 9.10 am" pill="Locked" tone="muted" /><Row a="Amendment 1" b="Added by care manager · 2.15 pm" pill="Dated" tone="info" /></ul>
    </Frame>
  ),
  quickinduct: () => (
    <Frame title="Quick Induct · Penrith" sub="Group QR induction · 3.30 pm">
      <ul><Row a="Mia" b="Casual" pill="Ready" /><Row a="Leo" b="Casual" pill="Ready" /><Row a="Ava" b="Casual · 2 sections left" pill="In progress" tone="warn" /><Row a="Noah" b="Casual" pill="Ready" /></ul>
      <p className="mt-3 text-[13px] font-semibold">Closing session · check-in due 9 pm</p>
    </Frame>
  ),
  customer: () => (
    <Frame title="Customer incident · 7.40 pm" sub="Penrith · service desk">
      <ul><Row a="Type: Threat to staff" b="Severity: moderate · staff involved: 1" pill="Recorded" /><Row a="Emergency services" b="Police not attended" pill="No" tone="muted" /><Row a="Review service-desk cover" b="Owner: store manager · due Monday" pill="Action open" tone="warn" /></ul>
    </Frame>
  ),
  stages: () => (
    <Frame title="Incident stages" sub="Delivery trolley near miss">
      <ul><Row a="Report" b="Worker, from phone" pill="Done" /><Row a="Triage and notification check" b="Not notifiable" pill="Done" /><Row a="Failed controls and investigation" b="Worn brake identified" pill="Done" /><Row a="Corrective actions" b="2 actions with owners" pill="Open" tone="warn" /><Row a="Sign-off" b="Separate reviewer" pill="Waiting" tone="muted" /></ul>
    </Frame>
  ),
  analytics: () => (
    <Frame title="Overdue actions by location" sub="Last 12 weeks · sample business">
      <div className="space-y-3"><Bar pct={62} label="Penrith" /><Bar pct={35} label="Parramatta" /><Bar pct={18} label="Blacktown" /></div>
    </Frame>
  ),
  trend: () => (
    <Frame title="Incidents and near misses" sub="Last 6 months · sample business">
      <div className="flex items-end gap-2 h-32 px-1" aria-hidden="true">
        {[[22, 30], [26, 36], [18, 42], [24, 48], [14, 56], [10, 62]].map(([inc, nm], i) => (
          <div key={i} className="flex-1 h-full flex flex-col justify-end gap-1"><div className="sbx-bar rounded-t bg-[#0284c7]/70" style={{ height: `${nm}%` }} /><div className="sbx-bar rounded-t bg-brand" style={{ height: `${inc}%` }} /></div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[11.5px] font-mono text-ink-secondary">{["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].map((m) => <span key={m}>{m}</span>)}</div>
      <ul className="mt-2"><Row a="Near misses reported" b="Up 3 on last month" pill="Trending up" tone="info" /><Row a="Lost-time injuries" b="Down from 2 to 0" pill="Improving" /></ul>
    </Frame>
  ),
  ask: () => (
    <Frame title="Ask SafeBase" sub="Supported record question">
      <p className="rounded-lg bg-surface-sunken px-3 py-2 text-[14px] font-medium">Which credentials expire in the next 30 days?</p>
      <ul className="mt-2"><Row a="4 credentials across 2 sites" b="Each figure opens the records behind it" pill="4 records" tone="info" /><Row a="White Card · Josh Taylor" b="Expires 14 January" pill="14 days" tone="warn" /><Row a="Forklift licence · Sam Lee" b="Expires 22 January" pill="22 days" tone="warn" /></ul>
    </Frame>
  ),
  pack: () => (
    <Frame title="Evidence pack" sub="Prepared for the builder · dated and sealed">
      <ul><Row a="Inductions and credentials" b="12 workers" pill="Included" /><Row a="SWMS and signatures" b="6 documents" pill="Included" /><Row a="Incidents and actions" b="Last 90 days" pill="Included" /><Row a="Download" b="PDF and ZIP · email link" pill="Ready" tone="info" /></ul>
    </Frame>
  ),
  outbox: () => (
    <Frame title="Outbox" sub="No reception · saved on this phone">
      <ul><Row a="Incident report" b="Loading dock · 5.42 am" pill="Waiting to send" tone="warn" /><Row a="SWMS signature" b="Lifting SWMS rev 3" pill="Sent" /></ul>
      <p className="mt-3 text-[12.5px] text-ink-secondary">A queued entry has not reached your team yet.</p>
    </Frame>
  ),
  today: () => (
    <Frame title="Today · Marrickville fit-out" sub="Worker app">
      <ul><Row a="Signed in 6.48 am" b="Attendance recorded" pill="On site" tone="info" /><Row a="Clearance for the task" b="Revised SWMS to read and sign" pill="Action needed" tone="warn" /></ul>
    </Frame>
  ),
};

const SERIES = {
  incidents: { label: "Incidents", title: "Incidents and near misses", unit: "reported", data: [9, 11, 8, 12, 7, 6], a: ["Near misses reported", "Up 3 on last month", "Trending up", "info"], b: ["Lost-time injuries", "Down from 2 to 0", "Improving", "ok"] },
  actions: { label: "Overdue Actions", title: "Overdue corrective actions", unit: "overdue", data: [14, 12, 15, 10, 8, 5], a: ["Penrith", "3 overdue · oldest 9 days", "Focus here", "warn"], b: ["Parramatta", "1 overdue", "On track", "ok"] },
  credentials: { label: "Expiring Credentials", title: "Credentials expiring within 30 days", unit: "expiring", data: [3, 5, 4, 7, 6, 4], a: ["White Card · Josh Taylor", "Expires 14 January", "14 days", "warn"], b: ["Forklift licence · Sam Lee", "Expires 22 January", "22 days", "warn"] },
};
const MONTHS = ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Interactive example chart: visitors switch the measure shown.
export function TrendSwitcher({ testid = "trend-switcher" }) {
  const [k, setK] = useState("incidents");
  const s = SERIES[k];
  const max = Math.max(...s.data);
  return (
    <figure className="relative" data-testid={testid}>
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Choose a measure for the example chart">
        {Object.entries(SERIES).map(([key, v]) => (
          <button key={key} type="button" onClick={() => setK(key)} aria-pressed={k === key} data-testid={`${testid}-${key}`}
            className={`h-10 px-4 rounded-full text-[14px] font-semibold border transition-colors ${k === key ? "bg-brand text-white border-brand shadow-[0_8px_20px_-10px_rgba(67,56,202,0.9)]" : "bg-surface text-brand-800 border-brand-200 hover:bg-brand-50"}`}>{v.label}</button>
        ))}
      </div>
      <div aria-live="polite">
        <Frame title={s.title} sub="Last 6 months · sample business">
          <div key={k} className="flex items-end gap-3 h-36 px-1" aria-hidden="true">
            {s.data.map((n, i) => (
              <div key={i} className="flex-1 h-full flex flex-col justify-end items-center gap-1">
                <span className="text-[11.5px] font-mono text-ink-secondary">{n}</span>
                <div className="sbx-bar w-full rounded-t bg-gradient-to-t from-brand to-[#38bdf8]" style={{ height: `${(n / max) * 80}%`, animationDelay: `${i * 60}ms` }} />
              </div>
            ))}
          </div>
          <div className="mt-2 flex justify-between text-[11.5px] font-mono text-ink-secondary" aria-hidden="true">{MONTHS.map((m) => <span key={m} className="flex-1 text-center">{m}</span>)}</div>
          <p className="sr-only">{`${s.title}: ${s.data.map((n, i) => `${MONTHS[i]} ${n}`).join(", ")}.`}</p>
          <ul className="mt-2"><Row a={s.a[0]} b={s.a[1]} pill={s.a[2]} tone={s.a[3]} /><Row a={s.b[0]} b={s.b[1]} pill={s.b[2]} tone={s.b[3]} /></ul>
        </Frame>
      </div>
      <figcaption className="mt-4 text-[14px] text-ink-secondary">Example · Switch the measure to see how trends are shown</figcaption>
    </figure>
  );
}

export const SCREEN_ALT = {
  supervisor: "Example supervisor overview: 10 expected, 8 cleared, 2 need attention",
  projects: "Example Projects and Packs screen for the Marrickville fit-out",
  readtrack: "Example read tracking: 8 of 10 opened, 5 of 6 SWMS signatures received",
  coolroom: "Example cool room temperature reading above limit with a corrective action",
  venuereg: "Example venue register entry IR-00042 with edit history and sign-off",
  defect: "Example pre-trip defect with the vehicle marked Do Not Operate",
  fatigue: "Example fatigue log flag and HVA evidence map statuses",
  schemes: "Example Reporting Schemes panel with separate review states",
  amendment: "Example submitted SIRS report with a dated amendment",
  quickinduct: "Example Quick Induct progress for four casuals",
  customer: "Example customer incident with follow-up action",
  stages: "Example incident stages from report to sign-off",
  analytics: "Example chart of overdue actions by location",
  trend: "Example six-month chart of incidents and near misses",
  ask: "Example Ask SafeBase answer listing credentials that expire in the next 30 days",
  pack: "Example dated evidence pack prepared for a builder",
  outbox: "Example offline outbox with one entry waiting to send",
  today: "Example worker Today screen with clearance status",
};

export default function ProductScreen({ name, caption, testid, float = false, tilt = 0 }) {
  const S = SCREENS[name];
  return (
    <figure role="img" aria-label={SCREEN_ALT[name]} className="relative" data-testid={testid || `screen-${name}`}>
      <div className="absolute -inset-6 rounded-[32px] bg-gradient-to-br from-brand-300/40 via-[#7dd3fc]/30 to-transparent blur-2xl pointer-events-none" aria-hidden="true" />
      <div className={`relative ${float ? "sbx-float" : ""}`} style={{ "--sbx-tilt": `${tilt}deg` }}>
        <div aria-hidden="true"><S /></div>
      </div>
      <figcaption className="relative mt-4 text-[14px] text-ink-secondary">{caption || SCREEN_ALT[name]}</figcaption>
    </figure>
  );
}
