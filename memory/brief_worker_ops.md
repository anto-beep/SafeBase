# SafeBase worker mobile and site operations build brief

Dec 29, 2026 · @Antony Chiware · Edition 1.0 · Implementation brief for Emergent

## 1. How to use this brief

This brief specifies the worker mobile app, the site operations layer behind it, and the notification engine that connects them. It is the implementation instruction for Emergent for this body of work. Build in the phase order in section 22, not in document order.

### What it covers and what it does not

It covers the assignment model, the worker mobile experience, site sign-in and attendance, the worker profile and credential verification, project and workplace setup on the business side, change propagation, the notification engine, offline sync, mobile identity, accessibility, privacy gates and the five industry packs.

It does not cover pricing, entitlement, the Stripe integration, the public marketing site or the catalogue. Those stay with the SafeBase build brief for Emergent dated 28 December 2026, which is unchanged by this document. Where the two touch, this brief defers to that one.

Two exceptions, both found during the live site review on 29 December and both carried in Phase 0 of section 22 because they are live published claims rather than new scope: the credential alert ladder, and the single-location presentation of Essential in retail and hospitality. Each is a correction to something already shipped, not a pricing decision to make.

### Relationship to earlier documents

This brief adds to the settled decisions in the SafeBase decisions log. It does not reverse any of them. Where market practice contradicts a settled decision, the settled decision wins and the conflict is recorded in section 2 so nobody reopens it later.

### Evidence conventions used below

Every requirement is one of three kinds, and the kind is stated wherever it is not obvious.

| Kind | Meaning | How to treat it |
| --- | --- | --- |
| Verified | Documented behaviour of a named product, a statute, or a regulator publication | Build to it |
| Derived | A design recommendation reasoned from evidence, with no single product doing it | Build to it, but expect to tune after the first customers |
| Unverified | A vendor marketing claim or a secondary source | Do not build a dependency on it without checking the primary source first |

Four things in this brief must be confirmed against primary sources before any code depends on them: the API NSW licence verification terms and rate limits, the current NHVR approved electronic work diary register, the commencement status of the remaining provisions of the NSW Digital Work Systems Act 2026, and the Victorian workplace surveillance legislation position after the November 2026 election.

### Naming risk, flagged not resolved

MXM Institute markets an Australian WHS product trading as SafeBase. This is a trademark and domain question to settle before launch. It does not block any work in this brief.

## 2. Non-negotiable principles

These fifteen rules govern every screen and every endpoint in this brief. A pull request that breaks one of them is rejected regardless of what it adds.

1. **The worker app is organised around “where am I working, and am I cleared to start”, not around documents.** The assignment to a place and a time is the anchor. Sign-in, induction, SWMS, credentials and alerts hang off it. The current home screen’s standalone “Sign SWMS” tile is wrong and is removed.
2. **Presence is always recorded. Authorisation to work is what gets blocked.** A person physically on site must appear on the evacuation register whether or not they are cleared. The product never refuses to record that someone is there.
3. **Never fabricate a sign-out time.** If a worker does not sign out, the record reads “presence unresolved” and raises a task. Auto sign-off with an invented timestamp is prohibited, even though SignOnSite does it.
4. **Clearance is enforced at the data layer, at assignment and again at sign-in.** Not reported afterwards. Overrides need a typed reason, are limited to the shift, notify the WHS officer and the overrider’s manager, and are permanently logged. The overrider is never a recipient of their own override notification.
5. **Worker record, user account and person are three separate objects.** Most workers never log in. A worker without email gets a worker record with no account, or a per-person PIN on a registered site device.
6. **Shared logins are prohibited, in every form.** No supervised individual authentication, no DOB search as an identity check, no kiosk sign-in where one credential covers several people. HammerTech’s date-of-birth lookup is not a pattern to copy.
7. **An issued record is immutable. A correction creates an amendment.** This applies to sign-in events, SWMS sign-ons, induction completions and credential verifications.
8. **No silent change to a safety-critical document.** Every publish is classified by the publisher as material or minor. There is no default. A material change requires re-acknowledgement.
9. **Routine attendance never pages anyone.** Sign-ins go to summaries and digests. Real-time alerts are reserved for exceptions, blocks, overrides and life safety.
10. **Tier 1 life safety notifications cannot be muted by any user, at any level.** Everything else can be lowered within limits the tenant policy sets.
11. **Location capture is gated on the surveillance notice.** Geofence and GPS features stay off for a worker at a NSW or ACT site until 14 days have passed from written notice, or the worker has agreed to a shorter period. This is a hard product gate, not a help article.
12. **Credentials carry verification provenance.** Every credential records how it was verified: photo sighted, register checked with a date and a checker, or cryptographically verified. “Uploaded” is not “verified” and the interface never implies it is.
13. **Navigation and capability come from the server.** The mobile tab bar, home cards, allowed actions and industry vocabulary render from the same capability payload the web sidebar already uses. There is no second list.
14. **Separation of duties holds everywhere.** The author of a SWMS revision cannot approve it. The closer of a corrective action cannot be its approver. The person who raises an override is not the person who reviews it.
15. **Health, criminal history, union membership and biometric templates are not stored.** Store the outcome only: fit, fit with restrictions, not fit; clearance status with expiry and check date. A photo is for human comparison, never a face template.

## 3. Core data model

The central addition is a generic workplace plus engagement pair with industry labels, and a first-class Assignment object carrying a computed clearance state. Everything else in this brief depends on these existing.

### Identity, in three layers

The existing split of worker record and user account stays. A third layer sits above both so a worker’s credentials travel between employers without any employer owning them.

| Object | Owned by | Holds | Lifetime |
| --- | --- | --- | --- |
| `Person` | The individual | Legal name, preferred name, photo, date of birth, verified mobile, credentials, the QR identity code | Permanent, survives every employer |
| `WorkerRecord` | The employing tenant | Employment type, job title, start and end dates, internal employee code, employer-held training, PPE sizes | Ends when employment ends |
| `UserAccount` | The platform, attached to `Person` | Authentication factors, devices, notification preferences, language | Optional. Most workers never have one |
| `EngagementLink` | Granted by the worker’s employer to a host tenant | A scoped, time-boxed view of named fields and credentials of one `WorkerRecord` | Ends 90 days after the last active assignment |

The account attaches to `Person`, never to `WorkerRecord`. A subcontractor’s worker appears on a head contractor’s project through an `EngagementLink`, so the head contractor reads the credentials it needs and owns none of them. Deduplicate people on the identifier the industry actually has: licence number in transport, registration number for clinicians, employee code plus name elsewhere.

### Where work happens

| Object | Purpose | Industry label comes from the vocabulary pack |
| --- | --- | --- |
| `Organisation` | The tenant | Business |
| `Division` | Optional grouping | Region, brand, business unit |
| `Client` | Who the work is for | Client, principal, customer, funder |
| `Engagement` | The commercial container | Project, contract, service agreement |
| `Workplace` | The physical or nominal place of work | Site, venue, store, depot, vehicle, client home, facility, ward |
| `Zone` | Subdivision of a workplace | Level, area, room, section, cold store |
| `WorkItem` | The piece of work | Job, task, activity, run, session |
| `ShiftWindow` | The time the work happens | Shift, visit, trip, roster slot |

Every level except `Organisation` and `Workplace` is optional. A sole trader gets a hidden default division and a client record for their own business, and the interface suppresses any level that has exactly one child. A worker never sees a level they do not act on.

A vehicle is a `Workplace` in transport, not an asset attached to one. This matters because the pre-start, the fatigue state and the sign-in all hang off it.

### Assignment, the anchor object

```
Assignment {
  id
  person_id                 // always Person, never WorkerRecord
  worker_record_id          // the employment under which they are working
  target: { type: engagement | workplace | zone | work_item, id }
  role_id                   // drives which requirements apply
  activity_ids[]            // drives which SWMS apply
  window: { starts_at, ends_at, recurrence? }
  source: direct | via_crew | via_labour_hire | via_subcontract | self_requested
  requested_by, approved_by // never the same person where approval is required
  clearance_state: cleared | cleared_with_conditions | on_hold | blocked
  clearance_reasons[]       // every unmet requirement, each with a fix action
  clearance_evaluated_at
  override?: { reason_text, granted_by, expires_at_end_of_shift, notified[] }
}
```

`clearance_state` is computed, never set by hand. It is evaluated when the assignment is created or changed, when a credential changes, when a requirement profile version changes, and at every sign-in. A `Crew` is a group that fans out assignments; it holds no clearance of its own.

### Requirements and credentials

```
RequirementProfile {
  id, version, effective_from, published_by, approved_by
  rules[]: {
    applies_to: { workplace_type?, role_id?, activity_id?, zone_id? }
    requires: [ induction_id | credential_type | screening_type | permit_type ]
    evidence_standard: photo_sighted | register_checked | cryptographic
  }
}

Credential {
  id, person_id, type, class/classes[], number, issuer, state_of_issue
  issued_on, expires_on
  provenance: {
    method: photo_sighted | register_checked | cryptographic | issuer_attested
    verified_by, verified_at, source_reference
  }
  status: pending | current | expiring | expired | rejected | suspended
}
```

`evidence_standard` lets a tenant demand a register check for a high risk work class while accepting a sighted photo for a lower-risk ticket. A credential in `pending` never counts toward clearance.

### Attendance

```
SignInEvent {            // append-only, immutable
  id, person_id, workplace_id, assignment_id?
  direction: in | out
  occurred_at, recorded_at
  method: qr_worker_scans | qr_scanned_by_kiosk | site_device_pin | geofence_prompt |
          manual_with_reason | nfc | turnstile
  captured_offline: bool, snapshot_age_seconds?
  provisional: bool                 // true until validated at sync
  gate_result: cleared | cleared_with_conditions | blocked_recorded_present
  gate_failures[]
  location?: { lat, lng, accuracy }  // only when the surveillance gate allows it
}
```

A sign-out is a separate event, never an edit of the sign-in. Where no sign-out exists at the site’s cutoff, the system writes a `PresenceUnresolved` record and raises a task. It does not write a sign-out.

### Documents

The five existing document objects are unchanged: template, draft, issued record, regulator form, evidence pack. Inductions and SWMS are templates that produce issued records when a worker completes or signs them. A SWMS revision creates a new version of the template; the worker’s existing sign-on stays attached to the version they signed, which is what makes the change impact preview in section 13 possible.

## 4. Industry vocabulary packs

One shell, one assignment model, five vocabularies. No forked user interface, no second codebase, no separate app per industry. The vocabulary is tenant configuration delivered in the capability payload, so a word change is a data change and never a release.

