# SafeBase: Implementation-Verified Capability Summary

Source of truth for the public website and industry marketing content.
Compiled December 2026 from the live codebase: backend `/app/backend` (FastAPI + MongoDB), web `/app/frontend` (React), mobile `/app/mobile` (Expo / React Native).

## Status Legend

| Tag | Meaning |
|---|---|
| **[Working]** | Built, wired from the interface to the database, and covered by automated or browser testing in at least one test iteration (Iter 100 to 107). |
| **[Built]** | The code exists from screen to database, but it was not exercised end to end in recent test iterations. Check it before quoting it as a headline claim. |
| **[Partial]** | Some of it exists, but the real-world integration or depth is limited. The limit is stated. |
| **[Not Available]** | Not in the product. Do not advertise it. |

Evidence references (files and API routes) are in brackets so each claim can be re-checked.

---

## 1. Platform Foundations

### 1.1 Industries and Pricing Segments
SafeBase runs five industry configurations, priced across seven segments. (`routes/capabilities.py` INDUSTRY_LABEL, `catalogue.py` SEGMENTS)

| Industry Configuration | Pricing Segment(s) | Billing Unit | Menu Group Name | Location Term |
|---|---|---|---|---|
| Trades and Construction | Trades | Worker | Site Work | Sites |
| Hospitality | Hospitality | Venue | Food Safety | Venues |
| Transport and Logistics | Transport | Active driver | Fleet and Fatigue | Depots and Facilities |
| Healthcare and Aged Care | Aged Care, NDIS, Allied Health | In-service bed / active participant / clinician | Care Quality | Facilities |
| Retail | Retail | Store | Store Operations | Stores |

**[Working]** Industry selection drives the menu, document types, credential types, regulator pipelines, dashboards, terminology and the document catalogue. Industries never see each other's specific modules. For example, Hospitality accounts cannot see trades-only SWMS, SSSP, CCEW, plumbing certificates or scaffold handovers (Iter 104).

**Not counted toward billing** (as shown to customers):
- Trades: a subcontracting company, applicants, invited people with no active engagement, archived records.
- Retail: a department, register, room or shift.
- Hospitality: a department, room or shift.
- Transport: dispatch-only staff, vehicles, archived drivers, the same driver at a second depot.
- Aged Care: occupancy, beds formally out of service.
- NDIS: enquiries, waitlists, closed cases.
- Allied Health: administrative staff.

### 1.2 Plans: Essential, Professional, Enterprise
Plans are enforced on the server. Navigation and the API share one registry, so a locked feature is hidden in the menu and also refused by the API with a 403 or 402. (`plan_gates.py`, `catalogue.py` CAPABILITIES, `routes/capabilities.py`)

**Prices: base A$ per month + GST, with included units and the rate per extra unit.** Annual = 10 × monthly.

| Segment | Essential | Professional | Enterprise |
|---|---|---|---|
| Trades (worker) | 199, 10 incl., +12 | 549, 40 incl., +9 | 1,199, 120 incl., +7 |
| Retail (store) | 169, 1 incl., +299 | 389, 2 incl., +259 | 1,290, 6 incl., +199 |
| Hospitality (venue) | 229, 1 incl., +449 | 479, 2 incl., +369 | 1,590, 6 incl., +329 |
| Transport (driver) | 279, 5 incl., +39 | 549, 12 incl., +36 | 1,299, 30 incl., +32 |
| Aged Care (bed) | 549, 40 incl., +39 | 899, 50 incl., +29 | 2,190, 100 incl., +24 |
| NDIS (participant) | 329, 15 incl., +16 | 749, 50 incl., +12 | 1,799, 150 incl., +9 |
| Allied (clinician) | 259, 10 incl., +19 | 579, 40 incl., +15 | 1,299, 100 incl., +11 |

**Trades site limits:**
- Essential: 1 site, hard cap. The API returns 402 when a second active site is added.
- Professional: 5 sites included, then A$59 per extra site.
- Enterprise: unlimited sites.

Retail and Hospitality are priced per location instead.

**Essential includes:**
- Document generation.
- Credential reminders at 180, 90, 30, 14 and 3 days.
- Incident register.
- Hazard register.
- Industry risk register.
- Worker mobile access.
- API.
- Data and document export.
- The notifiable-incident check, which runs on every plan (`FREE_PATHS`).

**Professional adds:**
- Credential-based assignment blocking.
- Regulator workflows with live clocks (`/api/regulator-pipeline`, `/api/regulator-cases`).
- Contractor self-registration (`/api/people/self-register`).
- Separation of duties on sign-off.
- Saved report widgets (`/api/dashboards`).
- Multi-site rollups and more than one site.

**Enterprise adds:**
- Board packs (`/api/gov/board-pack`).
- Custom dashboards and custom measures (`/api/custom-dash`, measure writes).
- Unlimited construction sites.
- Priority support.
- Audit log export (`/api/system-logs/export`).

**Single Sign-On is [Not Available].** It is listed in the plan registry, but SSO and SCIM are excluded from the build by owner decision. Remove it from public plan tables.

**Trial and access state** (`entitlements.py`):
- Trial accounts get full access.
- After the trial ends, the account becomes view-only.
- Non-owner access ends 30 days after the trial cutoff unless the owner extends that person.
- A plan change during an active subscription is scheduled for the next billing period.

