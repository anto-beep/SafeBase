Phase 7 · implementation pack

# SafeBase Missing Modules

Five capabilities a competitor teardown confirmed are absent from SafeBase. Four of them are legally required somewhere in Australia, which is what makes this the most defensible work in the backlog. These are prompts 18 to 22 of the main Emergent pack, pulled out here as a workstream of their own.

1

**They are independent**

Unlike the main pack, these five do not depend on each other and can run in any order, or be split across people.

2

**They do depend on the main pack**

Each one builds on things prompts 01 to 17 put in place: the design tokens, the policy groups, the actions register, the clearance gate and the measure library. Run them after, not instead.

3

**One prompt per message, then check**

Each card carries its own acceptance check. Run it before moving on, and checkpoint between prompts.

4

**Paste the primer first**

Below. Once per session, before the day's prompt, or Emergent invents its own conventions.

Every session

## Context primer

Identical to the primer in the main pack. If you have already pasted it in this session, skip it.

00

Primer

Paste once at the start of every session. Not a build instruction.

```
Context for this session. Do not build anything from this message, just load it.

SafeBase is an Australian WHS and compliance SaaS serving five industries: trades and construction, hospitality, transport and logistics, healthcare and aged care, and retail. Buyers are business owners, safety managers, quality managers and store or venue managers. Records in this product are legal evidence, so accuracy and audit trails matter more than cleverness.

Conventions to follow in all code you write for me:

1. Sentence case for every piece of interface text: nav items, table headers, field labels, buttons, page titles, status pills. Never ALL CAPS, never Title Case. Acronyms keep their capitals: SWMS, HACCP, SIRS, NDIS, CoR, RSA, FSS, AHPRA, NHVR, ABN.
2. Australian English and Australian conventions: DD/MM/YYYY dates, "organisation", "licence" as the noun, A$ currency, GST shown separately.
3. Light theme only for now. Do not add a dark mode toggle unless I ask.
4. Every colour, size and spacing value comes from the design tokens. Never hard-code a hex value in a component.
5. Accessibility is not optional: real semantic HTML, every form control has a label, every icon button has an accessible name, visible focus rings that are never removed, 44px touch targets, and status is always colour plus a word.
6. Never invent data. If a value is unknown, show an em rule or a designed empty state, never a plausible-looking placeholder number.
7. Keep writing plain. Button labels state what happens. Errors say what to do next.

Stack is React with Tailwind on the frontend, FastAPI and MongoDB on the backend. Reply with "Primer loaded" and nothing else.
```

The five

## What these add, and why each one matters

Prompt 18 is the largest and the one I would do first. SafeBase currently stops at the incident report, which leaves out the part every state actually requires. The other four are smaller and each closes a specific hole.

| Prompt | What is missing today | Why it matters |
| --- | --- | --- |
| **18 · Injury and return to work** | Nothing after the incident report | Required in every state and territory. Structured medical restrictions also feed the existing clearance gate, which no competitor does. |
| **19 · Permit to work** | Permits are generated as documents | A PDF proves nothing about whether the work was controlled. A permit needs states, a hard expiry and an enforced closure. |
| **20 · Safety observations** | No record type for them | A leading indicator rather than a lagging one. Recording them as incidents destroys the incident rate as a measure. |
| **21 · Health monitoring** | A healthcare-only field | Most relevant to trades, where silica, asbestos and noise all trigger it. Carries a 30 year retention obligation. |
| **22 · Meetings and drills** | No consultation or preparedness evidence | Consultation is a duty and emergency procedures must be tested. Both are asked for at audit and neither can currently be produced. |

18

Injury management and return to work

The biggest gap. Legally required in every state and currently absent.

