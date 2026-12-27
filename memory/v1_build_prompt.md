# SafeBase v1 build prompt for Emergent

Full scope, all five industries, nothing deferred · Dec 7, 2026

## How to use this

This is one consolidated build brief covering the whole of v1: every baseline module, everything previously marked v2 or skip, the competitive advantage layer, and all five industry packs. It supersedes the scope split across the earlier twenty-two prompts, though the sequencing in those prompts is still sound and section thirteen maps the two together.

It is written to be handed to Emergent in parts, not pasted in one go. A single prompt this size produces vague output. Section three goes first and must be complete and working before anything in section four is attempted, because every module depends on it. Sections six to ten are configuration data as much as code, and can be built in parallel once section three holds.

Two warnings before you start.

The decisions log records that AI document generation currently times out at 35 to 60 seconds, returns 503, and still saves a document whose body is the error message. That is the only existing blocker rated as stop-everything, and section 3.7 specifies the fix. Build nothing else until it passes.

The scope here is deliberately everything you asked for, including the four areas previously marked skip. That is roughly twenty-eight module areas across five industries, as a solo founder on a pre-revenue runway. It is achievable, but only if the industry packs are configuration over a shared engine rather than five parallel builds, which is how section three is designed. If something has to give, the four skip-list modules in section 4.6 are the ones to cut, and section 4.6 says why.

## Non-negotiables on every screen

State these at the top of every prompt you give Emergent. They are already decided and they keep getting lost between prompts.

**Colour.** Brand indigo `#4338ca`, hover `#3730a3`, bright `#6366f1` for decoration only, tint `#eef2ff`, tint-strong `#dbe4ff`, canvas `#f7fafc`. Industry accents: trades `#c2410c`, hospitality `#be185d`, transport `#0369a1`, healthcare `#047857`, retail `#3f6212`. Chart series are a separate palette and never use the brand colour. Amber `#fbbf24` is decoration only and never carries text, an icon or the sole signal of a state.

**Type.** Bricolage Grotesque display, Atkinson Hyperlegible Next interface, IBM Plex Mono for data.

**Sentence case everywhere.** One exception, the 11px sidebar group header. This is currently broken on the public site, where a title-casing function is applied globally and produces `11Pm`, `9:15Pm` and `An Environmental Health Officer Is Standing in Your Kitchen`. Remove the function rather than patching its exception list, and write headings in sentence case in source.

**Contrast.** Every text token at or above 4.5:1 on its named ground, in both themes, verified by script on every palette change rather than by eye. Light ships, dark is opt-in.

**Motion never carries meaning.** If turning the animation off removes information, the animation was the information. Fix the screen, not the animation.

**Writing rules in the product, not only the marketing site.** No em dashes. Banned: "not just X but Y", "in today's", unlock, empower, seamless, robust, leverage, elevate, streamline, revolutionise, effortlessly, "peace of mind" as a heading, colon-reveal headings, exclamation marks. Empty states show an em rule, never a fabricated score. Error messages say what happened and what to do, naming the field.

**Every generated document carries the customer's logo, never SafeBase's**, on every tier including trial.

**No screen invents a number.** Any figure on a dashboard traces to records that exist. The compliance score showing 75 on an empty account is the canonical example of what not to ship.

## Section 3. Foundations

Nothing in section four works unless this is right. Build it once, build it properly, and every industry pack becomes configuration rather than code.

### 3.1 Tenancy and the industry profile

An account has one industry profile selected at signup, from seven options: trades and construction, hospitality, transport and logistics, residential aged care, NDIS and home care, allied health, retail. The profile is a data record, not a feature flag. It names the register set, credential types, document templates, evidence pack definitions, regulator clocks, blocking rules, terminology and billing unit that load on day one.

An account may hold more than one profile where a business genuinely spans two, for example a retail group with a deli. Profiles merge additively and conflicts resolve to the stricter rule.

**Industry gating is enforced server side on every response, including search suggestions, counts and greyed titles.** The current leak, where the API returns 403 but the sidebar still renders the item and healthcare showed construction documents, is a client trusting a static navigation list. Navigation renders from the server capability response and from nothing else.

### 3.2 People, workers and users

A worker record and a user account are separate objects with a nullable link between them. Most workers never log in and are never billed as a seat. A worker belongs to an employing entity, which is either the account itself or a contractor business. A person may hold worker records under two employers without duplication, matched on a verified identifier rather than on name.

### 3.3 Credentials and clearance

One credential engine serves every industry. A credential type is a configuration record with: name, issuing body, whether a number is required and its format, expiry behaviour (fixed term, rolling, non-expiring, conditional), verification method (document upload, register lookup, self-declaration), evidence requirements, and the reminder ladder.

The reminder ladder is 90, 30 and 7 days by default, and configurable per type. Long-lead items override it: practitioner registration, high risk work licences and the five-year worker screening clearance use 180, 90, 30 and 7. The alert goes to the person who can actually renew it, which is usually not the worker.

**Clearance is computed, never stored as a flag.** A clearance query takes a person, a role, a site and a date, and returns cleared, not cleared with reasons, or expiring within the window. The same function serves the roster, the dispatch board, the induction scanner and the API, so the three screens cannot disagree.

**Blocking is enforced at the data layer, not in the UI.** A non-compliant assignment is refused when it is made. Override requires a typed reason of at least a sentence, is limited to the shift it was granted for, notifies nominated officers immediately, and is written to a log that cannot be edited or deleted. On Essential the same engine warns instead of blocking; it is one setting on the same code path, not a second implementation.

### 3.4 Documents: five objects, five lifecycles

Do not build one documents table. Build five.