**Billing:**
- **[Built]** Stripe checkout, invoices and payment method in Settings, Billing (`routes/stripe_billing.py`, `routes/billing.py`).
- **[Working]** Only the owner can change the plan. Administrators never see Billing (Iter 103).

> **Inconsistency to resolve before publishing:** `frontend/src/data/pricing.config.js` still describes a four-tier ladder per industry with user counts, for example "Up to 20 users", "Dedicated Account Manager" and "Custom SSO". The enforced model is the three plans above. The website should be rebuilt from `catalogue.py` (`GET /api/pricing` / `public_catalogue()`), not from the old config.

### 1.3 Roles and Permissions
**[Working]** Role groups (`policy.py`, `routes/policy_groups.py`, `data_isolation.py`):
- Owner.
- Administrator.
- Safety Manager.
- Site Manager.
- Supervisor.
- Worker.
- Billing Manager.
- Contractor, who works through a portal link.

Industry role names are applied in invitations and labels, for example Venue Manager or Store Manager.

**[Working] Multiple roles per person.** One person can hold several roles and switch between them with the role switcher, on web and mobile.

**[Working] Team limits per role.** Example message: "Billing Manager allows up to 2 people. 1 places are left."

| Capability | Owner | Admin | Safety Mgr | Site Mgr | Supervisor | Worker | Contractor |
|---|---|---|---|---|---|---|---|
| See all business records across the team (risks, analytics, documents, inductions) | Yes | Yes (no Billing) | Yes | Site scope | Site scope | Own records | Own company |
| See confidential incidents | Only if reporter or named investigator | Same | Same | Same | Same | Same | No |
| Public Incidents queue | Yes | Yes | Yes | Yes | Yes | **No** | No |
| Billing | Yes | **No** | No | No | No | No | No |
| Create projects | Yes | Yes | Yes | Yes | **No** | No | No |
| Close a completed project | Yes | Yes | Yes | Yes | No | No | No |
| Update job titles | Yes | Yes | Yes | No | No | No | No |
| Edit risk assessments | Per policy group | Per policy group | Yes | Per group | Per group | No | No |
| Form configuration | Yes | Yes | No | No | No | No | No |

**Other access rules:**
- **[Working] Workers can see everyone on their site by name.** They cannot see People, Risk Management or Settings, except My Details.
- **[Working] Site scope.** Policy groups restrict what each person can see to their assigned sites. Site policies allow per-site overrides, with a reason, and named site managers (`/dashboard/site-policies`).
- **[Working] Tenant isolation.** Every record is stamped with the account. A tenant can never read another tenant's data (`data_isolation.py`, backfill script).

### 1.4 Sign-In, Sessions and Security
- **[Working]** Email + password sign-in.
- **[Working]** Google sign-in on web and mobile.
- **[Working]** Multi-factor authentication setup and enforcement (`routes/mfa_security.py`, mobile `mfa-setup.tsx`).
- **[Working] Stay signed in.** 30-day sessions on web and mobile. A brief connection drop or server error no longer signs anyone out.
  - **Exception:** the Hospitality Incident Register signs the user out of the register after 10 minutes idle.
- **[Built]** Security alerts: failed sign-in floods, locked accounts and sign-in activity per person (`/dashboard/security-alerts`).
- **[Built]** Audit middleware records every change with who, when and what. Record history appears on records (`audit_middleware.py`, `routes/record_history.py`).
- **[Built]** Idempotency keys stop duplicate submissions from mobile retries (`idempotency.py`).
- **[Built]** Soft deletion with a deleted-records trail. Records are never hard-deleted (`soft_delete_db.py`, `routes/safe_delete.py`).

### 1.5 Onboarding and Team Setup
- **[Working]** Sign up, pick an industry and plan, then the optional Team Setup step.
  - The owner invites people by email per role. The invitation explains the role.
  - The invitee sets their own password and immediately inherits the role's permissions.
  - Team Setup can be skipped and done later in People (`/api/team-setup`, `/people/invites/bulk`, `/public/invites/{token}/accept`).
- **[Working]** Invitations can be resent or revoked (`/people/invites/{id}/resend|revoke`).
- **[Partial] Invite reminders after three days.** The sweep and timestamp are verified. Real email delivery depends on the managed email provider's domain verification, and was restricted for test domains in the preview.
- **[Built] QR self-registration.**
  - People join from a QR or link, and the owner approves them from the pending queue.
  - The link can be rotated (`/people/self-register`, `/public/join/{token}`, `/people/pending/{id}/approve`).
  - On the Professional plan and above.
- **[Built]** Import people from a spreadsheet or pasted table (`/dashboard/import`, `routes/imports.py`).
- **[Built]** Business profile: business details, logo, industry and contacts. An uploaded logo replaces the SafeBase icon beside the organisation name on web and mobile.

### 1.6 Navigation Structure
The menu is built on the server from industry, plan, role and usage (`GET /api/capabilities`). There are seven groups:
1. **Today**
2. **People**
3. **{Industry group}**, for example Site Work or Food Safety
4. **Records**
5. **Risk Management**
6. **Insight**
7. **Settings**

**First-use modules** appear once there is data. Plant, Substances and Inspections appear after the first record. The Competency Matrix appears after 5 workers.

**Opt-in capabilities** are switched on in Settings, Capabilities:
- Partner Portal.
- Webhooks.
- API Keys.
- Automations.
- White-Label Branding.

**Global search** covers every module the person is allowed to use.

---

## 2. Cross-Industry Modules (All Industries)