This matters because no competitor spans all five industries for frontline workers. The construction tools state plainly that they are not a fit outside construction. The care tools and the electronic work diaries are vertical. Mitti is horizontal but inspection-first. Running one shell across five vocabularies is the structural bet.

| Term key | Construction and trades | Hospitality | Transport and logistics | Care, aged care and disability | Retail |
| --- | --- | --- | --- | --- | --- |
| `engagement` | Project | Venue group | Contract | Service agreement | Network |
| `workplace` | Site | Venue | Depot or vehicle | Client home, facility | Store |
| `zone` | Level or area | Section (kitchen, bar, floor) | Yard or bay | Room or wing | Department |
| `work_item` | Job or task | Shift duty | Run or trip | Visit or session | Task |
| `shift_window` | Shift | Shift | Trip | Visit | Shift |
| `sign_in` | Sign in to site | Clock on | Start pre-start | Start visit | Clock on |
| `client_person` | Client | Licensee | Consignor or customer | Participant, client or resident | Store manager |
| `method_statement` | SWMS | Safe work procedure | Load and journey plan | Care plan safety notes | Safe work procedure |
| `briefing` | Toolbox talk | Pre-shift brief | Toolbox talk | Handover | Team brief |

Three rules keep this honest.

Terms are tenant-overridable within the industry pack, because a disability provider says participant where an aged care provider says client or consumer, and both are right. Lumary uses session where ShiftCare uses shift. Ship the pack default, let the tenant change the word, never hard-code either.

The term key is what the code uses. No screen, test or API field name contains the word project, site, SWMS or shift. A grep for those words outside the vocabulary pack is a release gate failure.

Issued records keep the vocabulary that applied when they were issued. A tenant renaming participant to client next year does not rewrite last year’s records.

## 5. Worker mobile app shell and navigation

Four bottom tabs, rendered from the server capability payload, cached for offline use. Apple and Material both cap bottom navigation at three to five destinations, Material 3 is deprecating the navigation drawer, and Apple advises against a More tab. Four fits, leaves room for a fifth in one industry pack, and avoids the failure Connecteam reviewers describe, where scheduling, chat, training and forms all live behind tabs and less confident users get lost.

| Tab | Contains | Badge source |
| --- | --- | --- |
| Today | Context card, primary action, before-you-start checklist, credentials needing attention, unread notices | Blocking items only |
| My work | Assignments grouped Today, Upcoming, Recent. Label from `workplace` vocabulary | New assignments |
| Report | Centre action. Opens the capture sheet for incident, hazard, near miss | None |
| Me | Credentials, training, my documents, my companies, settings, language | Expiring credentials |

Report is a raised centre action rather than a flat tab, so it is reachable one-handed with a thumb and is visually distinct in a hurry. Where the tenant’s capability set does not include incident reporting, the server returns three tabs and the shell renders three.

### Rules for the shell

The app opens on Today, always. Never on a list, never on the last screen viewed. A worker who opens the app once a fortnight should not have to remember anything.

Every push notification deep-links to the task itself, not to the app’s front door. Breadcrumb’s near-site notification that lands directly on the check-in action is the pattern.

There is no hamburger menu, no nested settings tree and no More tab. Anything that cannot be reached in two taps from a tab does not belong in the worker app.

The tab bar, the home cards, the allowed actions per assignment state and the vocabulary all come from the capability payload described in section 17. The mobile app ships no static navigation list.

A worker who has no assignment today still gets a useful Today screen: their credential status, any outstanding training, and a clear line saying nothing is scheduled. An empty state is never a blank screen.

## 6. Today screen

This replaces the current worker home screen entirely. The existing layout, a greeting with a Sign SWMS tile, a Report incident tile, a My training tile, a credentials card and a tasks card, has no concept of where the worker is working. That is the gap being closed.

### Card order, top to bottom

**1. Context card.** The single most important element on the screen. It answers where the worker is working and whether they can start.

- Construction: “Westfield Doncaster, HVAC rough-in, Level 3”
- Care: “Next: 9:00 visit, Mrs K”
- Transport: “Run 42, truck XQ-12”
- Hospitality or retail: “Today: 14:00 to 22:00, Collins St venue”

The state badge carries an icon and a word, never colour alone: Cleared, Cleared with conditions, On hold, Not cleared. Where the state is anything but Cleared, the card states the reason in plain words and nothing else: “SWMS for ceiling work unsigned”.

**2. Primary action.** One action, sized at roughly 80 dp tall and full width, whose label comes from the assignment state and the vocabulary pack: Sign in to site, Start visit, Start pre-start, Clock on, Sign out. One tap from Today. Two taps from a near-site push notification.

**3. Before you start.** Blocking items only. Never a general to-do list. Each row is one tap to complete and states what it unblocks.

- Site induction, where the version has changed or was never done
- Today’s SWMS by activity
- The daily declaration or fitness-for-duty question set
- Need-to-know alerts requiring acknowledgement, which in care is the participant risk note
- An expired credential that blocks this assignment

When the list is empty it disappears. It never shows a green tick row saying nothing to do.

**4. Report.** Camera-first, voice-note second. Two taps to the camera from Today. The categories are incident, hazard and near miss, and in retail and care the pack adds a one-tap occupational violence and aggression report.

**5. My credentials.** Only credentials that are expiring or currently blocking. A worker with nothing expiring sees no card. The existing empty state, “No credentials on file yet. Ask your supervisor to add yours”, is wrong in two ways: workers upload their own credentials in this model, and the message gives no action. Replace it with an Add a licence or ticket action.

**6. Notices.** Unread site bulletins and toolbox talks, unread first, with a read receipt written when opened.

### What is removed

The standalone Sign SWMS tile goes. SWMS becomes a contextual item inside an assignment, because a SWMS with no site and no activity attached is not a safety document, it is a filing exercise. My training moves to the Me tab, since training is rarely the thing a worker needs in the first ten seconds of a shift.

## 7. My work list and workplace detail

This is the screen the HVAC worker described from Simpel: the list of places you are assigned to, with the details that let you turn up and do the job.

### The list

Grouped Today, Upcoming, Recent. Each row carries the workplace name, the client name, the suburb, the window, and the clearance badge. Tapping a row opens the detail. The list is available offline for the cached window described in section 15.

### Workplace detail, worker view

One scrolling record, in the manner of a ServiceM8 job card, not a tabbed hierarchy. The header holds the name, client, address, a Navigate action, the worker’s own status and the primary action. Below it, sections collapsed except the first.

| Section | Contents | Offline |
| --- | --- | --- |
| Safety essentials | Site emergency number, muster point, first aid officers and fire wardens by name, evacuation map image | Always cached |
| People | Project manager, site supervisor, subcontractor supervisor, each with tap-to-call | Cached |
| What I need to do | Induction status, SWMS by activity, permits and my permit status, daily declaration | Cached |
| Site rules and hazards | Site rules, current hazards and controls, zone restrictions | Cached |
| Notices | Bulletins and toolbox talks, unread first, with acknowledgement | Cached |
| Documents | Issued records relevant to this worker, read-only | Cached on open |
| My shifts here | Past and upcoming windows at this workplace, with my attendance history | Cached |

### The full field inventory

What the worker sees against what the manager sees. The worker column is deliberately narrower.

| Field | Worker | Manager |
| --- | --- | --- |
| Name, code, status (upcoming, active, closed) | Name and status | All |
| Client and principal contractor | Names only | Full record with contacts |
| Address, map link, geofence polygon | Address and Navigate | Polygon editor |
| Start and end dates, today’s window | Yes | Yes |
| Project manager, site supervisor, first aid officers, wardens | Yes, tap-to-call | Yes, plus edit |
| Site rules, emergency info, muster points, evacuation map | Yes, offline | Edit |
| Site-specific induction, versioned | Status plus Do now | Completion register by worker |
| Site-specific SWMS or safe work procedure by activity | Which ones I must sign today | Sign-on register by worker and day |
| Permits required | My own permit status | All permits, approvals pending |
| Hazards and controls, zones and levels | Summary plus my zone | Full register |
| Notices, toolbox talks, bulletins | Unread first | Read receipts by person |
| Need-to-know alerts | Must acknowledge before start | Acknowledgement log |
| Crew and scheduled shifts | My crew, my shifts | All crews, all shifts |
| Documents | Relevant only | All |
| My assignment state | State plus the reason plus the fix | Same, plus the override log |
| Project value, scope, budget, hours projection | Never | Yes |

Project value and commercial scope are never shown in the worker app. There is no safety reason for a worker to see them and a clear commercial reason not to.

## 8. Site sign-in, attendance and gate checks

The central design decision: presence and authorisation are two different facts, recorded separately. Every leading product conflates them, and that is why their blocking behaviour is weak. Simpel, HammerTech and Breadcrumb all check compliance at the scan, but HammerTech only raises warnings for missing or expired licences and Breadcrumb flags or holds. SafeBase blocks, which is stronger, but blocking must never remove someone from the evacuation register.

### The flow

1. **Trigger.** QR scan, kiosk scan of the worker’s own QR, site device PIN, near-site prompt, or a tap on the Today context card.
2. **Identify.** Signed-in account, or per-person PIN on a registered site device. Never a date-of-birth search, never a shared code.
3. **Record presence.** Always, unconditionally, before any check runs. This write cannot fail for a compliance reason.
4. **Evaluate gate checks** against the cached requirement snapshot: company prequalification and insurances, worker credentials with the required evidence standard, site induction version, today’s SWMS by activity, daily declaration, industry screening where the pack requires it, and outstanding need-to-know acknowledgements.
5. **Show the briefing.** Bulletins and site notices, acknowledged with a tap.
6. **Return a result**, in one of three states.
7. **Sign out.** Manual, prompted on geofence exit, or left unresolved at the site cutoff. Never silently auto-closed with a fabricated time.

### The three results

| Result | What the worker sees | What happens |
| --- | --- | --- |
| Cleared | Green tick, word Cleared, the time, Sign out button | Normal |
| Cleared with conditions | Named conditions, for example zone restriction or supervision required | Conditions written to the event |
| On site, not cleared to start | “On site, not cleared to start: SWMS for ceiling work unsigned”, with Sign now and Call supervisor | Presence recorded, work authorisation withheld, tier 2 notification fires |

The third wording is deliberate. It is factual, it does not accuse, and it gives two fixes. Compare HammerTech’s generic “Unable to complete this process, speak to your supervisor”, which tells the worker nothing about what is wrong.

### Sign-in methods, ranked