```
Build an injury management module. SafeBase currently stops at the incident report, which leaves out the part every state actually requires.

Do not hard-code one state's scheme. Each state and territory runs its own workers compensation and return to work scheme with different insurers, forms, certificate names, notification windows and return to work coordinator thresholds. Store every obligation as configuration with a jurisdiction, an effective date and a source reference, the same way the regulator pipelines already work. The product applies the rules for the worker's state of employment, which is not always the business's primary state.

THE CASE FILE is the container. One per injury, not per incident.
- An injury case may link to a reported incident, but does not require one. Not every injury comes from a reported incident and not every incident produces an injury. Make the link optional and many-to-one.
- Fields: injured worker, date and time of injury, mechanism and body location, whether it is work related, claim status, insurer and claim number, nominated treating doctor, return to work coordinator, case owner, and a state.
- Statuses: open, claim lodged, in treatment, on suitable duties, returned to full duties, closed, disputed.
- Every status change is timestamped with who made it.

MEDICAL CERTIFICATES, and this is the part that matters most.
- A certificate records: issuing practitioner, issue date, period covered from and to, capacity (no capacity, partial capacity, full capacity), and the RESTRICTIONS as structured data rather than free text.
- Structured restrictions must include at minimum: maximum lifting weight, no work at heights, no confined space entry, no driving, no operating powered mobile plant, no exposure to a named substance, maximum hours per day, maximum consecutive days, and a free text field for anything else.
- Certificates supersede each other in sequence. The current certificate is always obvious and the history is kept.
- An expiring certificate raises a reminder to the case owner and the worker at 7, 3 and 1 days, because an expired certificate stops a lawful return to work.

CRITICAL INTEGRATION: structured restrictions feed the existing clearance gate. A worker with a no-work-at-heights restriction must be BLOCKED from assignment to work at heights, at the data layer, exactly as an expired licence blocks them. This is the single most valuable thing in this module and no competitor does it. The block message names the restriction and the certificate it came from, never the diagnosis.

INITIAL NEEDS ASSESSMENT, completed early in the case: likely time off work, whether suitable duties exist at this site, equipment or workplace modifications needed, whether a workplace rehabilitation provider is required, communication plan, and identified barriers to recovery.

RETURN TO WORK PLAN:
- Suitable duties described specifically, matched against the structured restrictions so the plan cannot contain a duty the certificate forbids. Validate this and refuse to save a plan that conflicts.
- Graduated hours by week, with a schedule.
- Review dates with reminders.
- Signed by the worker, the supervisor and the case owner. Three signatures, captured separately, never pre-filled.
- Versioned, because plans change and the earlier version is evidence.

COMPENSATION ESTIMATE:
- An indicative cost estimate only: weekly compensation at the applicable rate and step-down, medical and treatment costs, and days lost.
- Label it plainly on screen and on every export as an internal estimate that does not determine entitlement and does not replace the insurer's determination. Never present it to the worker as what they will receive.
- Show the inputs and the calculation, never just a number.

PRIVACY, and this is not optional. Medical information is sensitive.
- Diagnosis, clinical notes and certificate images are visible only to the case owner and a named injury management group. Not the worker's supervisor, not the site manager, not in any register, export, dashboard or notification.
- A supervisor sees only what they need to roster safely: the structured restrictions and the dates. Never the condition.
- Every access to a case file is logged with who and when, and the log is visible to officers.
- Suppress injury cases from any analytics breakdown that would identify an individual, which in practice means any cohort under five.

RETENTION: claim and return to work records are kept for the period that jurisdiction requires, commonly at least five years, and cannot be deleted by any user while inside it. Follow the existing blocked-deletion pattern.
```

Check before continuing

- Add a certificate with a no-work-at-heights restriction, then try to roster that worker to work at heights. The assignment must be refused by the API, and the message must name the restriction without naming the condition.
- Build a return to work plan containing a duty the certificate forbids and confirm it will not save.
- Open a case file as a site manager and confirm you see restrictions and dates but no diagnosis, and that your access was logged.

19

Permit to work as a live state machine

Currently generated as a document. A permit is not a document.

```
Replace the permit to work document with a live permit object that has states, conditions, a duration and an enforced closure. A PDF of a permit proves nothing about whether the work was actually controlled.

STATES, with an explicit transition for each: draft, requested, approved, issued and active, suspended, closed, expired, cancelled. Every transition records who, when and why. A permit cannot skip a state.

PERMIT TYPES, each with its own pre-conditions: hot work, confined space entry, working at heights, electrical isolation and live electrical work, excavation and ground disturbance, roof access, and a configurable custom type.

PRE-CONDITIONS must be verified before a permit can be issued, not after. Each is a checklist item with a person who verified it and a time. The permit cannot move to issued while any mandatory pre-condition is unverified. Confined space entry additionally requires atmospheric test readings recorded with the instrument used, its last calibration date, and the time of the test, with re-testing at a configured interval while the permit is active.

SEPARATION OF DUTIES, enforced and not configurable off:
- The person who requests a permit cannot approve it.
- The person who performs the work cannot be the person who issues it.
- The issuer must hold the competency required for that permit type, checked against the credential register.
Use the existing policy group model.

DURATION AND EXPIRY, which is the whole point of a state machine:
- Every permit has a hard start and end time. Short by default, typically one shift.
- An active permit approaching expiry warns the issuer and the workers on it at a configured interval.
- On expiry the permit moves to expired automatically, the work is no longer authorised, and any assignment relying on it is blocked. It does not quietly remain open.
- Extending a permit is a recorded transition requiring the issuer, never an edit to the end time.

WORKER SIGN-ON: every person working under the permit signs on, on their phone or at a kiosk, confirming they have read the conditions. The permit shows who is currently signed on. A person whose required credential lapsed cannot sign on.

ISOLATION: where the permit involves isolation or lockout, record each isolation point, the lock applied, who applied it, and confirm every lock is removed before the permit can be closed.

CONFLICT DETECTION: warn when two active permits overlap in a way that is unsafe, for example hot work and a flammable substance transfer in the same area at the same time. Configure conflicting type pairs per account. Warn the issuer at approval, and require an explicit acknowledgement with a reason to proceed.

CLOSURE: a permit is closed by a named person confirming the work is complete, the area is safe, all isolations are removed and all workers are signed off. A permit cannot be closed while anyone is signed on.

ON SITE: the active permit is reachable by QR at the work location, readable by anyone including an inspector, showing its conditions, who signed on and its expiry time.
```