### 2.1 Today Group
- **[Working] Overview Dashboard.** Industry-specific "At a Glance" panels, KPI tiles, trend charts and attention items.
  - Owner dashboards exist for each industry: Hospitality, Transport, Healthcare and Retail owner dashboards, plus a generic Industry Overview.
  - There are role dashboards for Safety Lead, Supervisor and Worker.
- **[Working] Supervisor Dashboard.**
  - Readiness ring showing the percentage of the crew cleared today.
  - KPI tiles.
  - Needs Your Attention.
  - Crew Today.
  - Run The Site shortcuts.
  - Open incidents.
  - Toolbox talk and report actions (Iter 101).
- **[Built] Inbox.** Tasks, approvals and acknowledgements waiting on the person (`routes/inbox.py`).
- **[Working] My Work.** Where I am working today and whether I am cleared to start (`/siteops/my-work`).
- **[Built] My Passport.** Photo, QR identity code and credentials, ready to show at a gate (`/siteops/passport`).
- **[Working] My Inductions.** Assigned inductions and my certificates (`/inductions/mine`).
- **[Working] Site Operations.** Covered in section 2.4. For roles at Supervisor level and above.

### 2.2 People
**Workers [Working]**
- Worker records with First Name / Last Name, job title, sites and contact details.
- A clearance-to-start status per worker (`/clearance/{worker_id}`).

**Offboarding and Rehire [Built]**
- Offboard preview and offboarding, with access removal and a handover of owned records.
- Rehire.
- Membership suspend and reinstate.
- Offboarding log (`routes/people_lifecycle.py`).

**Credentials [Working]**
- Every licence and certificate, with expiry tracking.
- Reminders at 180, 90, 30, 14 and 3 days.
- Workers submit credentials from their phone, and managers approve or reject them (`/credentials/submissions`).
- Licence verification (`/licences/{id}/verify`).
- Industry credential types are preset:

| Industry | Preset Credential Types |
|---|---|
| Trades | White Card, High Risk Work Licence, Electrical Licence, Plumbing Licence, First Aid, Working at Heights |
| Hospitality | Food Safety Supervisor Certificate, RSA, RCG, Food Handler Training, First Aid |
| Transport | Heavy Vehicle Licence, Medical Fitness Certificate, Dangerous Goods Licence, Forklift Licence, BFM / AFM Training |
| Healthcare | AHPRA Registration, NDIS Worker Screening, Working With Children Check, CPR, Manual Handling, Police Check |
| Retail | RSA, Tobacco and Vaping Licence, First Aid, Forklift Licence, Working Alone Induction |

**Assignment Blocking [Working] (Professional plan and above)**
- A person with a lapsed or missing mandatory credential cannot be assigned or rostered (`/scheduling/roster-gate`, `/scheduling/check-eligibility/{id}`).
- A manager can override with a recorded reason (`/clearance/override`, `/clearance-overrides`).

**Inductions [Working]** (`routes/inductions_v2.py`, `Builder.jsx`, `Kiosk.jsx`)
- Step-by-step builder: sections with text, photos, video links and attached documents.
- Acknowledgement ticks, typed name and drawn signature.
- Quiz with a pass mark and retries. Assignments can be reset.
- Assign to people, roles or sites, with due dates, reminders and a progress view (`/tradeinduct/programs/{id}/assign|progress`).
- Annual refresher and a downloadable completion certificate with a certificate number (`/inductions/certificate/{aid}`).
- **Public QR site kiosk.** Visitors and contractors complete the site induction on their own phone or a shared tablet with no account (`/induct/:code`, `/tradeinduct/public/{code}`).
- **Kiosk Visitor Log.** Managers see today's QR induction completions with certificate numbers.
- Retail runs its own induction module. See section 3.5.

**Competency Matrix [Built]**
- Who is trained and competent for which task, and the gaps.
- Gaps feed into clearance (`competency_module.py`).

**Contractors** (`routes/people_access.py`, `/dashboard/contractors`)
- **[Built]** Contractor Manager, Contractor Documents and Contractor Review, with ratings.
- **[Built] Contractor portal (Professional plan and above).** The contractor company adds its own people and uploads insurances and licences through a secure link (`/public/contractor/{token}`). The manager verifies it (`/contractors/{id}/verify`).
- **[Built]** Contractor Check: verify contractor licences and insurance (`/dashboard/tradecheck`).

**Other People Records**
- **[Built] Health Monitoring.**
  - Exposure-triggered monitoring with 30-year retention.
  - Clinical records are restricted, with an access log.
  - Per-worker export (`/health-monitoring/*`).
- **[Built] Visitors.** Visitor sign-in and sign-out, induction, host alerts and inclusion in the evacuation list (`/gov/visitors/*`).

**People Access and Policy Groups [Working]**
- Invite by email.
- QR self-registration.
- Policy groups covering permissions, site scope, alert routing and escalation (`/dashboard/policy-groups`, `/notify/policy`).

### 2.3 Records
**Incidents [Working]** (`incident_workflow.py`, `routes/incident_v2.py`, `IncidentWorkspace.jsx`)

*Workflow:*
1. **Report.** Web, mobile (works offline) or the public link.
2. **Triage**, including the notifiable check.
3. **Failed-controls review.**
4. **Investigation.** Named investigators, root cause.
5. **Corrective actions.**
6. **Sign-off**, with separation of duties on Professional.
7. **Close.**