1. **Template.** Versioned, owned by SafeBase or by the customer, never issued directly.
2. **Draft.** Mutable, attributed, with a full edit history.
3. **Issued record.** Immutable. A correction creates an amendment that references the original; the original is never altered. Carries the brand and version current at issue, so a document issued before a rebrand keeps its original look.
4. **Regulator form.** An issued record with a submission state, a destination, a reference number and a clock.
5. **Evidence pack.** A dated, sealed collection of issued records assembled for an audience, with a record of what was included, who assembled it and who it went to.

### 3.5 Actions and separation of duties

One action object serves corrective actions, audit findings, inspection defects, complaint remedies and regulator undertakings. Every action has a raiser, an owner, a due date, a priority, a source record and a verifier.

**The person who closes an action cannot be the person who verifies it.** The same rule applies to incident closure, credential verification and regulator submission. Enforce it server side and make the message explain why rather than just refusing.

### 3.6 Clocks

A clock is a first-class object: a trigger event, a start time, a duration, a destination, a current state and an escalation path. Critically, the start time is captured separately from the occurrence time, because in several schemes the duty runs from when the organisation became aware, not from when the thing happened. Capture both, always, and compute from the right one per scheme.

Clocks render as a board with live countdowns, lanes by deadline, and an assigned owner on each. A clock that cannot be met escalates before it expires, not after.

### 3.7 Document generation, and the current blocker

Generation runs as a queued job, never as a synchronous request. The route accepts the request, returns a job id immediately, and the client polls or subscribes. Partial or failed generations are never written as a document body; the job fails, the draft stays empty, the user sees the failure with a retry.

Set a hard model timeout below the gateway timeout, stream where the provider supports it, and chunk long documents by section rather than generating in one pass. Log the provider, the latency and the token count on every call so the next failure is diagnosable.

### 3.8 Offline and sync

Field capture works offline. Entitlement is checked at sync, not at capture, so a write made before expiry and synced afterwards is accepted; a write made after expiry is rejected cleanly, retained as a local draft, and never silently dropped. Idempotency keys on every submission prevent duplicates on reconnect.

### 3.9 API and export

The API is on every plan including the cheapest. Full export of every record and document is available at any time on any plan, including after the trial lapses. This is a commercial position, not a feature: it removes the lock-in objection that every competitor carries.

## Section 4. The complete v1 module set

Everything here ships in v1, including the four areas previously marked skip. Each module is one build prompt. Every one of them uses the foundations in section three rather than its own tables.

### 4.1 Core safety records

**Incident and near miss.** Capture on mobile in under ninety seconds with photographs, witnesses and location. Awareness time and occurrence time captured separately. Classification drives notifiability, which is determined per jurisdiction and not hard-coded to one state. Investigation with a method appropriate to severity, from a five-why to an ICAM-style analysis on serious events. Anonymous reporting path that cannot be de-anonymised by an administrator. Event grouping so repeat events at one location surface as a pattern.

**Hazard and risk register.** Linked hazard and risk records with assessed likelihood and consequence before and after controls, a named control owner, a review date and a review history. Risks link upward to the enterprise risk register in 4.6 and downward to controls in the controls library.

**Corrective actions.** As specified in 3.5. Overdue actions escalate to the owner's manager, not to a generic inbox.

**Audits and inspections.** Form builder with conditional logic, scoring where the customer wants it, photograph and signature capture, offline completion, and automatic action creation from any failed item. Scheduled and ad hoc.

**Safety observations.** A deliberately low-friction path: a photograph, a line of text, a location, submitted in under thirty seconds, with positive observations treated as first-class rather than only hazards. This is the module that drives participation numbers, which is what a safety manager reports upward.

**Toolbox talks and meetings.** Agenda, attendance with signature, actions raised, minutes issued as a document. Scheduled series with attendance tracked against the roster so a worker who has missed three is visible.

**Emergency management and drills.** Emergency plans per site, drill scheduling, drill records with timing and evacuation counts, effectiveness review, and a broadcast alert to everyone marked present at a site.

### 4.2 People, competence and contractors

**Worker records.** Six import routes: manual, spreadsheet upload with column mapping and a preview of what will be created, invitation link, QR self-registration at a site, payroll or roster system integration, and contractor business self-registration where the subcontractor maintains its own people.

**Training, licences and tickets.** The credential engine from 3.3 with per-industry type libraries. Training matrix by role, so a gap shows as a cell rather than as a report nobody runs. This matters because it is a named reason a reviewer gave for never fully moving onto a competitor's platform.

**Inductions.** Multi-media content, knowledge check with a pass mark, re-induction on content change, and site-specific modules layered on a general induction so a worker moving to a second site completes only the local part.

**Contractor and subcontractor management.** Prequalification questionnaire by risk category, insurance currency with certificate expiry, licence verification, worker lists maintained by the contractor, performance history, and a gate that prevents an unqualified contractor being engaged rather than reporting it afterwards.

**Health monitoring.** Scheduled monitoring by exposure type, with the clinician's result recorded as fit, fit with conditions or not fit, and the detailed clinical content held as an attachment visible only to nominated roles. Hearing tests, respiratory monitoring for silica and asbestos exposure, and any scheme the customer runs.

**Injury management and return to work.** Claim record, treating practitioner, certificate of capacity with expiry, suitable duties plan, graduated return schedule, and the review cycle. Separate permissions from general safety records, because injury information is not for the whole safety team.

### 4.3 Work control

**Risk assessment tools.** SWMS, JSA, SSSP and Take 5, generated from the job rather than selected from a library, with worker sign-on by phone, revision history and a diff between revisions.

**Permits to work.** Permit types per industry, issue and approval with separation of duties, validity window, conditions, isolation records where relevant, and automatic expiry with a close-out requirement.

**Plant, assets and equipment.** Register with service schedules, pre-start checks, defect reporting that takes an asset out of service automatically on a critical fail, test and tag, and calibration records.

**Chemicals and hazardous substances.** Register by location, safety data sheet with issue date and the five-year currency rule, risk assessment per substance, placarding and manifest thresholds, and a warning when a sheet is out of date.