| Method | Build order | Notes |
| --- | --- | --- |
| QR at the gate, worker scans | Phase 1, default | Exact, deliberate, no battery cost, captures offline and validates at sync |
| Kiosk scans the worker’s own QR | Phase 2 | Works for a worker with no smartphone. Simpel issues the QR on a card or a hard hat sticker. Copy that |
| Site device with per-person PIN | Phase 2 | The settled answer for workers with no email. Matches Hubfleet’s device PIN precedent |
| Geofence near-site prompt | Phase 4, after the surveillance gate | Prompt only. Never silent automatic sign-in or sign-out |
| Manual tap-in with a typed reason | Phase 1 | The fallback that keeps presence complete |
| NFC tag | Later | No strong Australian precedent found |
| Turnstile and beacon integration | Later | Integrate, do not build |
| Facial recognition | Do not build | See section 19 |

Geofencing is the feature that impressed in the Breadcrumb demo and it is also the most complained-about. SignOnSite reviewers report constant problems with automatic logging in and out, and the App Store listing discloses background location use and battery cost. SignOnSite’s own documentation says it adds buffers so a worker is not signed off for walking to their car. Build the prompt, not the automation.

### Visitors, deliveries and other person types

| Type | Record | Sign-in route |
| --- | --- | --- |
| Employee | Worker record, account optional | Any method |
| Subcontractor worker | Record owned by their employer, shared via `EngagementLink` | Any method |
| Labour hire | Record owned by the agency, placed with the host | Any method |
| Visitor | Lightweight visitor record, host named | Printed static QR, sign-in and sign-out, briefing acknowledgement |
| Delivery driver | Visitor record with vehicle and consignment | Printed static QR, short briefing |

The printed visitor QR is static and public. It must never carry sign-in for inducted workers, because a static code cannot authenticate a person. HammerTech restricts its printed QR to visitors for exactly this reason.

## 9. Worker profile and portable passport

The profile is a passport attached to `Person`, not a personnel file attached to an employer. A worker completes it once and it follows them to every SafeBase workplace, which is how Breadcrumb and Simpel both work. The employer layer sits on top and ends when the job does.

### Field inventory

| Field group | Controlled by | Verification | Visible to |
| --- | --- | --- | --- |
| Legal name, preferred name, name pronunciation, photo | Worker, photo approved by employer | Identity document or mobile licence | Everyone on the engagement |
| Mobile, email, residential address | Worker | Mobile verified by code | Employer and subcontractor admin |
| Emergency contacts and next of kin | Worker | None | Site manager and wardens during an emergency only |
| Employer, job title, employment type, start date | Employer | Employer attestation | Principal contractor, site supervisor |
| Employment type enum | Employer | n/a | As above |
| Unique worker ID and QR identity code | System | System | Worker and sign-in devices |
| Licences and tickets: class, number, issuer, state, expiry | Worker uploads, employer or register approves | Provenance field, see section 10 | Any engagement that requires it |
| High risk work licence classes, white card | Worker | NSW register or API, elsewhere a human register check | As above |
| Verifications of competency and plant competencies | Employer or trainer | Issuer attestation | As above |
| Training and induction history | System | Immutable issued records | Worker, employer, principal for their own sites |
| Worker screening: NDIS, aged care, working with children | Employer | Result only: status, expiry, date checked, who checked | Compliance roles only |
| Driver licence and classes | Worker | Mobile licence where available, else sighted | Transport roles only |
| Fitness for duty outcome | Employer, from a clinician | Outcome only, never a diagnosis | Supervisor and WHS |
| Language and literacy preference | Worker | None | Supervisors, to arrange interpreters |
| PPE sizes | Worker | None | Store and supervisor |
| HSR, first aid officer, fire warden appointments | Employer | Election or appointment record | Everyone on site |
| Site history, sign-on history, attendance | System | Immutable | Worker, employer, principal for their sites |
| Corrective actions assigned, training due | System | None | Worker and supervisor |
| Incident and injury history | System | Restricted | WHS and injury management roles only, never site-wide |

`employment_type` enum: `employee`, `subcontractor`, `labour_hire`, `volunteer`, `apprentice`, `trainee`, `visitor`.

### What must never be stored

This is a hard list. A field that stores any of these is a release gate failure.

- **Health information**, including medical conditions, diagnoses, medications, immunisation status and medical restrictions. Store a fitness-for-duty outcome of fit, fit with restrictions, or not fit, and the restriction in operational terms such as no work at height. Never the reason.
- **Criminal history.** Store the clearance result only: status, expiry, check number and date checked. This is how NDIS worker screening is designed to be consumed.
- **Union membership.** Sensitive information under the Privacy Act. HSR status is a different thing and is recorded.
- **Biometric templates.** The photo exists for a human to compare a face to a card. No face template, no matching algorithm.

A head contractor holding records about another business’s workers cannot rely on the employee records exemption, because that exemption only covers an employer’s records about its own employees. Every field above about a non-employee is subject to the full Australian Privacy Principles.

### Self-service and audit

Workers freely edit contact details, emergency contacts, language preference, pronunciation and PPE sizes. Uploading a credential creates a `pending` record that does not count toward clearance until it is approved or register-verified. Any change to a safety-critical field, meaning a licence, a class, an expiry, a screening result or a role appointment, is written as an amendment carrying who changed it, when, the previous value and the verification source. The original is never overwritten.

### Mobile presentation

The Me tab shows the passport as a single card the worker can show someone: photo, name, employer, the QR identity code, and credentials sorted by expiry with the provenance marker visible. This is the screen a worker opens at a gate when a device is not available, so it must render from cache with no network.

## 10. Credential verification and provenance

No WHS product found in this research consumes a cryptographically verified licence. They all store a photo of a card and call the result verified. Closing that gap honestly is a differentiator that costs little to build.

### The provenance rule

Every credential carries `provenance.method`, and the interface always shows it. Four values, in increasing strength.

| Method | Meaning | Shown to the user as |
| --- | --- | --- |
| `photo_sighted` | A person looked at an image of a card | Sighted by \[name\], \[date\] |
| `issuer_attested` | A trainer or registered training organisation recorded it | Issued by \[organisation\] |
| `register_checked` | Checked against the issuing register | Checked against \[register\], \[date\] |
| `cryptographic` | Verified against a trust framework | Verified |

The word Verified, unqualified, is reserved for `cryptographic`. Nothing else uses it. A tenant can set `evidence_standard` per requirement, so a high risk work class can demand `register_checked` while a lower-risk ticket accepts `photo_sighted`.

### What is actually machine-checkable in Australia

This is the reality to build against. Do not design a flow that assumes a national register exists, because it does not.

| Credential | Machine-checkable today | Build approach |
| --- | --- | --- |
| NSW high risk work licences and white cards | Yes, partly. Verify NSW publishes the register and API NSW exposes datasets for high risk work licence holders and for white cards and traffic control cards | Build the NSW adapter first. Confirm the API terms and the rate limit before coding against it |
| High risk work licences in other states | No API found. There is no national register | Human register check, recorded with checker and date. Model WHS Regulations require sighting written evidence and keeping the record at least a year |
| AHPRA registration | No official API. Third-party scrapers exist and carry terms-of-use and reliability risk | Human check against the public register. Do not use a scraper |
| NDIS worker screening | No API. Portal only, with status-change email notifications to employers | Human-attested check, plus a re-check task driven by the portal’s notification |
| Aged care worker screening | No API | Human-attested check, same pattern |
| Driver licence | Yes, in person. Queensland and NSW mobile licences conform to ISO/IEC 18013-5, with Austroads’ Digital Trust Service as the national root of trust | Build the site device reader third, after the NSW adapter and the human-attested flow |
| NSW digital high risk work licence in the Service NSW app | Display only. The holder must still carry the plastic card for inspection | Treat as sighted, not verified |

### Build order for verification

First, provenance on every credential with human-attested checks. This works everywhere, immediately, and is honest.

Second, the NSW register adapter, behind an interface that other states can implement later.

Third, ISO 18013-5 mobile driver licence intake at the site device. Scope it to driver licences only, because that is the only credential type with a live national trust framework. Store the verification result and the minimal fields, never a copy of the credential.

### Expiry warnings

The reminder ladder is **180, 90, 30, 14 and 3 days**. The long warnings exist because AHPRA renewal, high risk work licences and five-year worker screening cannot be fixed in a fortnight. A thirty-day-only ladder, which is what the ChatGPT pricing document proposed, is too thin for these credentials and was already rejected. On the day a credential expires it stops being informational and becomes a tier 2 exception.

**Correction required, live now.** The public site currently publishes a 90, 30 and 7 day ladder. It appears in the home page promise block, where it is rendered as the figure “90·30·7 day alerts”, and in the Essential feature list on the pricing page, where it reads “Credential tracking with 90, 30 and 7 day alerts” in every one of the seven industry segments. That is a published promise narrower than the product requirement, and it is wrong in the one direction that matters: a clinician whose AHPRA registration lapses gets 90 days of warning when they need 180, and a worker screening check on a five-year cycle gets no long warning at all.

The fix is three parts and all three are required.

1. The feature string in the catalogue becomes “Credential tracking with 180, 90, 30, 14 and 3 day alerts”. It is catalogue-driven, so it renders in all seven segments from one change. Do not hard-code it per segment.
2. The home page promise block figure becomes “180 to 3 day alerts”, with the supporting line naming why the long end exists: registrations and screening checks on multi-year cycles cannot be renewed inside a month.
3. The ladder is implemented as catalogue configuration, not constants in code, so a future change to it updates the product and every public surface together. The same release gate that applies to prices applies here.

## 11. Project and workplace setup on the business side

The winning pattern across the market is template, requirement profile, invite. Clone a workplace from a template, attach a versioned requirement profile, then invite the subcontractor companies who bring their own workers. Everything that reaches a worker’s phone is generated from this, with no second configuration step.

### The six-step flow

1. **Choose a template.** An industry starter pack or a previous workplace. The clone carries the requirement profile, the document pack, a hazard register seed, the role list, the notification policy and the shape of the location hierarchy.
2. **Pull from the client record.** Client name, principal contacts, and any client-mandated requirements such as a principal’s own induction.
3. **Set the fields that cannot change later.** Jurisdiction, which drives regulator forms, the surveillance notice rules and which licence verification adapter runs; timezone; and the workplace type, which selects the vocabulary pack. HammerTech warns that its project domain and timezone cannot be edited once created, which is the right constraint stated at the wrong moment. Put the warning on the field, before the save.
4. **Attach the requirement profile.** A matrix of workplace type by role by activity by zone. Each cell lists the required inductions, credentials, high risk work classes, screening checks and permits, each with an evidence standard.
5. **Invite subcontractor companies.** The company prequalifies once with insurances and company licences, then invites its own workers. A subcontractor supervisor role can see and sign in their own team only.
6. **Publish.** This generates the QR codes, registers the site devices, and creates the surveillance notice task where location features are on.