*How it behaves:*
- Stage wizard with locked stages and a full record history.
- **Confidential incidents** are visible only to the reporter and named investigators, never automatically to the owner. This applies to lists, details, the workspace and attachments.
- **Notifiable Incident Triage** checks whether the incident must be notified to the WHS regulator and starts the clock: notify immediately, then a written notice within 48 hours (`routes/notifiable_triage.py`). This runs on every plan.
- **Multi-scheme classification [Working, Iter 107].**
  - One incident can be classified under WHS, Occupational Violence, SIRS and NDIS at the same time.
  - Each scheme has its own clock, counted from when you became aware (`POST /api/incidents/{id}/classify`). Shown as the Reporting Schemes panel.
- **Business-day reporting clocks [Working, Iter 107].** Clocks skip weekends and national plus state public holidays (`business_days.py`).
- **Violent Incident Rule Pack [Working, Iter 107].**
  - An optional rule for the harmonised-WHS amendment on violent incidents without injury.
  - Off by default, and switched on in Regulatory Rules (`/api/rule-packs`).
  - When it is off, the triage explains that the rule pack is not enabled and no clock starts.
- **AI on incidents [Built]**:
  - Categorisation.
  - Root-cause suggestions.
  - Incident summary.
  - Each has a deterministic fallback when the AI is unavailable (`/ai/categorise`, `/ai/root-cause`, `/ai/summary`).
- **[Built]** Auto risk prompt on close-out: link the incident to a new or existing risk.
- **[Built]** Attachments and photos through file storage (`routes/files_store.py`).

**Public Incidents [Working]**
- People without a login report through a public link.
- Reports are reviewed before they join Incidents.
- Hidden from workers.

**Confidential Reports / Speak Up [Built]** (`routes/events_reports.py`)
- Named, confidential and anonymous reports through a public link.
- Anonymous two-way thread replies.
- A respondent can be assigned.
- Access log and summary.
- Owner, admin and safety roles only.

**Observations [Built]**
- Thirty-second safety observations, kept apart from incidents.
- An observation can be promoted to an incident or a corrective action.
- Observation analytics.

**Permits to Work [Built]** (`routes/whs_injury_permits.py`)
- Live permits with states and pre-conditions verified one by one.
- Atmospheric test readings.
- Isolations, added and removed.
- Worker sign-on and sign-off.
- Conflict rules.
- Closure is enforced.
- A public permit view by token.

**Injury and Return to Work [Built]**
- Case files and certificates of capacity.
- Needs assessment.
- RTW plans with signature.
- Cost estimate.
- Status workflow.
- Access log.
- Injury rules per state, with settings.
- Restricted to Safety Manager level and above.

**Meetings and Drills [Built]**
- Consultation meetings with actions carried over to the next meeting.
- Publish, then acknowledge.
- Emergency drills with deficiencies raised as actions.
- Preparedness schedule and gap list.
- Emergency plans.

**Consultation Records [Built]**
- Signed records of consulting workers, built from toolbox talks and meetings.

**Events [Built]**
- Group the records that one storm, outbreak or failure caused.
- Suggested groupings.

**Documents (Records, Documents) [Working]** (`docs_module.py`, `catalogue_types.py`, `DocumentLibraryHub.jsx`, `DocumentForm.jsx`)
- Documents is the only document screen. The separate catalogue screen was removed.
- **149 structured document types** are registered from the master catalogue:
  - Trade: 71.
  - Safety: 47.
  - Incident: 19.
  - Contractor: 11.
  - Worker: 1.
- Every type opens in the same structured form and view as the Job Safety Analysis.
- Industry gating shows only the types relevant to the account's industry.
- Required fields per type and draft saving.
- Version history with numbering prefixes.
- Branded PDF export (WeasyPrint).
- **AI Draft.** Fill the draft with AI from the business details and the form inputs.
- **[Built]** Secure share links and document versioning (`document_sharing`, `document_versioning` features).

**Registers [Built]**
- Every register the industry requires, in one place (`registers.py`).

**Sites / Venues / Stores / Facilities [Working]**
- Each location has its own contacts and obligations.
- Location closure and reopen with a preview (`/locations/{id}/closure`).

**Environment [Built]**
- Aspects, licence conditions, waste.
- Scope 1 and 2 emissions with emission factors (`/gov/emissions`).

**Quality [Built]**
- Non-conformances and customer complaints with containment and root cause.

### 2.4 Site Operations (Supervisor Level and Above)
Tabs: On Site and Roll-Call · Projects and Packs · SWMS Sign-Off · Assignments · Workplace Setup · Changes · Alerts · Officer Pack · Shift Handovers. (`routes/site_ops.py`, `routes/project_packs.py`, `SiteOps.jsx`)

**Presence and Attendance [Working]**
- Sign-in by QR or PIN.
- Who is on site now.
- Attendance history.
- Resolve unclosed presence records.

**Roll-Call and Evacuation [Working]**
1. Trigger an evacuation.
2. The live roll-call lists everyone on site.
3. Account for each person.
4. End the roll-call.

Roll-call history is kept.

**Lone Worker [Working]**
- Start a lone-work session with timed check-ins.
- A missed check-in escalates.
- A duress button (`/siteops/lone/*`, `/siteops/duress`).

**Declarations and Notices [Built]**
- Pre-start declarations.
- Site notices with read tracking.
- Surveillance notices with acknowledgement.