**Lone and remote work.** Check-in schedules, overdue and missed states, timed escalation through a named chain with a manual fallback when delivery fails, and a log of the whole chain.

### 4.4 Governance and evidence

**Policies, procedures and documents.** Version control, acknowledgement tracking by worker, review cycles, and publication to the mobile app so the current version is the one in the field.

**Psychosocial risk.** Specified in detail in 5.3, because it is both a module and an advantage.

**Reporting, dashboards and measures.** A measure library the customer builds from, saved reports promotable to dashboard widgets, multi-site rollups, drill-down from any figure to the records behind it, and scheduled distribution. Lead and lag indicators separated, because reporting only lag indicators is the thing safety managers are criticised for.

**Evidence packs.** Specified in 5.4.

**Board packs.** A scheduled, templated pack with the measures a board actually asks for: notifiable events, open high-risk actions past due, credential compliance rate, psychosocial exposure trend, regulator interactions and the status of any undertakings. Generated, not assembled by hand.

### 4.5 Regulator interface

**Notifiable incident pipelines.** Per-jurisdiction determination of what is notifiable, the clock, the form, the submission route and the record of what was sent. Where a regulator has no API, the output is a completed form plus a logged submission reference entered by the user, which is honest and still auditable.

**Regulator visits and interactions.** A record of inspections, improvement and prohibition notices, undertakings, responses and due dates, with the notice itself attached.

**Legislative change tracking.** Specified in 5.6.

### 4.6 The four previously on the skip list

You have asked for these in v1. They are worth having, and they are also the four that add the most surface area for the least SME revenue, so build them last and keep them deliberately thinner than the enterprise versions you are competing with.

**Enterprise risk register.** An ISO 31000-shaped corporate risk register that sits above the operational risk register, with risk appetite, treatment plans, owners at executive level and a board view. The connection to the operational register is the valuable part: a corporate risk that is not evidenced by anything in the operational system should show as unsupported.

**Environment and emissions.** Environmental aspects and impacts register, incident types for spills and releases, licence and consent conditions with expiry, waste tracking, and an emissions calculator covering scope one and two from activity data. Keep scope three out. Do not attempt assurance-grade reporting.

**Quality and non-conformance.** Product and service non-conformance capture, root cause, containment, disposition, supplier linkage and trend analysis, reusing the action engine. For hospitality and retail this doubles as the customer complaint path, which is why it earns its place.

**Visitor management.** Sign-in on a tablet or by QR, a visitor induction, host notification, evacuation list, and a contractor-versus-visitor distinction so a contractor is pushed into the contractor flow rather than signing in as a guest. The cheapest of the four to build and the one most often asked for in a demo.

## Section 5. The advantage layer

Section four is the price of entry. This section is why someone chooses SafeBase, and it comes straight from what the research says competitors do badly. Build these with more care than anything else.

### 5.1 Configured on day one, with no implementation project

Every Tier 2 competitor sells a configuration service beside the licence, and reviewers consistently report waiting on the vendor to change a register. Their commercial model prevents them fixing it. This is the single most defensible thing SafeBase can do.

The build target: from signup to a working, industry-correct, populated system in under one hour, with no human from SafeBase involved.

Five steps, in this order.

1. **Profile selection and a short structured interview.** Not a chatbot. Ten to fifteen questions with real answers to pick from, derived from the quote engine, covering sites, workforce shape, high-risk activities, existing accreditations and which regulator they deal with.
2. **Load the industry pack.** Registers, credential types, document templates, evidence pack definitions, clocks and blocking rules, from sections six to ten.
3. **Narrow it from the interview.** A plumbing business does not get the tunnelling SWMS templates. A café without a liquor licence does not get RSA tracking. The pack is the superset; the interview prunes it.
4. **Import their people.** Spreadsheet upload with AI column mapping, a preview of exactly what will be created, and an explicit confirmation step. Never silently create records, and never bill from an import peak.
5. **Show them one real thing working.** End onboarding on a generated document, a populated clearance board or a real expiry alert, built from their own data. Not a tour.

The AI does the configuration mapping. It never fabricates a regulatory requirement: it selects from the curated library in section eleven and says which items it chose and why, in a list the customer can amend.

### 5.2 Industry defaults that are opinionated, not blank

The difference between SafeBase and a horizontal platform is that a transport operator finds the five NHVR audit evidence categories already set up with correct retention and reminders, and a café finds a daily 3.2.2A evidence prompt with three-month retention, before either of them configures anything.

This is data work, not code. Sections six to ten are the data. Budget real time for it and treat it as the product.

### 5.3 Psychosocial risk, done properly

Enforceable in every Australian jurisdiction with full effect from 1 December 2025, actively enforced through 2026, and served thinly by every competitor because it does not fit the register pattern.

Build four connected things.

**A survey instrument** against the recognised hazard categories: job demands, low job control, poor support, low role clarity, poor organisational change management, inadequate reward and recognition, poor organisational justice, traumatic events, remote or isolated work, poor physical environment, violence and aggression, bullying, harassment including sexual harassment, and conflict or poor workplace relationships. Run it on a schedule, report by work group, and suppress any group small enough to identify an individual. Set the suppression threshold at five and do not let an administrator lower it.

**A consultation record**, because the duty is to consult and the evidence of consultation is what an inspector asks for. Who was consulted, when, on what, what they said, what changed.

**Controls against the hierarchy**, not a wellbeing app. The control must name a change to work design, not a resilience course, and the system should resist a control whose only content is training.

**A trend view by work group over time**, with the ability to show a board that an exposure was identified, controlled and reduced. That is the artefact that makes this module worth paying for.

Handle the data carefully. Responses are sensitive, the aggregate is what gets reported, and an administrator must not be able to reach an individual response.

### 5.4 Evidence packs on demand

Reporting and printing quality is the most repeated complaint across every competitor's reviews. This is where to win it.