Check before continuing

- Issue a permit with an unverified mandatory pre-condition. It must be refused.
- Let a permit pass its end time and confirm it expires on its own and blocks the associated work.
- Try to close a permit while a worker is still signed on, and while a lock is still applied. Both must be refused.

20

Safety observations

Small, cheap, and it must never pollute the incident rate.

```
Add safety observations as their own lightweight record type, completely separate from incidents.

Why separate: an observation is a leading indicator and an incident is a lagging one. Recording observations as incidents inflates the incident count, destroys the incident rate as a measure, and teaches people that speaking up creates paperwork for their manager. Keep them apart in the data model, in the registers and in analytics.

THE RECORD, and it must be completable in under thirty seconds on a phone:
- Type: safe behaviour observed, unsafe behaviour, unsafe condition, good practice worth sharing, or a suggestion.
- What was observed, as free text, with a photo optional and camera first.
- Where: site, and area within the site.
- When: defaults to now, editable.
- Who observed it, or anonymous. Use the existing anonymous reporting path with all of its protections.
- Optionally, what was done about it there and then. Most observations are resolved on the spot and the form should make saying so the easy answer.
That is the whole form. Do not add severity, likelihood, a risk matrix, root cause or an investigation. The moment an observation takes two minutes, people stop filing them.

PROMOTION: an observation can be promoted to a hazard or an incident if it warrants one. Promotion is one way, keeps a link back to the original observation, and is recorded. An observation that was promoted still counts as an observation, and the thing it created counts separately. Never silently convert one into the other.

ACTIONS: an observation may raise a corrective action, which goes into the existing actions register with the usual owner, due date and separation of duties on closure. Most will not.

ANALYTICS, which is the actual reason to build this:
- Participation: observations per worker per month, and the proportion of the workforce that filed at least one. This is the number that tells a safety manager whether the programme is alive.
- The ratio of positive to negative observations, which is a culture signal rather than a compliance one.
- Observations by area, by type and by time of day, to show where attention is going and where it is not.
- Observation rate against incident rate over time, on one chart, because a rising observation rate alongside a falling incident rate is the single most useful thing a safety manager can show a board.
- Apply the standard suppression: any cohort under five is suppressed, and an anonymous observation never appears in a breakdown that could identify the person.

Never rank or score individuals on observation counts, and never show a leaderboard of who filed the fewest. It converts a safety programme into a surveillance programme and the filing stops.
```

Check before continuing

- File an observation on a phone in under thirty seconds.
- Confirm observations do not appear in the incident register and do not change the incident rate.
- Promote one to a hazard and confirm both records exist, linked, and are counted separately.

21

Health monitoring, across all industries

Currently a healthcare field. It belongs to trades more than anywhere.

```
Promote health monitoring from a healthcare-only field to a cross-industry module. It is most relevant to trades, where silica, asbestos, noise and isocyanate exposure all trigger it, and it is currently missing there.

TRIGGERED BY EXPOSURE, NOT BY ROLE. This is the design point. Health monitoring is required where a worker is exposed to a hazard that requires it, so the trigger comes from the risk register and the hazardous substances register rather than from a job title.
- When a worker is assigned to a task, site or substance that carries a monitoring requirement, the requirement is created against that worker automatically.
- The product tells the employer what is required and why, naming the exposure that triggered it.
- Removing the exposure does not delete the history. Monitoring already done is kept.

MONITORING TYPES, each with its own schedule and content: audiometric for noise, respiratory function and chest imaging for silica and asbestos, blood lead, biological monitoring for named substances, and a configurable custom type. Each type has a baseline on commencement and then a periodic interval.

THE RECORD: worker, monitoring type, triggering exposure, provider who conducted it, date conducted, date of next due, and an OUTCOME expressed as fit, fit with conditions, or further assessment required. Conditions, where present, are structured the same way as medical certificate restrictions so they can feed the clearance gate.

PRIVACY IS THE HARD PART AND THE REASON THIS IS USUALLY DONE BADLY.
- The employer is entitled to know that monitoring was done, when, when the next is due, and the fitness outcome. The employer is NOT entitled to the clinical results.
- Store clinical detail, test values and reports separately, visible only to the worker and to a named health monitoring group. Never to the supervisor, never in a register, never in an export, never in a dashboard.
- The general registers and the worker's own profile page show only: type, date done, date due, outcome. Nothing else.
- Any attempt to render a clinical value outside the restricted view is a defect.
- Log every access to clinical detail with who and when, visible to officers.
- The worker can always see their own full record.

RETENTION, which is unusually long and must be enforced:
- Health monitoring records are kept for at least 30 years from the date of the record under the model WHS Regulations, and longer in some jurisdictions for asbestos, which runs to 40 years in Queensland.
- Make the period a jurisdiction-configured value with an effective date and a source reference, not a constant in code.
- These records cannot be deleted by any user at any permission level while inside the retention period, and the dialog explains which period applies and when it ends.
- A worker leaving the business does not end retention. Archive the worker and keep the monitoring record.
- Provide an export of a worker's own monitoring history on request, because they are entitled to it and will ask for it when they change employer.

REMINDERS: periodic monitoring due dates use the existing long-lead cadence of 180, 90, 60, 30, 14, 7 and 1 days, to the employer and to the worker.
```