**Workplace Setup [Built]**
- Site safety settings, location features and a site map.
- Requirement profiles, meaning what a person must hold to work there.
- Publish and clone a site setup.
- Custom vocabulary.

**Assignments [Built]**
- Assign people to sites individually or in bulk, with an approval step.
- The credential gate applies on Professional.

**Changes and Re-Acknowledgement [Working]**
- A change to a SWMS or induction is classified Material or Minor.
- Material changes need re-acknowledgement. The grace period ends with the current shift.
- Minor changes only send a notification.
- An impact preview lists who is affected (`/siteops/impact`, `/siteops/changes`).

**Projects and Project Packs [Working]**
- Projects are created by Owner, Admin, Safety Manager and Site Manager. Supervisors cannot create projects.
- Choose and generate project documents, then review and approve them.
- Approved documents are added automatically to the next scheduled project pack.
- Download all project documents as **one bundled PDF**.
- **Read tracking.** See who has opened each approved document, and nudge the rest with one tap.
- Project packs include title, send, scheduled sending, reminders and RSVP.
- Workers open packs and read items on their phone (`/packs/mine/*`).
- **Close a project [Working].** Owner, Admin, Safety Manager and Site Manager can close a completed project (`/projects/{site_id}/close`).

**Alerts [Working]**
- The alert feed shows severity, claim and escalation (`/siteops/alerts`, `/alerts/{id}/claim`).
- A noise budget limits repeat alerts.

**Officer Pack [Built]**
- A due-diligence pack for officers.
- Verification sampling: draw records and sign off (`/governance/officer-pack`, `/governance/sampling/*`).

**Shift Handovers [Working]**
- End-of-day handover notes with photos.
- Visible to the next supervisor on that site, plus the owner and safety managers.

**SWMS Sign-Off [Working]**
- Who has signed each SWMS.
- Request a re-sign.
- Remind the people who have not signed.

### 2.5 Risk Management
**Risk Register [Working]** (`risk_module.py`, `RiskForm.jsx`)
- Activities and tasks use full option lists. Hazards and controls can be picked from the library or created inline.
- **Duplicates are blocked.** When you try to create a duplicate hazard, control, task or activity, the existing one is offered instead.
- Ratings use likelihood × consequence and controls follow the hierarchy of controls.
- Reviews are scheduled.
- Who may edit risks is set by policy group.
- **Creator, change history and notification.** The creator is told in-app and by email when their risk is changed.

**Risk Libraries [Working]**
- Hazards, Controls, Tasks and Activities as reusable libraries, shared across the business.

**AI on Risks [Built]**
- Suggest risks.
- Suggest controls.
- Review evidence.
- Review summary.
- Draft remediation (`/risks/ai/*`, `/risk-reviews/*/ai/*`).

**Corrective Actions [Working]**
- Owners and due dates.
- Duplicates are checked.
- Updates and close-out can be done offline on mobile.

**Psychosocial Risk [Built]**
- Hazards, and surveys by work group with reminders through a daily cron.
- Results and trend.
- Consultation records and work-design controls.

**Enterprise Risk [Built]**
- Corporate risks with appetite and treatment, linked to operational evidence.
- Safety Manager level and above.

### 2.6 Insight
- **[Built] Ask SafeBase.**
  - Ask a question about your records in plain language.
  - Every number links to the records behind it.
  - A question history is kept.
  - It answers from a defined catalogue of questions, not free-form AI (`routes/ask_safebase.py`).
- **[Working] Analytics.** Trends, comparisons and drill-down for credentials, training, risks, incidents and more, across the whole team (`/analytics/*`).
- **[Built] AI weekly brief headline.** One sentence summarising the week from facts.
- **[Built] AI report insights.** A summary plus three prioritised actions on reports.
- **[Built] Reports.** Generated reports and audit packs (`routes/reports_phase5.py`).
- **[Built] Measures.** Every number defined once, with its formula and denominator. Editing needs Enterprise.
- **[Built] My Dashboards / Saved Widgets** (Professional plan and above).
- **[Built] Custom Dashboards** (Enterprise). Charts across any register and field, shared with chosen roles.
- **[Built] Export Records.** Any registers together as Excel or CSV.
- **[Built] Evidence Packs.**
  - Dated, sealed packs for a builder, council, auditor, insurer, inspector or board.
  - PDF and ZIP downloads.
  - Email delivery.
  - A public token link (`/gov/packs/*`).
- **[Built] Board Pack** (Enterprise). The measures a board asks for, generated from records.
- **[Built] What Changed / Law Watch.** Legislative changes, what they mean for you, records flagged for review, and a log.
- **[Working] Regulatory Rules.**
  - The rules SafeBase applies, with source and verification status (29 rules, 39 sources at last count).
  - Rule-pack toggles.
- **[Built] Industry evidence maps:**
  - HVA Evidence Map (Transport).
  - Food Safety Evidence Map (Hospitality).
  - Aged Care Standards Map (Healthcare).

  Each shows requirements against your own records as Present, Suitable, Operating and Effective, with a ready inspector pack (`routes/evidence_maps.py`, `routes/hva_map.py`).

### 2.7 Assets, Plant and Inspections
**Assets and Plant [Built]** (`routes/assets.py`)
- Plant, vehicles and equipment.
- Pre-start checks.
- Defect reports.
- **Do Not Operate** tagging, then clearance.
- Service checks.
- Pre-starts and defects work offline on mobile.