An evidence pack is a named, defined artefact per audience, not a PDF export. Each pack definition lists required sections, the record types that satisfy each, the date range, and what to do when a section has no evidence, which is to say so plainly rather than omit it.

Ship these packs on day one: the builder or principal contractor pack, the council or environmental health officer pack, the NHVR audit pack, the aged care quality standards pack, the insurer pack, the board pack and the regulator response pack.

Every pack is dated, sealed, paginated, carries the customer's logo, states what was included and what was missing, records who generated it and who it was sent to, and prints properly. Test it by printing it, on paper, at A4.

### 5.5 Separation of duties as a selling point

Already in 3.5. Surface it in the interface rather than hiding it: when a sign-off is blocked, say that the person who did the work cannot verify it and name who can. This is a governance feature competitors mostly do not have and it is the kind of thing a board member notices in a demo.

### 5.6 Legislative change tracking per industry

An SME cannot keep up with section 26A, workplace exposure limits, silica registration or the HVA transition. Telling a customer what changed, what it means for them specifically, and updating their system to match, is a retention mechanic rather than a feature.

Three parts: a curated change feed per jurisdiction and industry, an impact assessment for the individual customer based on their profile and activities, and a change record showing what SafeBase updated in their system and when. The third part is the one that matters at audit, because it evidences that the system kept pace.

## Section 6. Trades and construction

**Buyer.** Owner or site supervisor in a business of five to a hundred and fifty people. Usually no dedicated safety manager. Buys because a tier-one builder demands a pack, or because an incident has just happened.

**Billing unit.** Workers, with active sites as a secondary limit.

### Loaded on day one

**Registers.** Hazard and risk, incidents, SWMS, plant and equipment, chemicals, subcontractors, site register, toolbox talks, inductions, permits, silica work.

**Credential types.** General construction induction card with the two-year out-of-industry invalidation rule applied automatically. High risk work licence by class, each class as its own type: scaffolding basic, intermediate and advanced, rigging, dogging, forklift, EWP over eleven metres, crane classes, pressure equipment. Electrical licence by state with its own number format. Plumbing and gas licences. Asbestos removal licence class A and B. Asbestos awareness. Working at heights. Confined space. Traffic control and traffic management implementation. First aid and CPR with the twelve-month CPR refresh. White card verification by state register where one is published. Silica work registration.

**Document templates.** SWMS per high risk construction work category, site-specific safety plan, construction phase plan, principal contractor site management plan, hazardous chemical register, emergency plan per site, toolbox talk records, safe operating procedures per plant type, asbestos management plan, silica control plan.

### Rules specific to this pack

**High risk construction work and SWMS.** The SWMS generator starts from the work actually being done, not from a template list. Important: sources differ on the number of categories, and your own site currently contradicts itself. SafeWork SA publishes eighteen activities; several other published guides and Victoria list nineteen. Build the category list from the regulation text for each jurisdiction rather than from a single national number, store it as data per jurisdiction, and never print a count in the interface. Section fourteen flags this for a decision.

**Construction project threshold.** A$250,000 under the model regulations, A$350,000 in Victoria. Applied per site, from the site's jurisdiction, never from the head office address.

**SWMS content discipline.** Follow WorkSafe Victoria's guidance: the SWMS covers the high risk work only, carries no risk matrix, and contains no reference a worker on site cannot reach. A generated SWMS that runs to fourteen pages has failed.

**Silica.** High risk crystalline silica work triggers worker registration, with registration required within twenty-eight days of a worker starting that work. Build this as a clock, not a checkbox, and link it to health monitoring for respiratory surveillance. The Northern Territory has approved its own code of practice on respirable crystalline silica, so treat the silica content as jurisdiction-scoped from the start.

**Codes of practice as a compliance benchmark.** From 1 July 2026, section 26A of the NSW WHS Act requires compliance with an approved code or management of the risk to an equivalent or higher standard. For NSW sites, the system should show which approved codes bear on the work in hand and let the customer record which route they are taking. No competitor does this.

**Noise.** Workers exposed to hazardous noise require a hearing test within three months of starting and every two years after, effective 1 January 2026. A credential type with the three-month onboarding clock, feeding health monitoring.

**Blocking rules.** No assignment to a site without a current white card. No high risk work without the matching licence class. No subcontractor engagement without current public liability and workers compensation. No start on high risk construction work without a signed current SWMS. Essential warns, Professional blocks.

**Evidence packs.** Principal contractor pack, pre-qualification response pack, regulator response pack, insurer pack, silica compliance pack.

### Where SafeBase wins here

Subcontractors maintaining their own records is the differentiator that saves the buyer real hours, and it is a network effect: every subcontractor invited is a business that sees the product. Make the contractor-side experience good enough that they ask what it is.

The second win is the pack. A builder asking for proof at 6pm on a Thursday is the exact moment the product earns its fee, and that is already the strongest story on your site.

## Section 7. Hospitality

**Buyer.** Owner-operator of one to three venues, or an operations manager across a group. Buys because of a council inspection, a near miss with an allergen, or a franchise requirement.

**Billing unit.** Venues.

### Loaded on day one

**Registers.** Temperature records, cleaning and sanitising schedule, pest control, supplier and goods receipt, allergen matrix, food handler training, incidents, chemicals, plant and equipment, licences, lone worker for close shifts.

**Credential types.** Food safety supervisor certificate with its five-year currency, food handler training, RSA by state, RCG or equivalent gaming competency where applicable, first aid, liquor licensee approval, forklift where there is a cellar operation.

**Document templates.** Food safety program, cleaning schedule, allergen matrix, supplier approval records, opening and closing checklists, incident and injury records, emergency and evacuation plan, chemical register, pest management plan.

### Rules specific to this pack