Target: under ten minutes for a cloned workplace. This is a design target, not a benchmark. No vendor publishes setup times.

### Mandatory versus optional on create

| Field | Status | Notes |
| --- | --- | --- |
| Name | Mandatory |  |
| Address | Mandatory | Geocoded on save |
| Jurisdiction | Mandatory, immutable | Warn on the field |
| Timezone | Mandatory, immutable | Warn on the field |
| Workplace type | Mandatory, immutable | Selects the vocabulary pack |
| Client | Mandatory | Can be the tenant’s own business for internal work |
| Requirement profile | Mandatory | Defaults from the template |
| Site manager and supervisor | Mandatory | Notification routing depends on them |
| Emergency information and muster point | Mandatory before publish | Workers need this offline |
| Expected start and end dates | Optional |  |
| Zones and location hierarchy | Optional, importable | Project, site, building, level, zone, work area |
| Geofence polygon | Optional | Blocked until the surveillance notice gate clears |
| Project value, scope, projected hours | Optional | Never visible in the worker app |

### Delegation at scale

Project-scoped role templates, so a 2,000-worker organisation can delegate setup without handing out tenant admin.

| Role | Can do | Cannot do |
| --- | --- | --- |
| Tenant admin | Everything, including templates and requirement profiles |  |
| Region or division admin | Create workplaces, edit requirement profiles for their division | Change tenant policy |
| Project admin | Create and configure a workplace from an approved template, run project-level inductions | Create or edit templates and requirement profiles |
| Site supervisor | Assign people, sign in and out their site, raise overrides | Change requirements |
| Subcontractor admin | Manage their own company’s workers, insurances and credentials | See other companies’ workers |
| Auditor, regulator, client viewer | Read-only within scope | Any write |

Auditor, regulator and contractor admin remain free roles, as already settled. Charging for them pushes customers into sharing a login, which destroys the audit trail the product sells.

### Setup flows for the other four industries

These are derived recommendations, not documented vendor flows.

**Hospitality venue.** Licensee and liquor licence details, RSA and food safety supervisor requirements by role, a chemical register seeded with cleaning chemicals and beer line glycol, the closing procedure with a lone close flag, and young worker settings that raise supervision requirements.

**Transport depot or vehicle.** The vehicle is the workplace. Set the fatigue scheme (standard hours, BFM, AFM, WA or bus rules), link the operator’s NHVR-approved electronic work diary, attach a pre-start checklist per vehicle class, add mass and load restraint documents, and map the chain of responsibility party roles.

**Retail store.** Trading hours, which drive quiet hours and the lone close rules, an occupational violence risk assessment, duress device register, cash handling procedure, and a manual handling and ladder register.

**Care client, participant or facility.** The engagement is the participant or the facility. Set the home risk assessment, behaviour support notes with restricted access, the required screening per role, and the lone visit check-in rules.

## 12. Assignment, crews, subcontractors and labour hire

### Ways a person gets assigned

| Source | How it works | Approval |
| --- | --- | --- |
| `direct` | A supervisor assigns one person | None beyond the clearance check |
| `via_crew` | A crew is assigned, which fans out one assignment per member | None |
| `via_labour_hire` | The agency places a worker with a host, and the agency retains the worker record | Host accepts the placement |
| `via_subcontract` | A subcontractor company is engaged, then invites its own workers | Head contractor approves the company, not each worker |
| `self_requested` | A worker requests to join a workplace | Supervisor approves |

Every route ends in the same `Assignment` object with the same clearance evaluation. There is no route that bypasses the gate.

### Bulk assignment

Assign a crew, a role across a workplace, or a list imported from a spreadsheet. Every bulk action runs a dry run first that shows how many assignments will be created, how many will be blocked, and why. Nothing is written until the operator confirms. This matches the bulk import preview pattern already settled for billing.

### Cross-tenant subcontractor model

The head contractor never owns a subcontractor’s worker record. The `EngagementLink` grants a scoped, time-boxed read of named fields and credentials, for the life of the engagement plus a retention tail. Three consequences to implement deliberately.

The subcontractor admin manages their own workers, insurances and credentials in their own tenant, and those updates flow to every head contractor they work for. One upload, many sites. This is the single strongest reason a subcontractor adopts the product voluntarily.

The subcontractor supervisor role sees and can sign in only their own team at a given workplace, which both Breadcrumb and Rapid Global support and which materially reduces the head contractor’s administrative load.

A contractor worker counts as a billable unit only while engaged. Ninety days with no active assignment and no monitored credential stops the count, as already settled.

### Blocking, overrides and offboarding

A non-compliant assignment is refused at creation with a specific reason and a fix action, not created and flagged. An override requires a typed reason of at least fifteen characters, expires at the end of the shift, notifies the WHS officer and the overrider’s manager, and appears in the officer pack as both a count and a list.

Deletion of any person who appears on an issued record is refused, not warned about. Offboarding is a logged checklist. The blocks that must fire are: last owner of something, open approvals, separation of duties on a forced reassignment, sole holder of a required clearance, and a pending merge.

Closing a workplace is its own workflow, not a status change. Reassign or offboard its people, transfer open actions, keep open regulator submissions completable after the unit stops being billed, then release the unit. This is the most common shrink event in retail and hospitality.

## 13. Change propagation and impact preview

This is the least-documented capability in the category and the clearest place to be better than the incumbents. No vendor reviewed publishes what happens to workers already on site when a SWMS, an induction or a requirement changes mid-shift. HammerTech documents only that expired workers cannot sign in until they complete the updated orientation.

### Material or minor, chosen by a human

Every publish of a requirement profile, induction, SWMS or safe work procedure is classified by the publisher at the moment of publishing. There is no default and no remembered setting.

| Classification | Meaning | Effect |
| --- | --- | --- |
| Material | The change affects what a worker must know or do | Re-acknowledgement required |
| Minor | Typographical, formatting or administrative | Notify only, no re-acknowledgement |

If the publisher cannot decide, the publish does not proceed. A forced choice is the point.

### Change impact preview

Before publishing, show the publisher exactly what the change will do. Modelled on the billing impact preview already settled, with one endpoint called from everywhere.

- How many workers must re-acknowledge
- Across how many workplaces
- How many of those workers are on site right now
- How many assignments will move to `on_hold` when the grace period expires
- Which named supervisors will be notified

### What happens to each population

| Population | Behaviour |
| --- | --- |
| On site now | Prompted within the shift, and at next sign-in. A configurable grace period applies, defaulting to the end of the current shift |
| Assigned, not on site | Prompted at next sign-in. Assignment moves to `on_hold` if the grace period expires first |
| Future assignments | Blocked at creation until the new version is acknowledged |
| Already signed the old version | The sign-on stays attached to the version signed. It is never retrospectively voided or rewritten |

The last row is why the immutable issued record model matters. A worker who signed version 3 signed version 3, permanently. The amendment model records that version 4 now applies and that they have not yet acknowledged it. Nothing is rewritten.

### Separation of duties on publishing

The author of a revision cannot approve it. The approver cannot be the same person who raised the change request. This extends the rule already settled for corrective actions, incident closures, credential verification and regulator submissions.

### Versioning requirement profiles

A requirement profile is versioned with an `effective_from` date. Clearance is always evaluated against the version in force at the time of the assignment or the sign-in, never against the latest. A workplace that ran under an older profile keeps its evidence valid under that profile, which is the same principle already settled for aged care standards categories and for transport accreditation schemes.

## 14. Notification engine

Build this as an exception and escalation engine, not an attendance feed. No mainstream Australian WHS product exposes a clean per-role, per-event, per-channel notification matrix to its customers. HammerTech’s published table shows most notifications are email only, several cannot be turned off at all, and the Site Sign-Ins notification is a workflow that must be configured by a HammerTech staff member through distribution groups. A self-serve, role-based, escalate-only-if-nobody-acted engine is the clearest competitive opening found in either research round.

Alert fatigue is a documented safety hazard, not a user experience complaint. Clinical research finds that between 72 and 99 per cent of clinical alarms are false, and alarm hazards have been on the ECRI top ten health technology hazards list since 2008. An engine that pages people about routine sign-ins will be muted within a fortnight, and then it will miss the one that mattered.

### Five severity tiers

Severity drives the channel. Role subscription drives the recipient. Project scope drives which instance of the role.

| Tier | Name | Default channel | Can a user mute it |
| --- | --- | --- | --- |
| 1 | Life safety | Push with critical sound, SMS fallback | Never, at any level |
| 2 | Compliance exception | Push plus inbox | Lower the channel, not unsubscribe |
| 3 | Hygiene | Digest | Yes |
| 4 | Informational | Inbox, daily digest | Yes |
| 5 | Governance | Scheduled pack | Not applicable |

### Event catalogue

| Event | Tier | Default recipients | Channel | Escalation |
| --- | --- | --- | --- | --- |
| Evacuation or roll-call started | 1 | Everyone signed in, wardens, site manager | Push with critical sound, SMS fallback, site display screens | Unaccounted-for list to wardens every 2 minutes until resolved |
| Duress, or a missed lone worker check-in | 1 | Nominated responder chain | Push, SMS, voice call | Claim-or-escalate ladder, then the monitoring partner |
| Serious incident reported on site | 1 | Site manager, WHS manager | Push plus SMS to site manager, email to WHS | If notifiable, a regulator notification task with a jurisdiction timer |
| Sign-in blocked: not cleared, expired licence, no induction | 2 | Site supervisor for that workplace, subcontractor company admin | Push plus inbox | SMS to site manager if unacknowledged after 15 minutes during operating hours |
| Override used to admit a blocked person | 2 | WHS officer and the overrider’s manager, never the overrider | Inbox plus daily digest, push where site policy marks it critical | Appears in the officer pack as a count and a list |
| Sign-in during a shutdown or permit lockout | 2 | Site manager, permit issuer | Push plus SMS | Operations manager after 10 minutes |
| Hours or fatigue limit approaching or exceeded | 2 | Worker first, then the roster owner | Push to worker at threshold minus one hour, inbox to roster owner | Blocks the next sign-in where policy says so |
| Credential expired today, now blocking | 2 | Worker, subcontractor admin, supervisor | Push plus inbox | None |
| Material change published to a safety document | 2 | Affected supervisors | Inbox plus push to workers who must re-acknowledge | Assignment moves to on hold at grace expiry |
| Unusual sign-in: after hours, outside roster, weekend | 3, or 1 for a lone or remote worker | Supervisor | Digest, push only where linked to lone work | Lone worker rules apply |
| Failure to sign out, still on site after cutoff | 3, or 1 in lone or high-hazard contexts | Supervisor | Next-morning digest, real-time for lone, confined space or cold store | Welfare check task, never an auto sign-out |
| First sign-in of a worker to a workplace | 4 | Site supervisor | Inbox and daily digest | None |
| Visitor or delivery arriving | 4 | Named host only | Push to host | Reception if the host does not acknowledge in 5 minutes |
| Credential expiring | 4 | Worker, subcontractor admin | Push and email at 180, 90, 30, 14, 3 days | Becomes tier 2 on the day it blocks |
| Aggregate attendance, exceptions, overrides, closures | 5 | Officers, executives, client or principal | Monthly due diligence pack, quarterly board pack | None |