**Inspections [Built]**
- Inspection templates and checklists.
- Inspections can be done on mobile, offline.

### 2.8 Automations, Notifications and Escalations
- **[Built] Automations (opt-in).**
  - If-this-then-that rules across records, with a recipe library.
  - Test runs, run history and analytics (`routes/automations.py`).
- **[Working] Notification policy.**
  - Per-role alert routing and escalation.
  - Personal preferences.
  - A notification catalogue and noise budget (`/notify/*`).
- **[Working] Channels.**
  - In-app notifications.
  - Email through the managed email service.
  - **SMS is [Not Available].** The product is in-app and email only, by owner decision.
- **[Partial] Push notifications.** The backend relay and mobile registration exist (`routes/push_notifications.py`). Push only reaches phones on published iOS and Android builds, not in Expo Go or the web preview.
- **[Working] Scheduled jobs** (`.emergent/crons.yml`):
  - Every 5 minutes, the site-ops sweep covers:
    - Lone-worker missed check-ins.
    - Credential expiry ladder.
    - Induction reminders and refreshers.
    - Invite reminders.
    - Scheduled project packs.
    - Escalations.
  - Daily, psychosocial survey reminders.
- **[Built] Webhooks (opt-in).** Send record events to your own systems.
- **[Built] API Keys (opt-in).** Programmatic access to records.
- **[Built] System Logs.** Every email, notification and system event, with export on Enterprise.
- **[Built] Compliance Inbox.** Regulatory changes that affect you.

### 2.9 Settings and Administration
- **[Built]** My Details, Business Profile and Team.
- **[Working]** People Access and Access and Alerts (Policy Groups).
- **[Built]** Site Policies, Security Alerts and Capabilities.
- **[Built] Form Configuration.** Admins add, edit and remove form fields with approval and history (`routes/field_dictionary.py`).
- **[Built] AI Decision Log.** Every AI-assisted output with its inputs, model and human review (`/gov/ai-log`).
- **[Built] Support Tickets.** Raise and follow tickets with the SafeBase team.
- **[Built] Training Mode / Sandbox.** Practice challenges and reset (`/training/*`).
- **[Built] Partner Portal (opt-in).** Manage several client businesses from one login.
- **[Built] White-Label Branding (opt-in).** Logo and colours on the app and generated documents (`branding.py`).

---

## 3. Industry-Specific Functionality

### 3.1 Trades and Construction (Menu Group: Site Work, Locations: Sites)
**SWMS [Working]**
- AI SWMS generation for high-risk construction work, structured as:
  - Scope.
  - Hazard table.
  - Risk matrix.
  - Hierarchy of controls.
  - PPE.
  - Emergency procedures.
  - Sign-off.
  - Legislation.
- Revisions waiting on review.
- Material and minor change classification.
- **Worker digital signing** on mobile, offline-capable (`/swms-sign/*`).
- Re-sign requests and reminders for unsigned workers.

**Documents and Registers**
- **[Working] Trades-only documents:** SSSP, CCEW, Plumbing Certificate of Compliance, Scaffold Handover, Job Safety Analysis, Site-Specific Safety Plan, WHS Management Plan (≥ $250k), Traffic Management Plan.
- **[Built] Toolbox Talks.** Pre-start and toolbox talks with attendance, recordable on mobile offline.
- **[Built] Plant register** with inspection dates.
- **[Built] Hazardous Substances register** with SDS.
- **[Built]** Asbestos register and trade certificates (feature registry).

**Sites and Projects**
- **[Working]** Sites sit under Site Work.
- **[Working]** Full Projects, Packs and Site Operations as described in section 2.4.

**Regulator Pipeline**
- Notifiable incident to the state regulator: immediate notice, then a written notice within 48 hours.

**Plan limit**
- Essential covers one site.

### 3.2 Hospitality (Menu Group: Food Safety, Locations: Venues)
**Food Safety [Built]** (`routes/hospitality.py`, `FoodSafetyPage.jsx`)
- Temperature logs with statistics and out-of-range flags.
- Food Safety Supervisor register.
- HACCP critical control points: step, hazard, critical limit, measured value, within-limit status and corrective action.
- Allergen register: menu item, contains and may contain.
- Cleaning tasks: area, frequency, method, chemical and responsible person, with complete actions.
- Supplier register.
- Liquor certificates (RSA, RCG).
- Council inspection pack generation.

**Incident Register (NSW / QLD venue register) [Working]** (`routes/venue_register.py`, `VenueRegister.jsx`)
- Required fields, with dropdowns including location and witness.
- **Drafts.**
- **Authorised edits with full history.**
- Additions and sign-off.
- Visual statistics charts.
- Flags for late entries (over 24 hours) and incomplete reportable entries.
- References in the format IR-00001.
- Export and a point-of-inspection bundle.
- A 10-minute idle sign-out for the register only.

**Food Safety Evidence Map [Built]**
- Food Standards Code requirements checked against the venue's records, with an inspector pack.

**Integration [Partial]**
- IoT temperature sensor webhook (`/integrations/iot/temperature`).
- The data-intake endpoint exists, but there are no named sensor vendor integrations.

**Regulator Pipeline**
- Council food safety notification.
- Notifiable incident to the state regulator.

**Locations**
- Venues sit under Food Safety. Draft titles are clickable.