**Standard 3.2.2A is the backbone.** The three food safety management tools are a certified food safety supervisor, food handler training, and for category one businesses the evidence tool: records substantiating management of critical food safety controls. Records must be made on each day the business carries out prescribed activities and kept at least three months. Build the daily prompt, the three-month retention and the substantiation record as first-class objects. Category two businesses need the supervisor and the training but not the evidence tool, so the pack must branch on category.

**Alternatives to records are permitted.** The standard allows a business to substantiate management by other suitable means, including physically demonstrating an activity to an environmental health officer. Do not design the product as though records are the only lawful route, because a customer will be told otherwise by their council and lose trust in the system.

**Temperature out of range creates work, not a red number.** A reading outside limits automatically raises a corrective action, prompts a disposal record, and alerts the supervisor on shift. Closing the loop requires a re-read and a named sign-off.

**Supervisor cover against the roster.** Not just who is nominated, but whether a certified food safety supervisor is actually rostered on each trading shift, flagged before the shift rather than after.

**Allergens, carefully.** Your current page says "the eleven declared allergens" and ties the product to plain English allergen labelling being enforceable from 25 February 2026. Two problems. The stock-in-trade period for plain English allergen labelling ended in late February 2026, with sources giving 25, 26 and 27 February, so pick one and cite it. More importantly, plain English allergen labelling governs packaged food labelling, while most of your hospitality buyers serve unpackaged ready-to-eat food, where the obligation is to declare allergen information on request. Build the allergen matrix for the unpackaged case as the default, with packaged labelling as a secondary mode for venues that package for retail sale. Also note the prescribed names now require individual tree nuts, molluscs and individual cereals to be declared separately, so a flat list of eleven is no longer the right model.

**Psychosocial in hospitality is customer aggression and late-night work.** Load those hazard categories by default rather than leaving the customer to find them.

**Blocking rules.** No shift without a rostered food safety supervisor on category one operations. No service start with an incomplete open check. No bar shift without current RSA.

**Evidence packs.** Council and environmental health officer pack ordered the way an officer asks, insurer pack, franchise audit pack, allergen incident pack.

### Where SafeBase wins here

Nobody in Australian WHS software treats 3.2.2A as a first-class module. Everyone treats food safety as a checklist template. Owning the evidence tool, the supervisor cover check and the council pack is a genuine category of its own, and it is the reason a café owner would pay for WHS software at all.

The constraint is willingness to pay. Keep the hospitality build cheap to configure and sell it on the inspection, not on WHS.

## Section 8. Transport and logistics

**Buyer.** Operations or compliance manager at a fleet of five to two hundred vehicles, or the director personally, because chain of responsibility carries personal liability. This is the strongest vertical in the current regulatory window.

**Billing unit.** Drivers.

### Loaded on day one

**Registers.** Vehicles and trailers, pre-start and defect, maintenance and servicing, driver records, fatigue and work-rest, mass and loading, dangerous goods where applicable, incidents and notifiable occurrences, chain of responsibility parties and duties, safety management system elements.

**Credential types.** Heavy vehicle licence by class, dangerous goods driver licence, medical certificate with its scheme-specific interval, fatigue management training for basic and advanced schemes, load restraint training, accreditation induction signed, forklift, first aid, police check where a contract requires it.

**Document templates.** Safety management system manual mapped to the Safety Management System Standard 2026, chain of responsibility plan, fatigue risk management plan, maintenance management plan, mass management plan, load restraint procedures, driver handbook, notifiable occurrence report, contractor carrier agreement schedule.

### Rules specific to this pack

**Heavy Vehicle Accreditation is the centre of this pack.** The amended Heavy Vehicle National Law and the HVA scheme took effect on 1 August 2026, and from that date the NHVR can no longer grant new accreditation under the old National Heavy Vehicle Accreditation Scheme. Entry to HVA is General Safety Accreditation, which requires an audit verifying that the operator's safety management system complies with the Safety Management System Standard 2026. The standard has five broad components, maintenance accreditation requirements sit in Schedule 2 as GSA-MAP, and fatigue accreditation requirements sit in Schedule 1 as alternative compliance. Auditors work to the National Audit Standard using the Present, Suitable, Operating and Effective method from 1 August 2026.

That gives SafeBase an unusually clean specification to build against. Model the safety management system as a structure of elements mapped to the standard's components, attach the customer's own evidence to each element, and show coverage, gaps and staleness. Then produce the audit pack in the order the auditor works. The PSOE method is the detail that makes this credible: for each element, the system should be able to show that a control is present, suitable, operating and effective, which maps to a document, a scope statement, a record of use and a verification record.

**Chain of responsibility.** The primary duty applies to every party in the chain, not only the driver, and a breach does not depend on failing a prescriptive rule. Capture which party roles the business holds, the duties that attach to each, and the reasonable steps evidence. Executive due diligence is a separate record, because directors carry personal liability and that is usually why this buyer is reading.

**The five audit evidence categories.** Fatigue and work-rest records including breaches and exemptions, electronic work diary data, pre-start and defect close-outs, video evidence, and mass records. These are the pack. Build them as a named evidence pack definition with retention set correctly per category.

**Fatigue blocks at allocation.** Allocating a fourteen-hour run to a driver with four hours remaining is refused at the point of allocation, not flagged afterwards. This is the single most impressive thing in a transport demo.

**Fitness to drive.** From 1 July 2026 drivers carry a duty not to drive while unfit. A fit-for-duty declaration per shift, recorded, with the ability to stand a driver down.

**Work diary.** SafeBase holds no NHVR approval for an electronic work diary and must never imply otherwise. Read from the approved diary the operator already runs. Keep the current honest-limit wording on the site; it is a genuine trust asset.

**Blocking rules.** No dispatch without a current licence, medical and fit-for-duty declaration. No dispatch of a vehicle with an open critical defect. No allocation exceeding remaining work hours. No dangerous goods load without the matching licence.

**Evidence packs.** HVA entry and surveillance audit pack built to PSOE, chain of responsibility due diligence pack, customer and prime contractor assurance pack, insurer pack, notifiable occurrence pack.