HR does not receive site attendance events by default. HR needs hours and fatigue data through a payroll integration, not alerts. The client or principal receives governance-tier summaries and tier 1 incidents affecting their premises only, set per engagement in the contract terms.

### Six rules that prevent fatigue

1. **Tiers the customer cannot flatten.** Tier 1 cannot be muted. Tiers 3 and 4 default to digest. This mirrors PagerDuty’s published rule that high urgency escalates if unacknowledged and low urgency cannot escalate at all.
2. **Claim or escalate.** Every tier 2 alert is claimable. The escalation step fires only if it is unclaimed after the timer. Claiming tells everyone else who is handling it.
3. **Quiet hours follow the site’s operating hours, not the user’s.** Tier 2 events outside operating hours are held and re-raised at the start of the next shift unless the site is staffed. In NSW this also aligns with section 16 of the Workplace Surveillance Act, which bars surveillance while an employee is not at work.
4. **Subscribe by role, inherit by scope.** A site manager subscription applies to whichever workplaces that person manages. Nobody subscribes project by project. HammerTech’s per-project tick box is exactly what breaks at 200 concurrent projects.
5. **Deduplicate.** One blocked worker trying three times at a turnstile is one alert.
6. **Publish a noise budget.** Show each tenant monthly what share of their alerts were acted on, with suggested demotions for the noisy ones. Treat eighty per cent actionable as a working target, not a standard.

### Configuration, at three levels

| Level | Sets | Who can change it |
| --- | --- | --- |
| Tenant policy | The event catalogue in use, tier assignments, minimum channels, who may override | Tenant admin |
| Workplace override | Operating hours, lone work flag, extra recipients, client recipients, which events are critical here | Project admin |
| User preference | Channel choice within the floor the policy sets, digest delivery time, language | The user |

A user may lower tiers 3 and 4. A user may never mute tier 1 and may never unsubscribe from a role they currently hold. All of this is self-serve tenant data. Nothing requires a SafeBase staff member to configure it, which is the explicit point of difference against HammerTech.

### Channels

SMS is tier 1 and tier 2 escalations only. It costs money per message and it is the only channel that reaches a worker with no app. Push covers tier 1 and 2 to the responsible person plus worker reminders. The in-app inbox receives everything and is the system of record for who was told what and when. Email digests carry tiers 3 and 4, once daily per role per tenant. Teams and Slack carry tier 2 and 4 to project channels but are never the only route for tier 1. Site display screens carry headcount, evacuation status and bulletins.

### Officers are a special case

Section 27(5) of the WHS Act requires officers to acquire and keep up to date WHS knowledge, understand the operations and their hazards, ensure appropriate resources and processes, ensure processes for receiving and responding to incident information, ensure compliance processes, and verify the provision and use of those resources and processes. The duty is personal and non-delegable.

A stream of sign-in notifications does not help an officer discharge any of that. Build an officer pack mapped to the six elements instead, covering exception trends, override counts, overdue corrective actions, incidents and notifiable events, and evidence of verification. Section 21 adds the verification sampling feature that makes element (f) real.

## 15. Offline-first architecture and sync

Offline is the normal case, not the edge case. Basements, tunnels, regional depots, rural client homes and cold stores all have no signal, and a worker who cannot sign in because the lift lobby has no bars will stop using the product.

### What is cached on the device

| Data | Window | Notes |
| --- | --- | --- |
| The worker’s own assignments | 14 days ahead, 7 days behind | Covers a roster cycle plus a look back |
| For each assigned workplace: emergency info, contacts, muster points, evacuation map | Always | This is the data most needed when the network is worst |
| Current induction and SWMS versions for assigned activities | Always | With the version number visible |
| Site bulletins and notices | Current only |  |
| The worker’s own credentials and passport card | Always | Rendered with no network |
| The capability payload | Last response | Drives the shell offline |

Transport is the exception that proves the rule: Hubfleet keeps 28 days of records on the device for electronic work diary purposes. Where the transport pack is active, extend the window to 28 days.

### The outbox

All writes go to an outbox of commands with idempotency keys, which is already settled. Three additions specific to this brief.

Never use last-write-wins for compliance records. Sync engines commonly default to per-field last-write-wins, which is acceptable for a draft note and wrong for an issued record. An issued record is immutable, so a conflict becomes an amendment. Sign-in events are append-only, so they never conflict at all.

An offline sign-in is captured as `provisional: true`, with the age of the requirement snapshot recorded and shown. Clearance is evaluated against the cached snapshot at the moment of capture, and re-evaluated at sync. Where the snapshot was stale and the person should have been blocked, the sync produces an exception notification rather than retrospectively deleting the presence record.

Entitlement is rechecked at sync, not at capture, as already settled. An offline write arriving after expiry is rejected cleanly, kept as a local draft and never silently dropped.

### Lost or stolen devices

Encrypt local storage. Set an offline authentication window of seven days without contact, after which the app requires a network sign-in. Support remote wipe on next contact. In the care pack, purge cached participant data at the end of each visit, because a care worker’s phone should not carry a list of vulnerable people’s addresses and risks after the shift ends.

### Drafts

Never expire a session while there is unsaved input. Persist drafts locally on every keystroke. The Brevity reviewer complaint about being auto-logged out halfway through writing progress notes is the exact failure to design against.

## 16. Identity and authentication for workers without email

Most workers never log in, and the ones who do often have no corporate email. Rapid Global requires a MyRapid email and password, which is a real barrier. HammerTech lets workers complete orientations without an account, which is better, but falls back to a date-of-birth search at the gate, which is weak authentication and conflicts with the prohibition on shared or supervised logins.

### Order of preference

1. **SMS one-time code to bind a phone**, then a passkey or device biometric unlock for subsequent opens. The biometric unlocks the device, it is not a stored biometric credential.
2. **Per-person PIN on a registered site device.** The settled answer for workers with no email and no smartphone. Hubfleet’s device PIN set on first login, allowing offline use without server authentication, is the working precedent.
3. **QR device enrolment by a supervisor**, where the supervisor’s own authenticated session issues an enrolment code to a specific person, which that person completes.
4. **No account at all.** A worker record with a QR identity code printed on a card or a hard hat sticker, scanned by a kiosk. Simpel issues exactly this and it covers the worker who will never install anything.

Email and password is not on this list as a primary route.

### Rules

A PIN is per person, never per device and never per crew. A device holds many people’s PINs; a PIN never covers many people.

A PIN is never a date of birth, and the enrolment flow rejects one.

Invitation expiry is role-dependent, as already settled: 72 hours for owner, admin and billing roles, 14 days for worker and contractor roles. A 72-hour link sent to a construction worker on a Friday is dead by Monday.

SafeBase never asks for a password in a chat, a message or an email body, and never stores a credential the worker typed anywhere other than the authentication store.

## 17. Server-driven navigation and the capability payload

It is already settled that navigation renders from the server capability response rather than a static list, and that the entitlement payload is the same object the navigation renders from, so there is no second list to fall out of step. This section extends that one payload to the mobile app rather than inventing a parallel one.

### Extensions to the existing payload

```
{
  "tabs": [
    { "id": "today", "label_key": "nav.today", "icon": "home", "badge": "blocking_items" },
    { "id": "my_work", "label_key": "nav.my_work", "icon": "list", "badge": "new_assignments" },
    { "id": "report", "label_key": "nav.report", "icon": "alert", "style": "raised_centre" },
    { "id": "me", "label_key": "nav.me", "icon": "person", "badge": "expiring_credentials" }
  ],
  "home_cards": [
    { "type": "context", "priority": 1 },
    { "type": "primary_action", "priority": 2 },
    { "type": "before_you_start", "priority": 3, "hide_when_empty": true }
  ],
  "vocabulary": { "workplace": "Site", "work_item": "Job", "sign_in": "Sign in to site" },
  "actions": {
    "assignment.cleared": ["sign_in", "navigate", "call_supervisor"],
    "assignment.blocked": ["view_reason", "fix_now", "call_supervisor"]
  },
  "features": { "geofence_prompt": false, "geofence_blocked_reason": "surveillance_notice_pending" }
}
```

### Rules

The payload is cached and the shell renders from the cached copy offline. A worker with no signal still gets the right tabs and the right words.

A feature switched off by entitlement, by industry pack or by a legal gate is absent from the payload, not greyed out in the client. The geofence example above is the pattern: the feature is off and the reason is named, so support can answer the question without reading code.

The known blocker that industry gating leaks in the user interface, where the API correctly returns 403 but the sidebar does not know, is fixed by this payload being the single source. Closing that blocker on web and mobile in the same change is a release gate.

Search scope is enforced before returning titles, counts or suggestions, as already settled. A count or a greyed title still discloses that a record exists.

## 18. Accessibility and frontline UX standards

These are build requirements with numbers, not aspirations. They exist because the user is wearing gloves, standing in the sun, holding a torch, on a cracked low-end Android, with a trade qualification and possibly limited written English.

### Touch targets

| Element | Minimum | Basis |
| --- | --- | --- |
| Any interactive element | 48 dp | Material Design minimum. WCAG 2.2 success criterion 2.5.8 sets 24 by 24 CSS pixels as the AA floor, which is too small for this context |
| Primary field actions | 64 dp tall, full width | Gloved use |
| Sign in, Report, emergency | \~80 dp | Research on touch screen performance found users without motor control disabilities plateaued at a 20 mm button, while users with motor control disabilities kept improving to 30 mm |

There is no published dataset giving a definitive glove target size. These numbers are a defensible floor, not a proven optimum.

### Contrast and signalling

WCAG AA at 4.5:1 is the legal floor and is already met by the design system, which verifies every text token by script. For the worker app, design body text and status colours to AAA at 7:1 because of outdoor glare.

No state is ever signalled by colour alone. Cleared, on hold and blocked each carry an icon and a word. This also matches the settled rule that completion is never conveyed by movement alone.