Check before continuing

- Assign a trades worker to a task involving silica and confirm a monitoring requirement appears automatically, naming the exposure.
- Open the worker record as a supervisor and confirm you see type, dates and outcome but no clinical values anywhere.
- Attempt to delete a monitoring record and confirm it is blocked with the retention period and end date explained.

22

Meetings and emergency drills

Consultation evidence and preparedness evidence. Both are asked for at audit.

```
Add two related record types that produce evidence auditors ask for and SafeBase currently cannot produce.

PART 1: MEETINGS, as consultation evidence.

Consulting workers on health and safety is a duty, and the usual question at audit is to show the evidence. Minutes in somebody's inbox are not evidence.

Meeting types: health and safety committee, toolbox talk, pre-start, management review, and a configurable custom type. Toolbox talks already exist for trades; fold them into this model rather than keeping two systems.

The record: type, date and time, site, chair, agenda, attendees, apologies, and minutes. Attendees are selected from the worker register, not typed, so attendance is countable and a worker's own participation history is visible on their record.

Health and safety representatives are flagged on the attendee list where the account has them, because committee composition is itself a compliance question.

Actions raised in a meeting go into the existing actions register with an owner and a due date, and carry a link back to the meeting that raised them. The next meeting of the same type opens with the previous meeting's open actions already listed, because that is how a committee actually runs and it is what demonstrates a closed loop.

Recurrence: a meeting type can be scheduled at an interval per site, with a reminder and an overdue state when one is missed. A committee that has not met in four months should be visible as a gap.

Minutes can be published to attendees and acknowledged, which is a stronger consultation record than attendance alone.

PART 2: EMERGENCY DRILLS, as preparedness evidence.

An emergency plan is required for every workplace and the procedures must be tested. SafeBase currently holds the plan as a document and has no record that it was ever tested, which is the part an inspector checks.

Drill types: evacuation, fire, lockdown or shelter in place, chemical spill, confined space rescue, medical emergency, and custom. Confined space rescue matters specifically, because a rescue plan that has never been rehearsed is a known failure point.

Scheduling: each site has a required drill frequency per type, configurable, with reminders and a visible overdue state. The site's compliance picture should show an untested emergency plan as a gap.

The drill record: type, date, site, who ran it, participants, scenario used, start time, time to evacuate or complete, headcount reconciliation at the assembly point, and whether the warden roles were filled.

Observations and deficiencies found during the drill are recorded and each one can raise a corrective action in the existing register. A drill that finds nothing is suspicious and the form should make recording a deficiency the normal path rather than an exception.

The emergency plan document links to its drill history, so opening the plan shows when it was last tested and what was found. That one view is the answer to the question an inspector actually asks.
```

Check before continuing

- Run two committee meetings and confirm the second opens with the first's open actions already listed.
- Miss a scheduled drill and confirm the site shows an overdue preparedness gap.
- Open an emergency plan and see its drill history and the deficiencies found.

After these

## What is still open

Two further items from the same teardown were judged enterprise-tier rather than core: an ISO 45001 gap analysis, and a legal obligations register. Environmental incident reporting and an emissions calculator were deliberately left out, because they broaden the product past the work health and safety thesis. Revisit all four only if a real customer asks.

The launch specification does not yet describe these five modules, and section 08 does not place them in a tier. Both need updating before any of this appears on a pricing page.

Prompts 18 to 22 of the SafeBase Emergent pack. Independent of each other, dependent on prompts 01 to 17. Run the acceptance check on each card before moving on.