### Where SafeBase wins here

An auditable safety management system is exactly what SafeBase is, every operator seeking accreditation now needs one, the standard is published, and selling it needs no regulator approval. The transition is live right now and most operators are sitting on module paperwork built for a different test.

Build the gap view first: upload what you have, see what the standard requires, see what is missing. That is a self-serve diagnostic that sells the product before anyone talks to you, and it is the single highest-leverage screen in the entire build.

## Section 9. Healthcare and aged care

**Buyer.** Quality manager, clinical governance lead or owner-operator. Three distinct sub-profiles with different obligations: residential aged care, NDIS and home care, allied health. Keep them separate; merging them produces a product that is wrong for all three.

**Billing unit.** Beds for residential, active participants for home care and NDIS, practitioners for allied health.

### Loaded on day one

**Registers.** Reportable incidents, general incidents, complaints and feedback, restrictive practices, worker screening and registration, training and competency, quality indicators, continuous improvement plan, policies, infection prevention and control, chemicals, plant and equipment, emergency and business continuity, lone and community worker.

**Credential types.** Practitioner registration across the registered professions with conditions, undertakings and notations flagged. Worker screening clearance with its five-year expiry. NDIS worker screening. Working with children check by state. Police check. Statutory declaration where screening is pending. Influenza and other required immunisation status recorded as a status, not as clinical detail. Manual handling, infection control, medication competency, restrictive practices training, first aid and CPR.

**Document templates.** Quality management system documents mapped to the Quality Standards, incident management policy, restrictive practices authorisation records, behaviour support plan linkage, continuous improvement plan, emergency and disaster management plan, infection control plan, complaints policy, worker screening policy, service agreement compliance checklist.

### Rules specific to this pack

**The clock is the product.** Awareness time is captured separately from occurrence time, and the countdown runs from awareness, because that is the test applied. The clock board is the most consequential screen in SafeBase and should be built with the most care.

**Standards apply by registration category.** This is already recorded as a correction to edition 2.0 and it is the most commonly misunderstood thing in the sector. Categorise the provider at onboarding, apply only the standards that category attracts, and keep an effective-dated legacy view so evidence recorded against the earlier eight standards is preserved rather than rewritten.

**The Aged Care Act 2024 and Support at Home.** The Act commenced 1 November 2025 with the strengthened Quality Standards. Support at Home started the same day. Registered providers carry obligations that extend to responsible persons and to workers, and remain responsible for subcontracted services, with notification duties for associated provider arrangements. Build the associated provider register and the notification clock, because most systems ignore it.

**Support at Home administrative obligations.** Providers must publish pricing on My Aged Care and on their own website, with price caps from 1 July 2026, and must give participants a monthly statement showing available funds, spending and unspent amounts. The Commission is running prudential reviews focused on financial management, pricing and reporting compliance. SafeBase is not a billing system and should not try to be, but it should carry the obligation register, the evidence that the obligation was met, and the clock for each recurring one. This is also where your Wayly domain knowledge is worth the most.

**Separation of drafting and submission.** One person drafts a reportable incident notification and a different person submits it, mirroring how the regulator portals work and satisfying 3.5.

**Registration verification.** A scheduled check against the public register with a stated service level, not a claim of live verification. The current site wording on this is correct and honest; keep it.

**Worker safety is the gap in clinical systems.** Lone and community worker check-ins, occupational violence incident types, manual handling, and psychosocial exposure from exposure to distressing events. Clinical systems do not do this, which is precisely why SafeBase sits beside one rather than competing with it.

**Blocking rules.** No shift allocation without current registration and screening. No restrictive practice without current authorisation and a linked behaviour support plan. No community visit without a check-in schedule attached.

**Evidence packs.** Quality Standards evidence pack by category, reportable incident pack, complaints and open disclosure pack, prudential and governance pack, NDIS audit pack, insurer pack.

### Where SafeBase wins here

The heaviest compliance load of the five industries and the clearest consequence for failing. The clock board plus the standards-by-category mapping is a defensible product. The risk is sales cycle length and procurement, so price and package for a quality manager with a budget rather than an owner with a credit card.

## Section 10. Retail

**Buyer.** Operations manager across a store network, or a franchisor pushing a standard down to franchisees. Single-site operators buy rarely and buy on price.

**Billing unit.** Stores.

### Loaded on day one

**Registers.** Store checks, incidents including customer and third-party incidents, lone worker check-ins, inductions, training, age-restricted sales refusals, chemicals, plant and equipment, contractors and cleaners, policy acknowledgements, food safety where a food counter exists.

**Credential types.** RSA where alcohol is sold, tobacco and vaping sales training, food safety supervisor and handler training where food is handled, first aid, fire warden, manual handling, cash handling and robbery response, forklift for distribution.

**Document templates.** Store emergency plan, opening and closing procedures, cash handling procedure, aggression and robbery response procedure, lone worker procedure, manual handling procedure, cleaning schedule, contractor induction, customer incident report in a form an insurer accepts.

### Rules specific to this pack

**Induction travels with the worker.** A casual moving to a second store completes the local part only. This is the retail-specific feature that matters most, because turnover is the defining operational fact of the industry.

**Remote and isolated work.** The model WHS Regulations carry a specific duty for remote or isolated work. Check-ins with timed escalation through a named chain, a manual fallback when delivery fails, and a complete timestamped log. Be explicit in the product, as you already are on the site, that this is not a monitored security service.

**Work-related violence as a psychosocial hazard.** Customer aggression is the dominant psychosocial exposure in retail and it is now enforceable everywhere. Load violence and aggression, plus remote or isolated work, as default hazard categories, and connect aggression incidents to the psychosocial trend view so a store with a pattern surfaces.

**Roster compliance.** A shift rostered to someone not inducted or not credentialed shows as non-compliant before the shift, not after an injury.