### Language, literacy and CALD workers

WHS law requires information to be given in a way that is readily understandable, and Safe Work Australia’s guidance on migrant and multicultural workers advises finding out how workers prefer to communicate. The model code of practice on consultation calls for culturally appropriate approaches and translation.

Build: icon plus short word labels, a per-user language setting carried in the capability payload, translated templates rather than machine translation of issued records, audio playback of SWMS key controls, and photo-first incident capture with voice-to-text. ShiftCare already ships voice progress notes, so this is proven in the Australian care market.

### Designing for the fortnightly user

One obvious next action on Today. Deep links from SMS and push straight into the task. No reliance on remembered navigation. No feature that requires knowing where something lives.

### Device reality

Test on a low-end Android at the bottom of the supported range, not only on current iPhones. ServiceM8’s full app is iPhone and iPad only with a cut-down Lite app on Android, which is a gap in a market where a large share of tradies and care workers are on budget Android handsets. SafeBase ships one app with the same capability on both.

### Accessibility standards to meet

WCAG 2.2 level AA as the floor, with the specific uplifts above. Apple Human Interface Guidelines and Material Design 3 for platform conventions. EN 301 549 where a government or large enterprise buyer asks for it in procurement.

## 19. Privacy, surveillance notice and legal gates

None of this is legal advice and all of it should go past counsel before launch. It is written as product requirements because the gates have to live in code, not in a help article.

### The surveillance notice gate

The NSW Workplace Surveillance Act 2005 requires written notice at least 14 days before surveillance starts, stating the kind of surveillance (camera, computer or tracking), how and when it will be carried out, and whether it is continuous or intermittent. Notice by email counts as notice in writing. Section 16 bars surveillance using a work surveillance device while the employee is not at work. Section 8 makes clear that a WHS Act requirement does not limit the operation of that Act, so a safety justification does not displace the notice obligation.

The ACT Workplace Privacy Act 2011 requires notice at least 14 days before surveillance starts, or within a lesser period the worker agrees to, and the notice must state that the worker may consult the employer about the conduct of the surveillance.

Victoria has committed to new surveillance laws and in July 2026 promised the toughest workplace surveillance laws in the country, including a legitimate purpose requirement and a restriction on collecting biometric data where a less intrusive option exists. The election outcome and any resulting bill were not confirmed in this research. Check before launch.

**Build this.** When a tenant enables geofence or GPS capture for a NSW or ACT workplace, SafeBase drafts the notice from the workplace record, records each worker’s receipt, and holds the location feature off for that worker until 14 days have passed or that worker has agreed to a shorter period. The capability payload reports the feature as off with the reason `surveillance_notice_pending`. Collection stops outside the worker’s rostered hours.

Nobody in this market appears to gate location features on the notice. It is cheap to build, legally defensible, and it sells to the people who sign the contract.

A QR scan recording only that a person was at a place at a time is a weaker case for tracking surveillance than continuous GPS. The cautious position, and the one to build, is to give notice for any location capture.

### Biometrics

Do not build facial recognition as a sign-in method. In February 2026 the Administrative Review Tribunal found Bunnings could rely on a permitted general situation for facial recognition against serious retail crime, while upholding breaches of Australian Privacy Principles 1 and 5 on privacy policy and notification. That exception concerns crime prevention in publicly accessible spaces, not routine worker attendance. For attendance, biometrics would rely on consent, and consent is hard to make genuinely voluntary in an employment relationship.

### Privacy Act status

Tranche 1 is law. The statutory tort of serious invasion of privacy has applied since 10 June 2025, and automated decision-making transparency rules start 10 December 2026. Tranche 2 exists only as the exposure draft Privacy Amendment (Personal Data Protection) Bill 2026 released 31 August 2026, with consultation closed 18 September 2026. The draft does not remove the small business exemption or the employee records exemption.

The automated decision-making transparency rules matter directly here. A clearance block is an automated decision affecting a person’s ability to work. Record why each block occurred, in terms a person can read, and expose that reason to the worker. The product already does this for usability reasons; do it for compliance reasons as well, and say so in the privacy policy.

### Data residency

The live site’s FAQ already answers whether data is held in Australia, so a residency claim is published. Verify where the application, the backups, the logs and any AI inference actually run before launch. This is live now, not a pre-enterprise-conversation task.

### Other duties to track

The NSW Work Health and Safety Amendment (Digital Work Systems) Act 2026 was assented on 18 February 2026, but only items 7, 9 and 11 of Schedule 1 commenced on assent. The remainder is listed as not in force. Track commencement before relying on its monitoring duties.

Safe Work Australia has published model WHS Act amendments expanding incident notification to cover violent incidents exposing a person to a serious risk of psychological harm, notifiable extended absences and suicides. These apply as each jurisdiction enacts them, so the regulator notification workflow must be jurisdiction-aware from the start.

## 20. Industry packs

An industry pack is configuration, not code: a vocabulary map, a requirement profile template, a document pack, a notification policy, a set of quick-capture forms and a small number of pack-specific screens. The test for anything in a pack is whether a specialist vendor in that vertical offers it and the horizontal WHS products do not.

### Trades and construction

- Register-verified high risk work and white card checks at the moment of assignment, with the provenance shown on the sign-in screen. NSW first.
- SWMS change impact preview and in-shift re-acknowledgement, per section 13.
- SWMS sign-on recorded per worker, per activity, per day, which is how Simpel and the specialist tools treat it.
- Subcontractor supervisor role with team-scoped sign-in and team-scoped notifications.
- Permit to work with approval gating, so a permit must be approved before the gate clears for that activity.
- Plant and equipment register with inspection schedules and verifications of competency. HammerTech already has equipment inspections, so this is parity, not differentiation.
- Silica worker register notification support, given the registration obligation.

### Hospitality

- Venue chemical register seeded with cleaning chemicals and beer line glycol, with safety data sheets attached.
- Burns, cuts and slips quick-capture forms, because these are the actual injuries and a generic incident form gets abandoned.
- Role requirement profiles for responsible service of alcohol and food safety supervisor, checked against the roster so a shift cannot be filled by someone without the ticket.
- Young and casual worker settings that raise supervision requirements and shorten induction to under ten minutes on a phone.
- Lone close check-in at the end of trading, driven by the venue’s trading hours.
- Customer aggression reporting, which matters because Victoria’s Occupational Health and Safety (Psychological Health) Regulations 2025 cover aggression as a psychosocial hazard and the model notification amendments cover violent incidents risking psychological harm.

### Transport and logistics

- Integrate with NHVR-approved electronic work diaries rather than building one. The approval is a regulated approval, not a feature, and the decision to integrate and partner is already settled. Confirm the current approved register before building adapters.
- Pull fatigue status from the diary into clearance, so a driver over hours cannot be assigned. This is the single highest-value integration in the pack.
- Pre-start checks per vehicle class, with the vehicle as the workplace object.
- Chain of responsibility party map per consignment type, with an evidence pack per party. This is the paperwork operators actually fear and the horizontal products do not produce it.
- Fitness for duty declaration at shift start, with the outcome recorded and the reason never stored.
- Heavy vehicle accreditation readiness, which is the real opening: entry to the scheme requires an audited safety management system against the Safety Management System Standard 2026, every accredited operator needs one, and it needs no regulator approval to sell.

### Healthcare, aged care, community care and disability

- Worker screening as a hard data-layer requirement. The NDIS Practice Standards (Worker Screening) Rules require a registered provider to allow a worker into a risk assessed role only if the worker has a clearance. Aged care guidance requires a police certificate less than three years old or an NDIS clearance, as a condition of registration.
- A re-check task driven by the screening portal’s status-change notifications, since there is no API.
- Need-to-know acknowledgement that actually blocks the start of a visit. No vendor documents a mandatory read-and-acknowledge step that reliably blocks, and the review evidence shows workers missing client alerts. This is a real gap worth owning.
- Participant-level risk, behaviours and home hazards shown to the assigned worker only, for the duration of the visit, then purged from the device.
- Lone visit check-in with an escalation ladder, activated by the worker per visit for privacy, in the manner of the lone worker platforms.
- Location change at sign-out, so a worker who transports a client and signs out elsewhere is not stuck. This is a specific, repeated complaint in Australian care app reviews.
- Occupational violence reporting aligned to the regulator guidance for residential aged, disability and youth care.
- Clinician registration verified against the AHPRA public register by a person, recorded with checker and date. No scrapers.

### Retail

- Occupational violence and aggression workflow: one-tap report, automatic post-incident support task, and pattern detection by store, day and time. The SDA’s 2025 customer abuse reporting found 88 per cent of surveyed workers had experienced verbal abuse in the past twelve months and 25 per cent physical violence, so this is the dominant hazard, not a side issue.
- Lone close and lone open check-ins driven by trading hours.
- Ladder and manual handling registers per store.
- Cash handling procedure acknowledgement.
- Evidence packs supporting barring orders or workplace protection orders where a state has them. South Australia’s scheme started 4 May 2026 with bans up to 12 months, and South Australia and the ACT are reported as the only jurisdictions to have implemented them. Verify the current position per state before publishing anything customer-facing.
- Store closure as a workflow, since closing a store is the most common shrink event in this segment.

## 21. Gap closers and differentiators

### The five things nobody else is doing

These are the defensible differences found across both research rounds. Each is practical to build and each answers a question a buyer actually asks.

1. **Surveillance-notice-aware location features.** No product in this market gates geofencing on the statutory notice. Cheap to build, legally defensible, and it sells to HR and legal rather than only to the safety manager.
2. **Verification provenance and risk-weighted clearance.** Every credential shows how it was verified. Tenants can require a register check or cryptographic verification for high risk classes. Competitors store a photo and call it verified.
3. **Change impact preview with in-shift re-acknowledgement.** The least-documented capability in the category, and the one that makes the immutable issued record model pay off.
4. **Officer verification sampling.** A monthly random sample of records, one SWMS, one closed action, one induction, that the officer personally reviews and signs. This creates evidence for section 27(5)(f), which reporting alone does not. No competitor offers it.
5. **Notification noise budget.** A monthly report per tenant showing what share of alerts were acted on, with suggested demotions. It turns the fatigue problem into a managed number.

All five are concrete, none of them is an AI claim. Agentic AI moved into production across this category through 2025 and 2026 and is no longer a differentiator. The claim that works is correctness for your industry on day one, with no implementation project and no consultant.

### Capability gaps to close for parity

These are not differentiators. They are what a buyer comparing against a Tier 2 product will ask about, and a missing one loses the deal.