### 3.3 Transport and Logistics (Menu Group: Fleet and Fatigue, Locations: Depots and Facilities)
**Chain of Responsibility [Built]** (`routes/transport.py`, `FleetCoRPage.jsx`)
- Vehicle register: rego, class, make and model, GVM, service due and rego expiry.
- Pre-trip inspections: checklist items such as tyres and lights, odometer, fit-to-drive and defects.
- Fatigue logs with breach detection.
- Fitness-for-duty declarations.
- Load restraint records.
- Mass declarations.
- CoR due diligence records.
- NHVR occurrence records.

**Other Transport Features**
- **[Built] HVA Evidence Map.** The Safety Management System Standard 2026 outcomes checked as Present, Suitable, Operating and Effective.
- **[Built] Scheduling compliance.** Roster gate and eligibility checks on mandatory credentials (`routes/scheduling.py`).
- **[Partial] Electronic Work Diary.** A fatigue-data intake webhook only (`/integrations/ewd/fatigue`). SafeBase is not an approved electronic work diary and works alongside the customer's existing one.

**Regulator Pipelines**
- NHVR notification.
- HVA audit readiness.
- Notifiable incident to the state regulator.

### 3.4 Healthcare and Aged Care (Menu Group: Care Quality, Locations: Facilities; Segments: Aged Care, NDIS, Allied Health)
**Care Quality [Built]** (`routes/healthcare.py`, `CareQualityPage.jsx`)
- AHPRA register: clinician, profession, registration number and type, issued and expiry dates, with an expiring list.
- Worker screening: NDIS and aged care screening type, clearance number, state and expiry.
- ACQSC evidence records.
- Care minutes records.

**SIRS Incidents [Working]**
- Priority 1 is due in 24 hours and Priority 2 in 30 days.
- Submit, after which the record is locked.
- Changes after submission are made as **amendments** only, with author and time. The original is never changed (Iter 107).

**NDIS Reportable Incidents [Working]**
- Due in 24 hours or in 5 business days, counted from when you became aware.
- Business days skip weekends and public holidays.
- Amendments after submission work the same way as SIRS.

**Other Healthcare Features**
- **[Built] Aged Care Standards Map.** The strengthened Aged Care Quality Standards for the registration category, with gaps flagged.
- **[Partial] AHPRA monitoring.**
  - A manual "poll" stamps the last-checked date. There is no live connection to the AHPRA public register.
  - There is an AHPRA change webhook receiver.
  - Do not advertise automatic AHPRA verification.

**Regulator Pipelines**
- SIRS Priority 1 (24 hours).
- SIRS Priority 2 (30 days).
- NDIS reportable incident (24 hours / 5 days).

**Multi-scheme incidents**
- One incident can carry WHS, Occupational Violence, SIRS and NDIS clocks together.

### 3.5 Retail (Menu Group: Store Operations, Locations: Stores)
**Inductions and Lone Worker [Built]** (`routes/retail.py`, `InductionsLoneWorkerPage.jsx`)
- **Quick Induct.** Three-minute casual inductions, with a status per casual.
- Bulk QR induction.
- **Lone Worker check-in** for anyone opening or closing alone, with a live active list, logs and escalation of missed check-ins.
- **Customer incident log:**
  - Type, severity, summary and location.
  - Customer initials and staff involved.
  - Whether police or ambulance were called.
  - Follow-up action.
- **Roster eligibility** check per worker.

**People and Locations**
- **[Working]** Workers are recorded with First Name and Last Name.
- **[Working]** Stores sit under Store Operations.

**Regulator Pipelines**
- Notifiable incident to the state regulator.
- Lone worker missed check-in escalation.

---

## 4. What Each Role Can Do (Summary)
- **Business Owner:**
  - Everything in the account, including team-entered risks, analytics, documents and inductions.
  - Billing and the plan.
  - Team setup and invitations.
  - Capabilities.
  - Confidential incidents only when they are the reporter or a named investigator.
- **Administrator:** the same as the owner except Billing.
- **Safety Manager:**
  - All safety records.
  - Risk editing.
  - Incidents and investigations.
  - Regulator clocks.
  - Job-title updates.
  - Projects, including closing them.
  - Injury and RTW cases.
  - Speak Up reports.
  - AI log.
- **Site Manager:**
  - Their sites' operations.
  - Projects and packs, including creating and closing them.
  - Assignments.
  - Handovers.
- **Supervisor:**
  - Supervisor dashboard.
  - Crew readiness.
  - Roll-call.
  - SWMS sign-off tracking.
  - Toolbox talks.
  - Handovers.
  - Incidents and corrective actions on their sites.
  - Cannot create projects.
- **Worker** (mobile-first):
  - Today and cleared-to-start status.
  - Sign in to site.
  - Sign SWMS.
  - Read pack documents.
  - My Inductions and certificates.
  - Submit credentials.
  - Report incidents, offline-capable.
  - Pre-starts and defects.
  - Toolbox attendance.
  - Lone-worker check-ins and duress.
  - Sees site colleagues by name.
  - No Public Incidents, People, Risk or Settings, except My Details.
- **Contractor / Visitor:**
  - Contractor company portal for its people and documents.
  - QR kiosk induction with no account.
  - Visitor sign-in.
  - Public incident and Speak Up links.
- **Client / Principal:** visibility is limited to counts and exception summaries.

---

## 5. Mobile App (iOS / Android, Expo)
**Tabs:** Today · Report · Work · Me.