**Customer and third-party incidents.** A distinct record type from worker incidents, with photographs, witnesses, a CCTV reference and an export an insurer will accept. Slip and fall claims are the retail version of a notifiable incident and no WHS platform handles them well.

**Age-restricted sales.** Refusal logs and staff training currency for alcohol, tobacco and vaping, with the refusal log usable as evidence in a licensing matter.

**Food where there is food.** If the store has a deli, bakery or hot food counter, the hospitality pack's 3.2.2A obligations switch on for that store only. This is the clearest case for the multi-profile support in 3.1.

**Network view.** Every store with its compliance position, outstanding actions and policy acknowledgements, plus a directive head office can push to all stores and track to completion. This is what a franchisor buys.

**Blocking rules.** No roster of an uninducted worker. No close shift without a check-in schedule. No age-restricted sales shift without current training.

**Evidence packs.** Franchisor compliance pack, insurer pack for a customer claim, licensing pack, regulator response pack, head office network report.

### Where SafeBase wins here

Retail buys on operational consistency rather than compliance fear, so the network view and the shared induction are the product. The franchisor is the real customer: one sale puts SafeBase into every store in the network, which makes this the best vertical for the Network tier and the worst one for selling single sites.

## Section 11. The regulatory content library

This is the asset that makes the industry packs possible and it is the thing a competitor cannot copy quickly, because it is slow careful work rather than code.

**Structure.** Every obligation is a record with: a short plain-English statement, the jurisdictions it applies in, the industry profiles and activities that trigger it, its source with a citation and a link to the regulator's own page, the date the source was last checked, what evidence satisfies it, any clock attached, and what SafeBase does about it.

**Rules for the library.**

Every obligation cites a regulator, a statute, a regulation, a standard or a code. Never a consultant's blog, never a competitor's content marketing, never a figure from memory. Where sources disagree, record both and mark the obligation as unsettled rather than picking one silently.

Every obligation carries a last-checked date, shown in the product. A date is a trust signal and an undated claim is worth nothing to a buyer who is about to rely on it.

Nothing is generated into this library by a language model without review. The model may draft and may map a customer to existing obligations, but a new obligation record is written by a person. The whole product rests on this content being right, and this is the one place where speed is the wrong trade.

**Jurisdictional scoping from the start.** Do not build for the model WHS laws and bolt on Victoria later. Victoria runs separate OHS regulations, Western Australia has its own adopted form, and the Northern Territory has its own silica code. Make jurisdiction a dimension of every obligation on day one.

**Change tracking.** A change record has an effective date, what changed, who it affects, what the customer must now do, and what SafeBase changed in their system. The customer-facing output is a short notice naming the change and its impact on them specifically, plus a log they can produce at audit showing when their system was updated.

**The current change set worth loading first**, because it is what buyers are reacting to right now: psychosocial hazard obligations enforceable in every jurisdiction with full effect from 1 December 2025 and active enforcement through 2026; Victoria's separate psychological health regulations; NSW section 26A making approved codes enforceable benchmarks from 1 July 2026; expanded incident notification covering events risking mental health; silica worker registration within twenty-eight days; compulsory hearing tests from 1 January 2026; workplace exposure limits replacing workplace exposure standards from 1 December 2026; unions able to initiate civil penalty proceedings in NSW from 1 March 2026; industrial manslaughter active in most jurisdictions; NSW treating AI and digital work systems as an explicit WHS duty; the HVA scheme from 1 August 2026; the Aged Care Act 2024 and strengthened Quality Standards from 1 November 2025; Support at Home price publication from 1 January 2026 and price caps from 1 July 2026.

**The AI duty applies to SafeBase too.** NSW has made AI and digital work systems an explicit WHS duty. A customer's regulator may one day ask how SafeBase reached a conclusion that affected a worker. Log every AI-assisted decision with its inputs, the model, the version and the output, make every AI output reviewable and overridable by a person, and never let an AI output be the sole basis for a blocking decision. Build this now; retrofitting an audit trail is painful.

## Section 12. Acceptance checks

Release gates, not a wish list. A build that fails any of these is not released.

**Foundations.** A document generation job that exceeds its timeout fails the job and leaves the draft empty, with a visible retry, and never writes an error message as a document body. An empty account shows an em rule for every score and never a number. A user on one industry profile cannot see another profile's documents, registers, navigation items, search results, counts or greyed titles, verified by direct API calls and not only through the interface. An offline capture made before expiry and synced after is accepted; one made after expiry is rejected, retained as a local draft and surfaced to the user. Submitting the same record twice on reconnect creates one record.

**Clearance and blocking.** The same clearance query returns the same answer to the roster, the dispatch board, the induction scanner and the API. A non-compliant assignment is refused by the API when the interface is bypassed. An override requires a typed reason, expires with the shift, notifies the nominated officer and appears in a log that cannot be edited or deleted by any role including the account owner.

**Separation of duties.** The user who closed an action cannot verify it, in the interface and through the API, and the refusal message explains why and names who can.

**Documents.** An issued record cannot be altered. A correction creates an amendment referencing the original. A document issued before a brand change still renders with its original brand. Every generated document carries the customer's logo on every plan including trial.

**Evidence packs.** Every pack prints correctly at A4 with no clipped tables, no orphaned headings and no missing page numbers. Test on paper. A pack with a missing section says so on the page rather than omitting it silently.

**Clocks.** Awareness time and occurrence time are stored separately and the countdown uses the one the scheme requires. A clock escalates before expiry, not after. Changing a timezone does not shift a historical deadline.

**Psychosocial.** A work group with fewer than five responses cannot be reported on, and no role including the account owner can lower that threshold or reach an individual response.

**Onboarding.** A new account reaches a working, populated, industry-correct system in under one hour with no SafeBase staff involved, ending on a real artefact generated from the customer's own data. Time this with a stopwatch on a real signup, in each of the seven profiles.