| Capability | Status | Priority |
| --- | --- | --- |
| Emergency roll-call with warden views and drill reports | Build. SignOnSite already emails evacuation reports | High, pairs with sign-in |
| Officer due diligence pack mapped to section 27(5)(a) to (f) | Build | High |
| Regulator notification workflow with jurisdiction timers, covering the new psychological harm and violence categories | Build | High |
| Psychosocial risk with survey instruments, consultation records and control evidence | Build. The strongest regulatory wedge, and incumbents serve it thinly because it needs instruments rather than another register | High |
| Consultation and HSR workflows: work group records, elections, issue resolution | Build | Medium |
| Plant and equipment register with inspection schedules | Build, parity with HammerTech | Medium |
| Hazardous chemicals register with safety data sheets | Build, parity with HammerTech | Medium |
| Injury management and return to work handoff, injury detail restricted | Build, restricted visibility | Medium |
| Audit and inspection scheduling with corrective action close-out | Build | Medium |
| Incident investigation method support, ICAM and five whys | Build | Medium |
| Lead indicator analytics from data already held: block rates, override rates, re-acknowledgement lag, action close-out ageing | Build. This costs almost nothing because the data exists | High value, low cost |
| Fatigue management | Transport pack | High in transport |
| Lone worker | Care and retail packs | High in those packs |
| Heat stress and environmental monitoring | Later | Low |
| Training matrix with competency gap analysis | Build | Medium |

### Scope discipline, unchanged

Environment and emissions, quality and non-conformance, enterprise risk and visitor management beyond site sign-in are how Tier 2 vendors justify enterprise pricing. They add surface area no small or medium buyer pays for. Stay out, as already settled.

## 22. Build order

Six phases. Each phase ships something a customer can use. Do not start a phase before the one before it passes its gates.

One thing comes before all of it. The known blocker that AI document generation times out at 35 to 60 seconds, returns 503, and still saves a document whose body is an error message, is unresolved and nothing in this brief should ship ahead of it. A product that saves an error message as a safety document is worse than one that saves nothing.

### Phase 0, prerequisites

- Fix the AI document generation timeout and the error-body save.
- Fix the industry gating leak so the sidebar renders from the capability payload. This is also the foundation for the mobile shell.
- Fix the compliance score showing 75 on an empty account. Empty states show an em rule until at least three inputs exist.
- **Correct the published credential alert ladder from 90, 30 and 7 days to 180, 90, 30, 14 and 3**, in the catalogue feature string and the home page promise block, and move the ladder into catalogue configuration rather than code constants. Section 10 has the detail. This is in Phase 0 because it is a live published claim that the product cannot meet, not because it is hard.
- **Present Essential as a single-location plan in retail and hospitality.** Settled on 28 December, confirmed on 29 December as not yet shipped. The pricing page still advertises “then A$299 a store” and “then A$449 a venue” on the Essential card and still computes a multi-unit Essential price: A$1,066 at four stores and A$1,576 at four venues, against A$907 and A$1,217 on Professional. Keep the per-unit rate in the catalogue so enforcement and the ladder stay monotonic, and stop rendering it in these two segments. In its place the Essential card shows a line pointing to the tier that actually fits, “More than one location? Professional from A$389” in retail and “from A$479” in hospitality, read from the live catalogue rather than hardcoded. The quote engine must not return a multi-unit Essential figure in either segment. Aged care is explicitly excluded from this change: Essential is genuinely cheapest to 48 beds there, so its A$39 per bed covers a real band and stays visible.

### Phase 1, the spine

- `Person`, `WorkerRecord`, `UserAccount`, `EngagementLink`.
- `Workplace`, `Engagement`, `Zone`, `WorkItem`, `ShiftWindow`.
- `Assignment` with computed `clearance_state` and reasons.
- `RequirementProfile` with versioning.
- The capability payload extended with tabs, home cards, vocabulary and actions.
- The four-tab mobile shell rendering from it, with vocabulary packs for all five industries.

### Phase 2, the worker experience

- Today screen, with every card in section 6.
- My work list and workplace detail, offline.
- Worker profile and passport card, offline.
- Credential upload with provenance, human-attested verification, and the 180 to 3 day expiry ladder.
- Offline cache and outbox with idempotency keys.
- QR sign-in and sign-out, with presence and authorisation separated and gate checks running.
- Manual tap-in with typed reason.

### Phase 3, the business side

- Workplace templates and cloning, with the ten-minute target.
- Requirement profile editor, matrix by workplace type, role, activity and zone.
- Subcontractor company invite and prequalification, subcontractor admin and subcontractor supervisor roles.
- Bulk assignment with dry run.
- Change impact preview, material or minor classification, in-shift re-acknowledgement.
- Project-scoped role templates and delegation.

### Phase 4, the notification engine

- Event catalogue with the five tiers.
- Role-based subscription with scope inheritance.
- Claim or escalate, with timers.
- Quiet hours tied to site operating hours.
- Channels: push, inbox, SMS, email digest.
- Three-level configuration, fully self-serve.
- Noise budget report.

### Phase 5, site devices and the harder sign-in modes

- Site device mode with per-person PIN.
- Kiosk scanning the worker’s own QR, issued on card or sticker.
- Visitor and delivery sign-in with the printed static QR.
- Emergency roll-call and evacuation, with warden views.

### Phase 6, verification, location and industry depth

- Surveillance notice generator for NSW and ACT. This must ship before any geofence feature.
- Geofence near-site prompts, gated on the notice.
- NSW register verification adapter, behind an interface other states can implement.
- Officer due diligence pack and verification sampling.
- Industry packs in order: care first, then retail, then transport, then hospitality, then construction depth. Care and retail go first because regulatory change is moving fastest there and the horizontal products are weakest. Transport leads the go-to-market sequence commercially, but the heavy vehicle accreditation work sits mostly on the web side and does not block the mobile app.
- ISO 18013-5 mobile driver licence intake at the site device.

## 23. Release gates

Twenty-two blocking tests, consistent with the settled position that sixty-six blocking tests makes the gate the project. Everything else is a good test that runs post-launch.

1. A blocked worker who scans at the gate appears on the evacuation register within 5 seconds.
2. No code path writes a sign-out event that the worker did not perform.
3. An override cannot be created without a typed reason of at least 15 characters, and the overrider does not appear in its notification recipients.
4. A SWMS publish cannot complete without a material or minor classification.
5. A material change shows an accurate impact preview, verified against a seeded dataset of 500 workers across 12 workplaces.
6. A worker who signed version 3 still shows as having signed version 3 after version 4 publishes.
7. The mobile tab bar, home cards and vocabulary come only from the capability payload. A grep finds no static navigation list and no hard-coded industry noun in the client.
8. Industry gating does not leak: a healthcare tenant sees no construction document in the sidebar, in search counts, or in the mobile shell.
9. An offline sign-in syncs as provisional with its snapshot age, and a stale-snapshot block produces an exception rather than deleting the presence record.
10. The outbox never loses a write across airplane mode, force quit and reboot.
11. No session expires while a draft has unsaved input.
12. Geofence and GPS capture are off for every NSW and ACT workplace until the notice gate clears, verified by attempting to enable them.
13. No field anywhere stores a medical condition, diagnosis, criminal history detail, union membership or biometric template.
14. A credential never displays the unqualified word Verified unless its provenance is cryptographic.
15. A tier 1 notification cannot be muted by any user at any configuration level.
16. A routine sign-in generates no push to anybody.
17. A tier 2 alert that is claimed does not escalate; the same alert unclaimed does escalate on its timer.
18. Notification configuration is completable by a tenant admin with no SafeBase staff involvement.
19. Every interactive element meets 48 dp, and the sign-in, report and emergency actions meet roughly 80 dp, verified by automated layout test.
20. The full worker flow, open app to signed in, completes on the lowest supported Android device with no network, from cold start, in under 20 seconds.
21. The credential alert ladder reads 180, 90, 30, 14 and 3 days in the product, in the catalogue feature string across all seven segments, and on every public surface, and a grep finds no occurrence of a 90, 30 and 7 day ladder and no ladder constant outside the catalogue.
22. No surface quotes a dominated plan. In retail and hospitality the Essential card shows no per-unit rate and no multi-unit total, the quote engine returns no multi-unit Essential figure, and the pointer line to the next tier reads its price from the live catalogue. Aged care still shows its per-bed rate. Asserted either side of every published crossover.

## 24. Out of scope and what not to build

| Do not build | Why | Do instead |
| --- | --- | --- |
| An electronic work diary | It is a regulated NHVR approval, not a feature. Twelve systems hold one. It is a commodity at roughly A$14 to A$19 a driver and nobody changes platform for it | Integrate with the operator’s approved diary, partner for a bundled option |
| Facial recognition sign-in | Consent is not genuinely voluntary in employment, and the Bunnings exception is about retail crime, not attendance | QR, kiosk scan, and per-person PIN |
| Automatic silent sign-in and sign-out | The most complained-about feature in the category, and it fabricates records | Near-site prompt, after the surveillance notice gate |
| A separate app per industry | Fragments the experience and multiplies maintenance. Rapid Global’s five apps are the anti-pattern | One shell, vocabulary packs |
| Date-of-birth or shared-code sign-in | Weak authentication, prohibited by the shared login rule | Per-person PIN |
| Environment and emissions, quality and non-conformance, enterprise risk | Tier 2 surface area no SME buyer pays for | Stay out, as settled |
| An AHPRA scraper | Terms of use and reliability risk | Human check against the public register, recorded |
| A PWA as the worker app | Cannot do reliable background geofencing or robust iOS offline storage | React Native with Expo. Keep a web route only for the no-app induction and visitor QR link, which is what Breadcrumb and HammerTech do |
| Nationally recognised training claims for Academy modules | They are not accredited units | Label accurately, partner with a registered training organisation |

### Stack recommendation

React Native with Expo development builds. It has mature SQLite sync options, background location, camera, NFC and secure storage, and it shares TypeScript with the web front end. Flutter is equally capable but splits the language. No public statement was found of what Breadcrumb, HammerTech or Simpel ship on, so this is a reasoned choice, not an industry-standard one.

## 25. Open decisions

These need Antony’s call before the phase they sit in. None of them blocks Phase 0 or Phase 1.