**Native screens [Working / Built]:**
- Today, with workplaces and ready history.
- Report incident.
- Work hub.
- Actions.
- Assets list and detail, with pre-start and defect.
- Credentials list and submit.
- New inspection.
- Modules.
- Project pack viewer.
- Roll-call per site.
- Site sheet with map.
- SWMS list, view and signature.
- Toolbox talks.
- Me: profile, role switcher, billing visibility for the owner only, and offline outbox.
- MFA setup.
- Sign-in.

**Manager screens**
- Manager and supervisor views not built natively open the full web dashboard inside the app with a shared session (`web-screen.tsx`). This includes the Supervisor Dashboard, Site Operations, the Incident Register and analytics.

**Offline [Working]** (`src/outbox.ts`, `src/cache.ts`)
- **Offline outbox.**
  - Captures these without signal: incident reports, lone-worker check-ins, SWMS signatures, pre-starts, defects, toolbox talks, inspections, action updates and close-outs, and site sign-ins.
  - Each is sent automatically when the connection returns.
  - Each carries an event ID, so nothing is recorded twice.
  - Users can see the queue, send now, or remove failed items.
- **Read-through cache.** The last copy of each screen is shown with a stale banner when offline.
- **Offline banner.** Shows the connection state.

**Device features**
- **[Built]** Photo and file uploads.
- **[Built]** Drawn signatures.
- **[Built]** QR identity passport.
- **[Built]** Organisation logo branding.
- **[Partial]** Push notifications only on published builds.

The web app is responsive down to phone width.

---

## 6. AI Capabilities (Implemented)
AI runs on the server through the Emergent Universal Key, using the Claude model family. Each AI feature is listed below.

| AI Feature | Where | Status |
|---|---|---|
| SWMS generation | SWMS | Built |
| AI document drafts from business details for 149 structured types | Documents | Working |
| Industry AI documents, for example HACCP and CoR plans, working-alone procedures | `/ai-docs/{industry}/{type}/generate` | Built |
| Incident categorisation, root-cause suggestions, summaries | Incidents | Built |
| Risk suggestions, control suggestions, review evidence and summary, remediation drafts | Risk | Built |
| Weekly brief headline and report insights | Analytics / Reports | Built |
| Resources question answering | Resources | Built |
| Sales concierge chat (public website) | Marketing site | Built |
| AI Decision Log with human review | Settings | Built |

**Not AI:**
- Ask SafeBase answers from a defined catalogue of record questions.
- Notifiable triage is rule-based, with sources.

**Do not claim:**
- Adaptive quizzes.
- Multi-language translation.
- "AI incident pattern detection" as a separate engine. Only the summaries and insights above exist.

---

## 7. Integrations
| Integration | Status |
|---|---|
| Stripe billing | Built |
| Managed email | Working; real delivery depends on sender domain verification |
| Google sign-in | Working |
| File storage (photos, documents) | Working |
| Webhooks out / API keys | Built (opt-in) |
| IoT temperature intake webhook | Partial: endpoint only |
| EWD fatigue intake webhook | Partial: endpoint only |
| AHPRA poll / webhook | Partial: no live register lookup |
| Push notifications | Partial: published builds only |
| ShiftCare, Deputy, Tanda, Cliniko, Splose, Nookal | **Not Available** (excluded) |
| SSO / SCIM | **Not Available** (excluded) |
| SMS | **Not Available** (in-app and email only) |
| SafeBase Academy (training courses / LMS) | **Removed.** Routes redirect, and it is no longer marketed or shown in the app or on mobile |

---

## 8. Differentiators Verified in Code
1. **The industry decides the product.** Menu, terminology, documents, credentials, regulator clocks and evidence maps change per industry. Other industries' modules are never shown.
2. **Plans enforced on the server.** Navigation and the API share one registry, so a locked feature cannot be reached by URL.
3. **Clearance to start.** Credentials, inductions and SWMS signatures combine into a single cleared or not-cleared status, which blocks assignments on Professional.
4. **Material change re-acknowledgement.** The grace period ends with the shift, with an impact preview of who must re-read.
5. **Multi-scheme incident clocks.** WHS, Occupational Violence, SIRS and NDIS run on one incident, in business days with public holidays, from when you became aware.
6. **Amendment-only regulatory records.** Submitted SIRS and NDIS records are never edited. The venue register keeps a full edit history.
7. **Confidential incidents enforced end to end,** including for the owner, unless they are the reporter or a named investigator.
8. **Offline-first worker app** with a de-duplicated outbox.
9. **No-account QR kiosk inductions** with certificate numbers and a live visitor log.
10. **Project document bundles.** Approved documents flow automatically into the next pack, with read tracking and one-tap nudges.
11. **Sealed evidence packs** for builders, councils, auditors, insurers and boards.
12. **Transparent rules.** Regulatory Rules shows each rule's source and verification status. Rule packs are opt-in for pending law changes.
13. **AI Decision Log** for every AI output, with human review.
14. **Duplicate-proof risk libraries,** shared across the team, with creator notifications on change.

---

## 9. Items to Fix or Avoid in Public Copy
- The marketing pricing config (four tiers, user counts, "Custom SSO", "Dedicated Account Manager") does not match the enforced three-plan model. Rebuild it from `catalogue.py`.
- Remove all SSO, SCIM, SMS, Academy and external rostering or clinical connector claims.
- AHPRA, EWD and IoT are intake points, not live vendor integrations.
- Push notifications need the published app.
- Items tagged **[Built]** should be checked in the product before they are used as headline claims.