**Billing boundaries.** A spreadsheet import never creates a billable peak without explicit confirmation. Draft and archived records do not consume a billable slot. A driver counts once across depots. Compliance functions keep working during a billing dispute.

**Accessibility.** Every text token at or above 4.5:1 on its ground in both themes, verified by script. Every screen operable by keyboard. No state conveyed by colour or motion alone.

**Content.** No em dash appears anywhere in the product or the site. No heading is in title case except the 11px sidebar group header. No banned phrase from section two appears in any string.

## Section 13. Build order

Hand Emergent one numbered block at a time. Do not move on until the acceptance check for that block passes.

**Stage zero, before anything else.** Fix document generation per 3.7. Fix the empty-state score. Fix the industry gating leak server side. Remove the global title-casing function. Reconcile the two unsettled public claims in the decisions log, the trades sidebar destination count and the template and Academy module counts. None of this is new building and all of it is currently shipping.

**Stage one, foundations.** 3.1 tenancy and profiles, 3.2 people, 3.3 credentials and clearance, 3.4 the five document objects, 3.5 actions and separation of duties, 3.6 clocks, 3.8 offline and sync, 3.9 API and export. Nothing else starts until these pass.

**Stage two, the core that every industry uses.** Incident and near miss, hazard and risk, corrective actions, audits and inspections, documents and policies, training and credentials, inductions, reporting and dashboards.

**Stage three, the advantage layer.** 5.1 onboarding without an implementation project, 5.4 evidence packs, 5.3 psychosocial. These three are the reason to choose SafeBase and they should not be last.

**Stage four, the first industry pack in full.** Transport, for the reasons in section eight. Build the HVA gap view as a standalone self-serve diagnostic that works before signup.

**Stage five, the remaining four packs in parallel.** Trades, healthcare, hospitality, retail. These are largely configuration over stage one and two, which is why the order matters less here.

**Stage six, work control and people depth.** Risk assessment tools, permits, plant and assets, chemicals, lone worker, contractor management, health monitoring, injury management, safety observations, toolbox talks, emergency and drills.

**Stage seven, governance.** Board packs, regulator pipelines and interactions, 5.6 legislative change tracking, measure library and custom dashboards.

**Stage eight, the four from the old skip list.** Visitor management first, it is the cheapest. Then quality and non-conformance, environment and emissions, enterprise risk.

**Mapping to the earlier twenty-two prompts.** Prompts one to seventeen map to stages one, two and six. Prompts eighteen to twenty-two, the missing-modules workstream covering injury and return to work, permits, safety observations, health monitoring, meetings and drills, map to stage six. Everything in stages three, seven and eight is new scope from this brief.

## Section 14. Verification record

What was checked against primary sources, and what needs your decision.

### Confirmed against the regulator's own material

**Heavy Vehicle Accreditation.** The NHVR states the updated Heavy Vehicle National Law and the new HVA scheme take effect on 1 August 2026, and that from that date the NHVR no longer has authority to grant any new NHVAS accreditation. General Safety Accreditation is mandatory for entry and requires an audit verifying the operator's safety management system complies with the Safety Management System Standard 2026. The standard has five broad components. Maintenance requirements sit in Schedule 2 as GSA-MAP and fatigue requirements in Schedule 1 as alternative compliance. Auditors use the Present, Suitable, Operating and Effective method from 1 August 2026. Your transport page headline is accurate.

**Standard 3.2.2A.** Three management tools, category one businesses implement all three, category two need a food safety supervisor and food handler training only. Records must be made each day prescribed activities are carried out and kept at least three months. Substantiation by other suitable means, including physically demonstrating an activity, is permitted.

**Psychosocial, codes of practice, silica, noise and exposure limits.** All as stated in section eleven, from Safe Work Australia, state regulator and law firm briefing material.

**Mitti.** SafetyCulture rebranded on 11 August 2026 with AI agents and benchmarking, and has stated plans for industry-specific modules with three in testing.

### Three things on your site that need a decision

**1. High risk construction work categories: your pages contradict each other.** The trades page says eighteen categories, nineteen in Victoria. The resources section publishes a guide titled "The 19 HRCW Categories" citing regulation 299. SafeWork SA publishes eighteen. Other guides publish nineteen. One of your two pages is wrong and a prospect in the trade will notice. Resolve it from the regulation text per jurisdiction, store it as data, and stop printing a national count anywhere.

**2. The allergen claim needs rework.** The hospitality page says "the eleven declared allergens" and ties the product to plain English allergen labelling being fully enforceable since 25 February 2026. The end of the stock-in-trade period is reported variously as 25, 26 and 27 February 2026 depending on source, so pick one and cite it. The larger issue is scope: plain English allergen labelling governs packaged food labelling, while most hospitality buyers serve unpackaged ready-to-eat food where the duty is to declare allergen information on request. And the prescribed names now require individual tree nuts, molluscs and individual cereals to be declared separately, so a flat count of eleven no longer describes the requirement. Rewrite this one carefully, because allergens are the subject where a hospitality buyer will test whether you know your material.

**3. The fines statistic in Resources contradicts a decision you have already made.** The guide titled "WHS Fines for Small Builders in 2025" claims average WorkSafe fines for sub-fifty-worker builders have risen eighteen per cent year on year. The decisions log already records that anchoring on average prosecution figures is a mistake because an adviser will check, and that the median is materially lower than the average. The figure is also unsourced and the title now carries last year's date. Replace it.

### One more thing worth fixing

Four of the five industry pages carry feature cards whose body text reads as a sentence fragment continuing the heading: "Work Diary Records / pulled in from the approved diary you already run", "Restrictive Practices / with authorisation status", "Lone Worker Check Ins / with timed escalation", "Cleaning, Pest and Supplier Records / each with its own schedule and sign off". Beside the complete sentences in the other cards they read as unfinished. Rewrite them as full sentences; the content document covers this.