| Decision | Options | Phase it blocks |
| --- | --- | --- |
| Does a worker see other workers’ names on a site, or only supervisors and wardens | Full attendance visibility helps crews coordinate. Restricted visibility is safer for privacy and for a head contractor hosting several subcontractors | Phase 2 |
| Default grace period for a material change affecting on-site workers | End of current shift, or a fixed number of hours, or immediate | Phase 3 |
| Whether a client or principal can see worker names, or only counts and exception summaries | Named is useful for the client, risky for the subcontractor relationship | Phase 3 |
| Who pays for SMS, and the per-tenant monthly cap before tier 2 escalations fall back to push only | SMS is the only channel reaching a worker with no app, and it is a real cost | Phase 4 |
| Whether the free auditor, regulator and client viewer roles receive governance packs by default, or on request | Free roles are settled; their notification default is not | Phase 4 |
| Whether SafeBase operates a monitoring partner for lone worker duress, or self-monitoring only | A 24/7 monitored option is what the specialist platforms sell. It is an operating commitment, not a feature | Phase 6, care and retail packs |
| The SafeBase name clash with MXM Institute’s product | Trademark search, then keep, differentiate or change | Before launch, not before build |

### Carried from the earlier brief, still open

These sit in the billing and pricing brief, not this one, but they are listed so nothing falls between the two documents: annual term proration for mid-term additions, whether a mid-term decrease credits or waits, the cancellation and refund position, the capped surge allowance in construction, the login allowance per store or venue, a dormant state for seasonal closures, and the retention window after trial expiry.

## 26. Verification record

This section is the check on the brief itself: what from both research rounds landed where, what was deliberately left out, and what is not reliable enough to build on yet. Read it before treating the brief as complete.

### Coverage of round one

| Round one finding | Where it landed | Complete |
| --- | --- | --- |
| Product teardowns (Breadcrumb, Simpel, HammerTech, Rapid Global, ServiceM8, ShiftCare, Connecteam, electronic work diaries) | Woven into sections 5 to 11 as requirements, not as a vendor summary | Yes |
| Project and site object field inventory | Section 7 | Yes |
| Organisation to shift hierarchy, with sole trader suppression | Section 3 | Yes |
| Sign-in mechanics comparison across seven methods | Section 8 | Yes |
| Multi-industry vocabulary mapping | Section 4 | Yes |
| Touch targets, contrast, navigation limits, literacy, infrequent users, session handling | Section 18 | Yes |
| Three-layer identity, cross-tenant subcontractor model | Sections 3 and 12 | Yes |
| Authentication without email | Section 16 | Yes |
| Offline caching, outbox, conflict handling, lost device | Section 15 | Yes |
| Server-driven navigation payload | Section 17 | Yes |
| Stack trade-offs | Section 24 | Yes |
| Conflicts with settled decisions | Section 2 | Yes |

### Coverage of round two

| Round two finding | Where it landed | Complete |
| --- | --- | --- |
| Notification behaviour of HammerTech, Breadcrumb, Rapid Global, SHEQSY, PagerDuty | Section 14 | Yes |
| Event catalogue, severity tiers, recipients, escalation | Section 14 | Yes |
| Alert fatigue evidence and the six prevention rules | Section 14 | Yes |
| Three-level notification configuration | Section 14 | Yes |
| Section 27 officer duties and the officer pack | Sections 14 and 21 | Yes |
| Project setup flow, mandatory fields, templates | Section 11 | Yes |
| Requirement profiles and change propagation | Sections 11 and 13 | Yes |
| Delegation and project-scoped roles | Section 11 | Yes |
| Non-construction setup flows | Section 11 | Yes |
| Worker profile field inventory and exclusions | Section 9 | Yes |
| Verification provenance and the Australian register reality | Section 10 | Yes |
| Surveillance notice law in NSW, ACT and Victoria | Section 19 | Yes |
| Privacy Act status and the Bunnings biometrics finding | Section 19 | Yes |
| Capability gaps versus world-class systems | Section 21 | Yes |
| Industry-specific features for all five industries | Section 20 | Yes |
| Innovation opportunities | Section 21 | Yes |
| Review of the live SafeBase site | Delivered 29 December, below | Yes |

### Review of the live site, 29 December 2026

Read in Chrome on 29 December 2026: the home page, the pricing page and the trades and construction industry page. This closes the hole left by round two, where the research tool could not fetch the preview.

**The site is in better shape than the research assumed, and it already sells the right thesis.** It leads on arriving configured and working within an hour rather than on AI, which is exactly the positioning the competitive research recommended. Claims sit beside real product screens. The honest limits are named in a section of their own. Every regulatory claim carries the date it was checked, which almost nobody in this market does. The competitor comparison names what Mitti, Donesafe, myosh and Safety Champion each do better, which is rare and worth keeping.

Three things from the 28 December build brief are already done: the Network tier is gone and the pricing page shows three tiers only; the crossover logic computes correctly and renders as published, with Essential at 42 workers shown as costing A$16 a month more than Professional, Professional best value to 112 workers, and Enterprise cheaper from 113; and the seven-segment catalogue is live with Essential starting prices of A$199 trades, A$169 retail, A$229 hospitality, A$279 transport, A$549 residential aged care, A$329 NDIS and home care, A$259 allied health.

#### Six problems to fix

| Problem | Where | Severity |
| --- | --- | --- |
| **The published alert ladder is 90, 30 and 7 days.** This brief and the decisions log require 180, 90, 30, 14 and 3, because AHPRA renewal, high risk work licences and five-year worker screening cannot be fixed inside 90 days. The site is publishing a promise narrower than the product needs to make | Home page promise block, Essential feature list | High. A published claim contradicts a settled decision |
| **The hero says SafeBase “stops uncleared workers starting”, but blocking starts at Professional.** Essential warns. The limit is stated honestly on the pricing page and the trades page, and not at the most prominent point on the site. The same overclaim appears in “It stops the job before it starts” | Home hero, Four Things section | High. It breaks the claim-beside-proof rule at the top of the page |
| **The twelve-platforms, four-publish-a-price claim is still unsourced.** It moved from the hero to the pricing page intro but still has no dated, linkable source | Pricing page intro | Medium. Remove it or source it |
| **Trial links still carry raw query parameters** rather than a server-validated quote ID, as flagged on 28 December | Every trial call to action | Medium |
| **Sentence case is breached systematically, not occasionally.** “Start 14 Day Free Trial”, “Four Things, Done Properly”, “Know Who Can Start Tomorrow.”, “Questions People Actually Ask”, “The Moment It Matters Is Never Convenient”, “Why Not One of the Others.”, “Obligations Named”, “The Eight Questions”, “Work Out Your Own Price” and most other section headings | Every page | Medium. One pass, every page |
| **Psychosocial risk is raised as an obligation and never answered.** The what-changed block tells the visitor psychosocial hazards are enforceable and regulators are enforcing, then names no SafeBase capability for it. The research calls this the strongest regulatory wedge in the market | Home page, every industry page | Medium. Either ship the capability or stop raising the obligation |

#### What this brief adds that the site does not yet mention

The entire worker experience is invisible. “Mobile app for workers” is one bullet in the Essential feature list, and “Site inductions by QR” appears only on the trades page. The worker-without-login model, the site device with a per-person PIN, the portable passport, presence recorded separately from authorisation, and the surveillance notice gate are all genuine differentiators that no competitor has, and none of them appears anywhere on the site.

That is the right order. Build them first, then sell them. But when the worker app ships, the site needs a worker-side story, not another feature bullet.

#### Verified 29 December: the corrected rates have shipped, the single-location presentation has not

Checked by switching the pricing page industry selector through retail, hospitality and residential aged care.

**The corrected per-unit rates are live and every agreed worked top reconciles exactly.**

| Segment | Essential | Professional | Enterprise | Agreed worked top | Page computes |
| --- | --- | --- | --- | --- | --- |
| Retail | A$169, 1 store, then A$299 | A$389, 2 stores, then A$259 | A$1,290, 6 stores, then A$199 | 120 stores A$23,976 | A$23,976 |
| Hospitality | A$229, 1 venue, then A$449 | A$479, 2 venues, then A$369 | A$1,590, 6 venues, then A$329 | 40 venues A$12,776 | A$12,776 |
| Residential aged care | A$549, 40 beds, then A$39 | A$899, 50 beds, then A$29 | A$2,190, 100 beds, then A$24 | 200 beds A$4,590 | A$4,590 |

The crossovers render correctly too: Professional best value to 5 stores and 5 venues, Enterprise cheaper from 6 of each, and for aged care Professional best value to 94 beds with Enterprise cheaper from 95. Those match the agreed boundaries. The price inversion is gone, and the page now warns against the dominated plan rather than badging it: at four stores it says Essential costs A$159 a month more than Professional with fewer features.

**The single-location presentation has not shipped.** The 28 December decision was that retail and hospitality Essential become one-unit plans, kept in the catalogue for enforcement but not advertised, showing “more than one location? Professional from A$389” in place of the per-unit rate. The page still advertises “then A$299 a store” and “then A$449 a venue” on Essential, and still computes a multi-unit Essential price: A$1,066 for four stores, A$1,576 for four venues. Both are prices nobody should ever be quoted. The warning line is doing the work the presentation change was meant to do.

Aged care is correctly left as it is. Essential is genuinely cheapest to 48 beds, so its A$39 per bed covers a real band and the rate stays visible, which is what the decision said.

The data residency claim is live in three places on the home page and in the pricing FAQ. Section 19 flags that where the application, backups, logs and AI inference actually run must be verified now, not before an enterprise conversation.

### Not verified, do not build a dependency without checking

| Claim | Source quality | Check before |
| --- | --- | --- |
| NSW is the only state with a licence verification API, and its free tier is five calls a minute | Secondary source | Phase 6 |
| The current list of NHVR-approved electronic work diary providers | Secondary sources, changes over time | Transport pack |
| AHPRA has no official API | Absence of evidence, not evidence of absence | Care pack |
| Victoria’s workplace surveillance legislation position after November 2026 | Pre-election commitment, outcome unconfirmed | Phase 6 |
| Commencement of the remaining NSW Digital Work Systems Act 2026 provisions | Only items 7, 9 and 11 commenced on assent | Phase 6 |
| Workplace protection order schemes beyond South Australia and the ACT | Industry body statement | Retail pack |
| Vendor performance claims, including induction time reductions and contractor compliance rates | Marketing | Never rely on these |

### Deliberately excluded

Pricing, entitlement, Stripe, the catalogue and the public marketing site stay with the 28 December brief. Environment, quality, enterprise risk and standalone visitor management stay out of scope entirely. No union or Fair Work Commission position on site sign-in apps was found in either round, so the brief takes no position on it; it is worth asking a customer with an enterprise agreement before the first large construction deployment.

### Known limits of this brief

Tap counts and screen flows attributed to competitors are reconstructed from help documentation, not measured in the products. The ten-minute workplace setup target and the eighty per cent alert actionability target are design targets with no published benchmark behind them. Every legal statement is a research summary and needs counsel before launch.
