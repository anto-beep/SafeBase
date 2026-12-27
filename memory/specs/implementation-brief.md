# SafeBase build and implementation brief

**Version 1.0. Compiled 9 December 2026.**

Combines two research deliverables into one implementation document for Emergent:

1. SafeBase: AI, automation and data intelligence in WHS software, and where durable advantage sits
2. Mitti (formerly SafetyCulture): competitive teardown and strategy for SafeBase

It is written to be handed to a builder. Every section states what to build, why, and how it is judged done. Where a regulatory fact has not been verified against a primary regulator source, it says so and names what to check first. Build nothing on an unverified obligation.

---

## 1. How to use this document

- Sections 4 to 9 are the horizontal platform. Build once, use everywhere.
- Section 10 is the five industry packs. These are the product. They are where SafeBase wins or loses.
- Section 15 is the acceptance test set. Treat each test as a release gate, not a wish.
- Section 16 lists what must be verified before a line of code depends on it.

Evidence labels used throughout, carried from the research:

| Label | Meaning |
|---|---|
| [Verified] | Read on a primary source (vendor documentation, help centre, regulator or legislation page) during research in December 2026 |
| [Vendor claim] | Vendor marketing, not independently tested |
| [User-reported] | Verified review platform or a named reviewer's first-hand account |
| [Secondary] | Third party, including competitor blogs. Treated with suspicion |
| [Inference] | Analysis, not fact |
| [Unverified] | Carried from prior work and not re-checked. Must be confirmed before build |

---

## 2. The strategic frame, stated plainly

The brief was "match Mitti feature for feature". The research says that is not a sound strategy for a pre-revenue solo founder, and the reason is arithmetic rather than ambition.

Mitti has more than two million frontline workers across 80,000 organisations [Vendor claim, August 2026], thirteen or more product areas, weekly mobile releases through 2026 [Verified, App Store], a free tier for up to 10 users [Verified], and it also sells hardware, consumables and insurance. It still has five significant features sitting in early access. Chasing parity guarantees SafeBase is a worse copy of a product that ships faster.

What the research also found is more useful than a feature list. Against Australian WHS obligations, Mitti has almost nothing beyond templates:

| Australian WHS need | Mitti status, December 2026 |
|---|---|
| Risk register with controls and control effectiveness | Templates only. No register object found |
| Jurisdictional notifiable incident rules | Not found. "Notifiable status" appears only as a field in a community template |
| Regulator-ready evidence packs | Not found. Closest are PDF reports and exports |
| Consultation records as a WHS duty | Not found |
| Psychosocial hazards | Not found as a feature |
| Licence verification against issuing authorities | Not found. Credentials are uploaded and approved manually |
| Heavy Vehicle Accreditation SMS Standard 2026 | Not found |
| Aged care quality standards | Not found |
| FSANZ food safety standards | Templates and sensors only. No rule engine found |
| Workers compensation and return to work | Not found |
| Permits to work | Not found as a module |
| Chemicals and SDS register | Not found |

Absence of evidence in a help centre that detailed is strong evidence of absence [Inference], but it is not proof. Re-check before any buyer conversation.

Mitti's industry pages are also thinner than they look. Only Mitti Manufacturing, launched 16 November 2026, shows genuinely different product behaviour (central product tolerances, tablet checks graded against spec, signed and locked records, auto-issue on out-of-spec, downtime by reason). Construction adds two early access objects, Project Overview and Sign On. Hospitality, retail, transport, healthcare and aged care show no evidence of distinct fields, rules or workflows. They are the same platform with templates, sensors for food temperature and telematics for fleets [Verified and Inference].

So the strategy is:

**Parity on a narrow core. Superiority on Australian compliance depth. Integrate rather than rebuild everything else.**

The positioning line to build towards is "ready for the inspector on day one." It is concrete, it is tied to a shippable artefact (the evidence pack), and it is harder for Mitti to claim than "AI-powered".

### On the four stated wishes

| Wish | Verdict |
|---|---|
| More AI | Commodity. Include it, label it as draft, do not lead marketing with it. Mitti includes an AI Assistant on every plan, EHS Insight and Sitemate expose MCP connectors, EcoOnline shipped "ask my data anything" in July 2026 |
| Insights from data | Partly defensible, only as Australian-specific deterministic leading indicators tied to obligations. Generic charts and AI summaries are commodity |
| More automation | The most defensible of the four, if each automation targets a named Australian obligation and works with no configuration on day one |
| Natural-language querying of own data | Commodity as a feature. Defensible only as a governed, cited, auditable answer layer. For SMB buyers it sits behind reporting and evidence packs as a purchase driver |

### Do not build

- Computer vision PPE or hazard detection. Needs cameras, edge infrastructure and liability exposure, and does not fit SMB budgets.
- Injury or SIF prediction models. No published validation exists anywhere in the category, and SafeBase will not have the data volume.
- Cross-customer anonymised benchmarking. Mitti has 80,000 organisations and its 5 Star Benchmarking is still early access.
- Open-ended text-to-SQL chat. See section 7 for why.
- Autonomous agents that change records without sign-off. Ideagen's Mazlan is explicitly read-only, and that is the correct default.
- Workers compensation claims management. Insurers and state schemes own it.
- Lone worker duress monitoring. Needs a 24/7 monitoring centre.
- Training authoring at EdApp scale. Mitti ships 1,000-plus editable courses.
- Telematics and sensor hardware.
- Insurance.
- An MCP server in year one. Add it later, on top of the metrics layer, never before it.

---

## 3. Clear these before building anything new

From the project decisions log, four blockers and two unreconciled claims. Nothing in this document should ship ahead of them.

| # | Item | Required state |
|---|---|---|
| 1 | AI document generation times out at 35 to 60 seconds, returns 503, and still saves a document whose body is an error message | Generation route moved to an async job with a queue, a progress state, and a hard rule that a failed generation never persists a document. Retry with backoff. Surface "still working" rather than a timeout |
| 2 | Compliance score showed 75 on an empty account | Empty states show an em rule until at least three real inputs exist. No score is ever computed from defaults |
| 3 | Industry gating leaks in the UI. API returns 403 correctly, the sidebar does not know. Healthcare also showed construction documents | Navigation rendered from the server capability response. Search scope enforced before returning titles, counts or suggestions, because a count or a greyed title still discloses that a record exists |
| 4 | Two unreconciled public claims: trades sidebar counted at both 51 and 42 destinations; 243 templates and 88 Academy modules not matched against released, verified items | Both settled and documented before either number is used publicly |

Add one more, raised by the Mitti research:

| 5 | SafeBase primary colour #4338ca is very close to the indigo a third-party scraper attributes to Mitti (#4A42C8) | Inspect mitti.com CSS directly and confirm. If it holds, change SafeBase's primary. A buyer comparing the two side by side will see the same colour, and SafeBase will read as derivative of the market leader. This contradicts a settled decision in the log, and it is worth reopening for this reason alone |

---

## 4. Core platform parity build

This is the floor. Difficulty is for a solo founder on a low-code platform: L low, M medium, H high.

| Capability | Priority | Difficulty | Build note |
|---|---|---|---|
| Template builder: questions, response sets, conditional logic, scoring | Table stakes | M | Add a field Mitti does not have: a regulation tag per question, so a report can cite what each item satisfies |
| Mobile inspection run: photos, signatures, voice notes | Table stakes | M | |
| Offline conduct and sync | Table stakes | H | The hardest parity item on low-code. Test the platform's offline support before committing to anything else. Entitlement rechecked at sync, not at capture, so an offline write arriving after expiry is rejected cleanly, kept as a local draft and never silently dropped. Idempotency keys prevent duplicate submission on reconnect |
| PDF report | Table stakes | M | Configurable layout. This is Mitti's single most repeated weakness. See section 9 |
| Issues and hazard reporting, including a public QR route with no login | Table stakes | L | Mitti has this and it matters for contractors and visitors |
| Actions: owner, priority, due date, escalation, evidence of closure | Table stakes | L | Add a verification step. Closer and approver are never the same person |
| Investigations: timeline, people involved, immediate actions, contributing factors, root cause | Table stakes | M | Mitti's default statuses are gathering evidence, analysing root cause, remediating, closed. Match and then add notifiable incident logic from section 5 |
| Schedules: recurring, multi-site, sub-schedules, time zones, missed handling | Table stakes | M | |
| Credentials register: type, issue and expiry dates, approval status, version history, bulk upload | Table stakes | L | Reminder cadence per section 5, not the thin 30/14/7 pattern |
| Documents: folders, labels, version control with restore, expiry with owner notification, acknowledgement tracking, QR | Table stakes | M | Mitti cannot restore an old version. Ship restore |
| Broadcast with acknowledgement tracking (Mitti calls it Heads Up) | Nice to have | L | |
| Analytics: dashboards, filters, CSV export | Table stakes | M | |
| Sites, groups, roles, permission model | Table stakes | M | Clearance enforced at the data layer so a non-compliant assignment is blocked when made, not reported afterwards. Override needs a typed reason, is shift-limited, notifies officers and is permanently logged |
| Asset register with types, QR, pre-starts | Table stakes for trades and transport | M | Section 6 |
| Preventative maintenance by time or usage | Nice to have | M | Mitti's is still early access |
| Contractor prequalification and onboarding | Nice to have | M | |
| Site sign-on register | Nice to have, construction | M | |
| SSO | Later | M | Mitti moved enforced SSO to Enterprise on 12 August 2026. Not a day one need for SMB |
| Webhooks and documented API, or Zapier and Make at minimum | Table stakes | M | SMB integration expectation |
| AI template and SWMS drafting, labelled as draft | Nice to have | L to M | Cheap with an LLM API. Its absence will be noticed |
| AI issue creation from photo or voice | Nice to have | M | |
| Australian data residency statement, ISO 27001 roadmap | Table stakes (statement) | L statement, H certification | Section 12 |

### Document model, carried from the decisions log

Five distinct objects, each with its own lifecycle, permissions and retention: template, draft, issued record, regulator form, evidence pack. An issued record is immutable; a correction creates an amendment. A document issued before a rebrand keeps its original brand and version. Generated documents carry the customer logo, never a SafeBase logo, on every tier including trial and free.

---

## 5. The Australian compliance layer

This is the differentiator. Nothing here was found in Mitti, and international vendors map to OSHA and ISO and will not carry the editorial cost of Australian jurisdictional maintenance for a market this size [Inference]. The moat is not any single obligation. It is the maintenance burden.

### 5.1 Notifiable incident triage, jurisdiction aware

**Build it deterministic. No AI in the decision path.** A wrong answer here contributes to a prosecution.

- A decision tree per jurisdiction. Start with ACT, NSW, Victoria and Queensland, then South Australia, Western Australia, Tasmania, Northern Territory and the Commonwealth.
- Asks the right questions in order, then states an outcome: "this is likely notifiable to WorkSafe ACT", with the reason, the regulator's contact route, the timing requirement, and the site preservation duty.
- Starts the record-keeping clock and creates the record obligations as actions.
- Stores the jurisdiction, the questions asked, the answers given, the rule version applied and the timestamp. Never rewrite a historical determination when a rule changes underneath it.
- Output is a decision support draft requiring named human confirmation, never an automatic notification to a regulator.
- Must handle the 2026 change that incident notification now covers events risking mental health [Unverified, confirm against each regulator].

**Verification required before build:** jurisdictional notifiable incident definitions and the 2026 amendments were not re-verified in the research. Confirm each against the regulator's own published material, and have the rule set reviewed by a WHS lawyer before it is relied on.

### 5.2 Risk register with hierarchy of controls and control effectiveness

Mitti has a Risk Control Matrix template that rates likelihood, impact and control effectiveness, but no register object [Verified].

- Hazard, inherent risk rating, controls recorded against the hierarchy of controls (elimination, substitution, isolation, engineering, administrative, PPE), control effectiveness, residual risk, review date, owner.
- Controls are first-class records, not free text, because section 5.3 depends on them.
- Risk matrix configurable per customer, with a sensible Australian default.
- Review cadence with escalation when a review lapses.

### 5.3 Incident to failed control cross-reference

Regulators ask "what control failed, and what did you change?" Nothing in the category answers it for SMBs. myosh has AI bowtie analysis, but that analyses bowtie quality, not incident-to-control failure [Verified].

- When an incident is recorded against a hazard, surface the controls that were supposed to be in place.
- The investigator marks which control failed and why: absent, inadequate, not followed, defeated.
- The corrective action is linked to the control, not just to the incident.
- The register shows control failure history, which feeds the effectiveness rating.

### 5.4 Consultation record generator

Consultation is a duty under the model WHS Act and a recurring evidence gap. Not found anywhere in the research.

- From a toolbox talk, meeting or voice note, produce a structured consultation record: who was consulted, what matter, views raised, how they were considered, the outcome, and the link to the hazard or change.
- Speech to text plus structured summary, with mandatory human sign-off before the record is issued.
- Attendance capture by QR or name list.
- Rolls into the evidence pack.

### 5.5 Psychosocial module

The strongest regulatory wedge. Enforceable in every Australian jurisdiction with full effect from 1 December 2025, and regulators moved from education to enforcement through 2026. NSW had 20 dedicated psychosocial inspectors as at March 2026 [Unverified, carried from prior work]. Incumbents serve it thinly because it needs survey instruments, consultation records and control evidence rather than another register. myosh offers a psychosocial module using Skodel [Secondary]. No control-effectiveness loop was evidenced anywhere.

Build the loop, not the register:

1. Survey instrument with a configurable cadence. Investigate People at Work and comparable validated instruments, and confirm licensing terms before embedding any instrument.
2. Results link to named psychosocial hazards, not to a generic score.
3. Controls recorded against each hazard, using 5.2.
4. Re-survey on the cadence.
5. Show the movement between surveys, per hazard, per site, with the controls introduced in between.
6. Minimum response thresholds before any site-level result is shown, so individuals cannot be identified.
7. Consultation records (5.4) attached as the evidence that workers were involved in identifying and controlling the hazard.

Handle this data with care. Aggregate only. Never expose free-text responses to site managers without an explicit, logged decision.

### 5.6 Evidence pack assembly

The highest-value single feature in this document. It answers the most repeated complaint in the category and the scariest moment for an SMB owner.

One click assembles, for a date range plus a scope (site, hazard, incident, obligation, or a named audit):

- Every relevant record: inspections, issues, actions, incidents, investigations, risk assessments, consultation records, training completions, credential currency, document versions, maintenance records.
- A contents page with page numbers.
- An "as at" timestamp on every page.
- Document version history for every document included.
- Gaps named explicitly rather than hidden: "no air monitoring records found for this period".
- Output as an indexed, paginated PDF, plus a ZIP of source files.
- Reproducible: regenerating the same pack for the same scope and date range yields the same content, and every generation is logged.

Three starting presets: inspector notice, scheduled audit, incident bundle. Then the industry presets in section 10.

### 5.7 Credential and licence currency, done properly

- Long-lead reminders. The 30/14/7 cadence carried from the ChatGPT pricing document is too thin for AHPRA renewal, high risk work licences and five-year worker screening. Use 180 and 90 day warnings for long-lead items, then 30/14/7.
- Clearance before job: "Jo's high risk work licence expires three days before the Tuesday crane lift." Not found anywhere in the research. It converts passive expiry tracking into a prevented breach.
- Blocked assignment at the data layer when a clearance is missing or lapsed, with the logged override described in section 4.
- Licence verification against issuing authorities is a genuine gap in the market, but verification routes differ by authority and many have no public API. Scope this as a research task, not a build commitment. Do not promise verification until a route is confirmed per authority.

### 5.8 Regulatory change watch

Ideagen claims regulatory change to procedure mapping, but its examples are OSHA and ISO [Vendor claim]. No Australian equivalent found.

This is high difficulty and ongoing editorial effort rather than a one-off build. Start narrow:

- A maintained list of Australian instruments relevant to the five industries, with effective dates.
- When an instrument changes, flag every customer document that references it and every register entry affected.
- Known 2026 changes to seed it with, all [Unverified] except where marked:
  - Workplace Exposure Limits replaced the Workplace Exposure Standards list from 1 December 2026. 33 non-threshold genotoxic carcinogens no longer have a numerical limit. Diesel particulate matter has a new 0.01 mg/m³ limit. 15 model codes revised 12 November 2026. Victoria has a 15-substance transition list to 1 December 2029. Phosphine, methyl bromide, grain dust and flour dust limits not yet commenced [Verified, Safe Work Australia].
  - NSW section 26A from 1 July 2026 making approved codes of practice enforceable benchmarks.
  - Compulsory hearing tests from 1 January 2026.
  - Silica worker registration within 28 days.
  - Unions able to initiate civil penalty proceedings in NSW from 1 March 2026.
  - NSW Work Health and Safety Amendment (Digital Work Systems) Act 2026: assent 18 February 2026, but the core amended section 19 and new section 21A duties commence only on proclamation. As at 24 August 2026 only Schedule 1 items 7, 9 and 11 were recorded as commenced, and as at 12 October 2026 no proclamation had been made and no start date announced [Secondary]. Treat the duty as enacted, likely to commence, and not yet proven in force. Do not build marketing on it.

---

## 6. Asset management

The user flagged this specifically. Here is what Mitti actually does, and what SafeBase needs.

### What Mitti does [Verified unless stated]

- User-defined asset types with up to 200 custom fields per type. Asset photo, site assignment, bulk CSV import one type at a time.
- An "asset question" in any template ties an inspection to an asset. Asset-based schedules up to 10,000 assets. Scheduled inspections can be started offline from the asset profile.
- Readings: odometer and runtime captured via inspection number questions, connected GPS or telematics. Telematics syncs every 10 minutes. Custom asset fields cannot be used as readings.
- Telematics partners documented: Samsara, Geotab, AT&T fleet. Others listed by third parties.
- Preventative maintenance: programs group plans, plans trigger on usage or time, whichever comes first. Statuses flag due, approaching and missing data. A public maintenance API exists. Still early access in late 2026.
- Utilisation charts and analytics filtering by asset and asset type.
- Marketing claims work order management, but no help centre article describes a work order object. Treat work orders as actions or inspections relabelled until proven otherwise [Inference].

### What Mitti does not evidently do

Depreciation, purchase cost and total cost of ownership, parts and spares inventory, downtime logging for general assets (only in Mitti Manufacturing), hierarchical parent and child assets, plant risk assessment workflows aligned to WHS Regulation plant duties, registrable plant tracking. NFC was not confirmed.

### SafeBase minimum viable asset module

| Feature | Note |
|---|---|
| Asset types with custom fields | Fewer than 200 is fine. Ship industry defaults |
| Site and location assignment | |
| Parent and child hierarchy | Mitti does not evidently have it. A vehicle with a trailer, a kitchen with appliances, a site with plant |
| QR label generation and printing | Scan to open the asset, scan to start the pre-start |
| Pre-start checks linked to the asset | |
| **Do not operate lockout** | When a critical pre-start item fails, the asset status changes and the next pre-start is blocked until cleared by a named person. Not found in Mitti. This is the standout differentiator in the module |
| Service due by date or hours, whichever comes first | |
| Service history, immutable | |
| Document attachments | Manuals, registration, plant risk assessment, test and tag certificates |
| Defect register per asset, with clearance | Feeds transport accreditation evidence |
| Readings by manual entry, CSV import or API | Do not build telematics integrations. Say "import readings by CSV or API; we track the compliance, not the GPS" |

### Industry extensions that beat Mitti

| Industry | Extension |
|---|---|
| Trades and construction | Registrable plant flags, design registration and item registration numbers, plant risk assessment linked to the asset, high risk work licence required to operate |
| Transport and logistics | Heavy vehicle daily checks, defect recording and clearance tied to accreditation evidence, roadworthiness and inspection due dates, trailer and combination hierarchy |
| Hospitality and retail | Food equipment temperature logs tied to the food safety records, calibration due dates for thermometers and probes |
| Healthcare and aged care | Clinical equipment test and tag, calibration due dates, single-patient-use and reprocessing flags where relevant |

None of these was found in Mitti.

---

## 7. The AI layer

### 7.1 What the evidence says about accuracy

This decides the architecture, so it is worth stating.

| Benchmark or product | Result | Meaning |
|---|---|---|
| BIRD (95 real databases) | Top 83.4% execution accuracy, October 2026, against 92.96% for human data engineers | The best systems get roughly one question in six wrong on mid-size documented schemas |
| Spider 2.0 Snow | 96.7% claimed by October 2026, but a January 2026 audit found annotation errors in 76 of 121 examples (62.8%) and 52.8% of BIRD Mini-Dev items | Headline numbers overstate reality |
| BEAVER (private enterprise warehouses) | State-of-the-art agentic frameworks on GPT-5.2 reach 10.8%, rising only to 30.1% with oracle subtask hints | Real, messy schemas defeat raw text-to-SQL |
| BIRD-Interact (ambiguous questions) | GPT-5 at 17% and 8.67% | Ambiguity, not SQL syntax, is the failure point. Clarifying questions matter |
| Snowflake Cortex Analyst | Over 90% against 51% for single-prompt GPT-4o, on 150 questions [Vendor claim] | A semantic layer roughly doubles accuracy |
| Databricks Genie | 0% at baseline, over 50% after naming, 77% after metric definitions, 100% after rules, on 13 questions. Limit of 30 tables per space. Documented as nondeterministic | Accuracy is curation work, and scope must be small |
| dbt Semantic Layer | 98 to 100% with a semantic layer against 84 to 90% without | Deterministic metric compilation beats generation for known metrics |
| Power BI Copilot | Microsoft documents outputs as nondeterministic and possibly "generic, inaccurate, or even misleading" | Not showing the query is an auditability problem |

**Conclusion: do not build open text-to-SQL.** Build a governed metric layer.

### 7.2 Ask SafeBase, the governed answer layer

Three parts:

1. **A fixed metrics catalogue.** 30 to 60 named, deterministic WHS metrics that SafeBase writes and tests. Examples: overdue corrective actions by site; notifiable incidents by jurisdiction and quarter; psychosocial hazard reports by hazard type; credentials expiring in the next 30 days; inspection completion rate by site and month; controls overdue for review; assets with a failed pre-start in the last 7 days; training currency by role.
2. **An LLM whose only job is routing.** Map the question to a metric, dimensions, filters and a time range. Ask a clarifying question when the mapping is ambiguous or when two metrics fit equally. Never generate a number.
3. **Deterministic execution.** The query is SafeBase's, pre-written and tested. The tenant ID and the user's site scope are injected server side, never by the model.

Questions outside the catalogue fall back to retrieval: "here are the 14 matching records." Never to an invented number.

### 7.3 The seven trust controls

No safety vendor publicly documents all of these. Documenting them is itself the differentiator.

1. **Every number links to its records.** Show the count, then "view the 14 records" opening the filtered list. The single most important control.
2. **Show the interpretation, not raw SQL.** "Counting: incidents where Notifiable = Yes, Jurisdiction = ACT, Date 1 Jul to 30 Sep 2026, all sites you can see." Raw SQL means nothing to a small business owner. A readable interpretation lets them catch a wrong time range.
3. **Deterministic metric definitions,** versioned, with a public "how we calculate this" page.
4. **Refusal and clarification.** If the question maps to no metric, ask. If data is missing, say so: "no incidents have a jurisdiction recorded before March 2026."
5. **Permissions inside the query path,** enforced in code, not in the prompt.
6. **Audit log of every AI answer:** question, interpreted metric, filters, result, record IDs, model version, user, timestamp. Same retention as WHS records.
7. **Record text treated as untrusted input.** Wrap free-text field content before passing it to a model, to defend against prompt injection through a description field. The community Mitti MCP server does this, and it is sensible practice.

### 7.4 Generative features, each labelled as a draft

| Feature | Rule |
|---|---|
| SWMS, JSA and risk assessment drafting | Commodity. myosh, Sitemate and Mitti all do it. Ship it, label every output a draft until a named person approves |
| Template drafting from a description | Same |
| Issue creation from photo or voice | Same |
| Document reader for certificates and licences | See 8.2. Mandatory human confirm step |
| Consultation record summarisation | Human sign-off before issue |
| Narrative insight ("what changed this month") | Only over the metrics catalogue, with the same citation rule |
| Translation of safety documents and inductions | Label "machine translated, verify before use". Relevant to hospitality, aged care and transport workforces |

Never use AI in the decision path for notifiability, fitness for work, clearance or any blocking determination.

### 7.5 Audit trail for AI, build before shipping any generative feature

For any AI-assisted record, SafeBase must be able to produce: the original input, the AI draft, the human edits, the approver, and timestamps. A regulator asking "why was this control missed" is answered with this trail or not at all. Mitti's own disclaimer, that its assistant "may not always be accurate" and users should "check the response and source", is the industry norm, and a disclaimer alone will not satisfy a regulator [Inference].

---

## 8. The automation layer

Automation is the most defensible of the four wishes, on the condition that each automation targets a named Australian obligation and works on day one with no configuration.

### 8.1 What exists in the category

| Automation | Who ships it | Gating |
|---|---|---|
| Scheduled and recurring inspections, reminders, overdue escalation | Mitti, Safety Champion, Skytrust | Self-serve |
| Credential and licence expiry tracking | Mitti, SiteDocs, HazardCo | Self-serve, from manually entered dates |
| **AI reading of certificates to extract and validate expiry** | Rapid Global RapidCheck (November 2025), Avetta insurance verification | Enterprise contractor management only |
| SDS extraction to forms | Benchmark Gensuite, EHS Insight | Enterprise |
| SWMS, JHA, template generation | myosh, Sitemate, Mitti | Included |
| Incident triage and pre-fill | Cority, Ideagen Mazlan | Enterprise |
| Fatigue rule alerts under the HVNL | Logmaster, pre-confirmation breach alerts, Fit to Drive pop-up | Product feature |
| Regulatory change to procedure mapping | Ideagen, OSHA and ISO examples only | Enterprise |
| No-code workflow builders | SiteDocs Workflow Studio (add-on to about US$3,000 a year), HSI Donesafe, Mitti Integration Builder (Enterprise included, Premium paid add-on) | Add-on or top tier |

Note the gating pattern. Mitti puts its sandbox and testing environment on Enterprise only, which means Premium customers cannot test an integration before enabling it [Verified].

### 8.2 SafeBase automation set, ranked

| # | Automation | Gap exploited | Difficulty |
|---|---|---|---|
| 1 | **Evidence pack assembly** (5.6) | Reporting is the most repeated complaint in the category and no SMB vendor was found doing this | M |
| 2 | **Third-party document reader**: insurance certificates of currency, white cards, high risk work licences, electrical licences, SDS, plant registration, food safety supervisor certificates. Extract, validate, diarise, with a mandatory human confirm | Only Rapid Global and Avetta, in enterprise contractor management. SMBs hold these as phone photos and email attachments | M |
| 3 | **Clearance before job** (5.7) | Not found anywhere | L to M |
| 4 | **Jurisdictional notifiable incident triage** (5.1) | No Australian-localised product found | L to M build, ongoing maintenance |
| 5 | **Consultation record generator** (5.4) | Not found anywhere | M |
| 6 | **Psychosocial survey cadence with control-effectiveness loop** (5.5) | No loop evidenced | M |
| 7 | **Compliance drift detection**: inspections skipped, actions ageing, toolbox talks lapsing at one site. Deterministic thresholds, no prediction claims | Mitti's 5 Star Benchmarking ranks sites but is early access | L |
| 8 | **Long-lead credential reminders** at 180 and 90 days for AHPRA, high risk work licences and worker screening | Everyone ships 30/14/7 | L |
| 9 | **Document review cycle automation** with escalation when a review lapses | Common but thin | L |
| 10 | **Regulatory change flagging** (5.8) | Only Ideagen, OSHA and ISO | H, ongoing |

### 8.3 Automation rules that must hold

- **Test mode on every plan.** "Test this automation against last month's data" and show what would have fired. Mitti gates its sandbox to Enterprise. This is a cheap, visible differentiator.
- **Versioning.** Every workflow change is versioned with who changed it and when.
- **Why it fired, or did not.** A per-record automation log the customer can read. The absence of this is a known category complaint.
- **Notification throttling.** Notification fatigue is a real psychosocial risk, and under the NSW digital work systems duty it may become a compliance question about SafeBase itself. Build digest options, quiet hours and a per-user ceiling.
- **Nothing fires on billing state.** Compliance never stops over a billing dispute.
- **No automation makes an irreversible external change.** No regulator notification, no automatic site-access block without a logged human decision.

---

## 9. Data, reporting and evidence output

Reporting and printing is the single most repeated complaint in this category, and AI has not fixed it. G2's own AI summary of Mitti reviews in December 2026 still lists reporting and dashboard rigidity [User-reported]. Capterra reviewers in 2025 and 2026 complain about a non-customisable cover page, limited reporting customisation and slow Power BI configuration [User-reported]. Mitti's Power BI connector does not support incremental updates [Verified]. On Premium, the activity log is 30 days only after the August 2026 change [Verified], which is a real problem for a buyer who needs audit evidence.

### What to build

| Output | Requirement |
|---|---|
| Inspection and record PDF | Configurable cover page with customer logo, address, site and photo. Configurable section order. A4 print-ready with no truncated fields. "As at" timestamp on every page. Failed items with photos. Sign-off block. Regulation references drawn from the question-level regulation tag |
| Board pack | One page per site. Trend lines. Open critical actions. A decisions-needed section |
| Regulator pack | Section 5.6 |
| Leading indicators as defined metrics with targets | Not raw counts. Inspection completion, near-miss reporting rate, training currency, control review currency, consultation frequency |
| Lagging indicators | Incident counts and rates, with the rate definition published |
| CSV and Excel export of every list view | |
| Scheduled report delivery by email | |
| Activity log | Full retention, not 30 days. This is audit evidence, not a premium feature |
| Narrative summary | Only over the metrics catalogue, with citations |

Do not promise cross-customer benchmarking. Do not claim prediction. No safety vendor's predictive claim in the entire research had published validation (precision, recall or outcome studies), and aggregator sites publish figures like "AI-powered predictive analytics reduce workplace accidents by 30%" with no source and every sign of being machine-generated.

---

## 10. Industry build packs

Five packs. Each follows the same shape, so they can be built against one scaffold: registers and fields, templates, automations, assets, reports and evidence presets, the honest limit named on the page, and what must be verified first.

The decisions log position stands: product scope is five industries launched together, with transport taking the first concentrated sales push.

A standing instruction for all five: **the industry pack is not a template folder.** Mitti's weakness is that its industry pages are templates plus marketing copy. If a SafeBase industry pack does not change fields, rules, registers, reminder cadences, automations and the evidence pack contents, it is not an industry pack and the positioning claim fails.

### 10.1 Trades and construction

**Regulatory surface** [Unverified unless marked, confirm per 16]

- SWMS for high risk construction work: the 19 categories, SWMS preparation, review and the duty to stop work when it is not followed.
- White card (general construction induction) for every worker.
- High risk work licences by class, with the class matched to the plant.
- Silica and crystalline silica: worker registration within 28 days. Engineered stone prohibition from 1 July 2024.
- Asbestos: register, management plan, licensed removal, air monitoring and clearance.
- Plant: registrable plant, design registration, item registration, plant risk assessment.
- Workplace Exposure Limits from 1 December 2026, including the new diesel particulate matter limit of 0.01 mg/m³ and the 33 carcinogens with no numerical limit [Verified].
- Compulsory hearing tests from 1 January 2026.
- Principal contractor duties, site WHS management plan, notification of construction projects above the threshold.
- NSW section 26A from 1 July 2026 making approved codes of practice enforceable benchmarks.

**Registers and fields**

Site and project register with principal contractor flag and project value; SWMS register linked to high risk construction work category, worker acknowledgement and review date; worker register with white card, high risk work licence classes, trade licences, inductions; plant and equipment register with registration numbers and plant risk assessments; hazardous chemicals register with WEL cross-check; asbestos register and management plan; silica worker register with the 28-day registration clock; air monitoring and health monitoring records; subcontractor register with insurances and their own worker lists.

**Templates**

Site induction, pre-start and toolbox talk, site inspection, scaffold handover and inspection, excavation and trench, working at height, confined space entry, hot works permit, electrical test and tag, traffic management, SWMS by category, incident and near-miss, housekeeping, emergency drill, plant pre-start by plant type, silica control verification.

**Automations**

SWMS review on project change; white card and licence currency checked before a worker is assigned to a site; **clearance before job** for high risk work licence against the scheduled task; silica worker registration 28-day countdown with escalation; air and health monitoring due dates; WEL change flagging against the chemicals register; subcontractor insurance certificate of currency reading and diarising; plant registration expiry; toolbox talk cadence per site with a drift alert.

**Assets**

Registrable plant flags, design and item registration numbers, plant risk assessment attached, licence class required to operate, pre-start with **do not operate** lockout, service by hours or date, defect register.

**Evidence presets**

Inspector notice; principal contractor WHS management plan pack; silica compliance pack; asbestos compliance pack; project handover pack.

**Honest limit for the page**: Essential warns rather than blocks.

### 10.2 Hospitality and food service

**Regulatory surface** [Unverified, confirm per 16]

- FSANZ Standard 3.2.2A: food safety supervisor requirements, food handler training, and substantiation of critical controls for category one and two businesses. Applied from 8 December 2023. State and territory implementation varies, which matters because a national product must handle the variation.
- Standard 3.2.2 food safety practices and general requirements, and 3.2.3 premises and equipment.
- HACCP where a plan is required.
- Local council environmental health officer inspection regimes, which differ by council.
- WHS: psychosocial hazards including customer aggression and occupational violence, young workers, manual handling, hot surfaces and oil, slips, chemical handling, lone and late-night work.
- Liquor licensing and responsible service obligations where relevant. Scope decision needed: this is adjacent to WHS, and the decisions log discipline says stay out of scope creep. Recommend tracking the certification as a credential only, not building a licensing module.

**Registers and fields**

Venue register with trading location, council and food business category; food safety supervisor register with certificate and currency; food handler training records with substantiation of skills and knowledge; temperature log register by appliance and by process (receipt, storage, cooking, cooling, reheating, display, transport); cleaning and sanitation schedule register; pest control records; supplier and incoming goods register; allergen register and menu allergen matrix; chemical register; incident and customer aggression register.

**Templates**

Opening and closing checks, temperature records by process, cooling log with the two-stage time and temperature steps, calibration of thermometers, cleaning and sanitation, pest inspection, goods receipt, allergen handling verification, oil change and fryer safety, kitchen safety inspection, front of house safety inspection, customer aggression incident, young worker induction, manual handling, emergency and evacuation, council inspection self-audit.

**Automations**

Temperature log cadence by appliance with missed-log escalation; corrective action auto-created when a reading falls outside range, with the disposal decision recorded; food safety supervisor certificate reading and currency, including the rule that a venue must have one; food handler training currency; cleaning schedule recurrence; thermometer calibration due; allergen matrix review on menu change; customer aggression incident triggering a psychosocial hazard review; council inspection preparation pack generated on a cadence.

**Assets**

Fridges, freezers, cool rooms, bain-maries, fryers, dishwashers, probes and thermometers, with calibration due dates and temperature logs attached to the asset.

**Evidence presets**

Council environmental health officer visit pack; food safety audit pack; incident pack; psychosocial pack for customer aggression.

**Honest limit for the page**: not a monitored temperature service. SafeBase records the logs; it does not sense them. Mitti sells sensor hardware here and SafeBase will not match that. Offer CSV or API import of sensor readings instead.

### 10.3 Transport and logistics

This gets the first concentrated sales push, and the reason is in the decisions log: the real opening is accreditation, not the work diary.

**Regulatory surface**

- The amended Heavy Vehicle National Law commenced 1 August 2026. The Heavy Vehicle Accreditation scheme progressively replaces NHVAS, and no new NHVAS accreditation is being granted. Entry requires General Safety Accreditation, granted on an audit of the operator's safety management system against the **Safety Management System Standard 2026**, with five outcomes: leadership and commitment, risk management, people, assurance monitoring and improvement, and safety systems. Auditors use the PSOE method (Present, Suitable, Operating, Effective) from 1 August 2026 [Verified, NHVR].
- Chain of responsibility duties across the supply chain.
- Fatigue management: work and rest hours, record keeping, the written work diary, and accredited fatigue management options.
- Electronic work diaries are a regulated approval, not a feature. Only an NHVR-approved system replaces a written diary. Twelve systems held approval as at the decisions log: Hubfleet, Teletrac Navman Sentinel, Logmaster, MTData, Netstar, Netcorp, OneRoad, Safee, Bustle, Kynection, Intellisoft, Step Global [Unverified, re-check the NHVR list before publishing it].
- Mass, dimension and load restraint.
- Maintenance management and roadworthiness.
- Dangerous goods where applicable.

**Decision, settled and carried forward**: integrate with whichever approved diary the operator already runs, package a partner EWD as the answer to the sales question, and hold SafeBase's own approval until transport revenue justifies it. The diary is a commodity at roughly A$14 to A$19 a driver and nobody changes platform for it. Never claim EWD replacement except for a specifically approved solution and scope.

**Registers and fields**

Operator register with accreditation scheme, tier, effective dates and transition status, never rewritten when the scheme changes underneath it; driver register with licence class, medical, fatigue training, induction; vehicle and trailer register with combination hierarchy, registration, inspection due, mass and dimension configuration; **SMS evidence map** keyed to the five Safety Management System Standard 2026 outcomes, each element linked to the records proving it is Present, Suitable, Operating and Effective, with gaps flagged before audit; fatigue record register; defect register with clearance; maintenance program; chain of responsibility register of parties and their duties; dangerous goods records where applicable.

**Templates**

Daily pre-trip and pre-start, trailer check, load restraint check, mass declaration, fatigue record (non-diary), driver induction, fitness for duty declaration, incident and rollover, breakdown, defect report and clearance, maintenance inspection, chain of responsibility assurance check, internal audit against each SMS Standard outcome.

**Automations**

**SMS evidence map gap detection**, surfacing which of the five outcomes lacks evidence of being Operating or Effective before an audit; driver licence, medical and fatigue training currency with long-lead reminders; **clearance before job** for licence class against the scheduled vehicle; vehicle inspection and registration due; defect clearance escalation; maintenance due by kilometres or hours or date, whichever first; internal audit cadence per outcome; accreditation transition status prompts.

**Assets**

Heavy vehicles and trailers with combination hierarchy, daily checks, defect recording and clearance tied to accreditation evidence, roadworthiness and inspection due dates, service by odometer or hours or date.

**Evidence presets**

**HVA General Safety Accreditation audit pack, organised by the five SMS Standard 2026 outcomes and PSOE** (the single highest-value deliverable in the transport pack); NHVR intervention pack; incident pack; chain of responsibility assurance pack.

**Honest limit for the page**: no approved work diary. SafeBase complements the operator's diary rather than replacing it.

### 10.4 Healthcare and aged care

**Regulatory surface** [Unverified, confirm per 16. This pack carries the most regulatory risk and the least verified ground]

- Aged care: the strengthened Quality Standards and the Aged Care Act 2024. Applicability depends on the provider's registration category: lower categories do not carry the strengthened standards requirement, higher categories carry progressively more. This correction is already in the decisions log and must be honoured in the build. Categorise at onboarding, apply only what that category attracts, and keep an effective-dated legacy view so evidence against the earlier eight standards is preserved rather than rewritten.
- Worker screening: aged care worker screening, NDIS worker screening where it overlaps, police checks, and the five-year renewal cycle.
- AHPRA registration verification for registered practitioners, with renewal cycles.
- Mandatory reporting and incident management obligations (the serious incident response scheme in aged care, and equivalents in NDIS).
- Infection prevention and control.
- WHS: manual handling and transfers, occupational violence and aggression, psychosocial hazards, sharps, chemicals, lone work in community care, fatigue and shift work.
- Food safety where meals are prepared on site, which brings the hospitality pack's FSANZ surface into scope for residential providers.

**Registers and fields**

Provider register with registration category, effective dates and a legacy standards view; service and site register with bed counts in contracted scope; worker register with AHPRA registration, worker screening clearance and expiry, mandatory training, immunisation status where lawfully required; **standards evidence map keyed to the applicable standards for the provider's category**, each element linked to its evidence; incident register with mandatory reporting determination; restrictive practices register where applicable; clinical equipment register with test and tag and calibration; chemicals register; manual handling and transfer risk assessments per resident or client where relevant; psychosocial and occupational violence register.

**Templates**

Shift safety check, resident or client environment check, manual handling and transfer assessment, occupational violence incident, infection prevention audit, hand hygiene audit, sharps safety, medication storage environment check (not clinical administration), equipment test and tag, emergency and evacuation, community visit safety check, lone worker check-in record, internal audit against each applicable standard, consultation record for worker involvement.

**Automations**

AHPRA registration currency with 180 and 90 day warnings; worker screening expiry with the five-year cycle and long-lead reminders; mandatory training currency; **standards evidence map gap detection** before an audit or quality review; mandatory reporting determination prompt on incident creation, with timing and route, as a decision support draft requiring human confirmation; restrictive practices review cadence; clinical equipment calibration and test and tag due; occupational violence incident triggering a psychosocial hazard review.

**Assets**

Clinical and care equipment with test and tag, calibration due, service history, and a do not use lockout on failure.

**Evidence presets**

Quality review or audit pack, assembled for the provider's registration category only; incident and mandatory reporting pack; worker compliance pack; WHS inspector pack.

**Honest limit for the page**: not a clinical system. SafeBase does not hold clinical records, care plans or medication administration.

### 10.5 Retail

**Regulatory surface** [Unverified, confirm per 16]

- WHS: psychosocial hazards including customer aggression and occupational violence, which is the dominant risk in this sector; lone worker and late-night trading; manual handling; slips, trips and falls; young workers; work-related stress and rostering.
- Security and cash handling procedures, without becoming a security service.
- Food safety where food is sold or prepared, bringing the hospitality FSANZ surface into scope for those stores.
- Emergency management and evacuation across many small sites.
- Contractor and cleaner management across a store network.
- Workplace Exposure Limits where chemicals are handled in store [Verified change, 1 December 2026].

**Registers and fields**

Store register with trading hours and late-night flag, and store network hierarchy for multi-store operators; worker register with inductions and young worker flags; **occupational violence and aggression incident register** with severity, customer or external party involvement, and police involvement recorded; psychosocial hazard register; lone worker and late-night trading risk assessments per store; manual handling assessments; chemicals register; contractor and cleaner register; emergency plan per store with warden assignments.

**Templates**

Store opening and closing check, store safety inspection, back of house and storeroom inspection, ladder and racking check, occupational violence and aggression incident, de-escalation debrief, cash handling and banking procedure check, young worker induction, manual handling, emergency and evacuation drill, contractor sign-in and check, food area checks where applicable.

**Automations**

Occupational violence incident triggering a psychosocial hazard review and a debrief action, with a worker support prompt; aggression incident clustering by store and time of day, surfaced as a drift alert so a pattern is visible before it becomes a claim; store inspection cadence with network-level drift detection showing which stores are falling behind; lone worker and late-night risk assessment review cadence; young worker induction currency; emergency drill cadence per store; contractor insurance certificate reading.

**Assets**

Racking, ladders, trolleys and cages, compactors and balers, refrigeration where food is sold, with pre-use checks and lockout on failure.

**Evidence presets**

WHS inspector pack per store; network compliance pack for a multi-store operator; occupational violence and psychosocial pack; incident pack.

**Honest limit for the page**: not a monitored security service.

### 10.6 Cross-industry network layer

The Network tier (quoted, from A$2,999/month) serves franchisors, associations and consultancies running a portfolio. For the build this means:

- Portfolio roll-up across sites or members, with drift detection by site.
- Scoped visibility: a franchisor sees compliance state, not every free-text record, unless the agreement says otherwise. Search scope enforced before returning counts or titles.
- Network-level evidence pack covering every site in scope.
- Template and document distribution from the network to its members, with acknowledgement tracking.

---

## 11. Pricing and packaging implications

Carried from the decisions log, with the research's additions.

- Four tiers: Essential, Professional, Enterprise, Network. Base price including a quantity, then a published rate per unit above it. Always show the arithmetic on the quote.
- Priced in the unit each industry already budgets in. Billing boundaries written down before anything is billed: serviceable beds in contracted scope with occupancy not creating units; a driver counted once across depots; a venue is one trading location regardless of how many fridges; draft and archived jobs keep evidence without consuming a slot. Never silently bill a peak seen in a CSV import.
- Hold Essential near A$199. HazardCo sells the sole trader at A$119/month with human safety advisers included. Put the ambition into Professional and Enterprise.
- Stop anchoring price against average prosecution figures. The median Victorian fine in 2025 was closer to A$31,000 than the A$116,979 average currently cited, and an adviser will check. Anchor on replacement cost against consultant retainers.

**From the research, three packaging decisions:**

1. **Include all obligation automations in the base price.** Evidence packs, triage, reminders, document reading up to a generous monthly count such as 200 documents per site. Automation is the product, not an upsell.
2. **Include Ask SafeBase with a fair-use cap expressed in questions, not credits,** with a visible counter. Mitti meters AI by credits: 300 on Free, 500 on Premium, 800 on Enterprise per full seat per month, zero on lite seats, and from 2 October 2026 agent runs draw on the same pool [Verified]. In one reviewer's hands-on test, two messages cost 59 credits, 12% of a Premium monthly allowance, and the assistant did not complete the task [User-reported]. That is the experience that makes a small business stop using AI. Do not copy it.
3. **Never gate the sandbox or test mode.** Mitti gates sandbox testing to Enterprise. Offering "test this automation against last month's data" on every plan is cheap and visible.

**Two things to say in a sales call**, both drawn from Mitti's own changes: on 12 August 2026, six Premium features moved to Enterprise (rule-based group membership, rule-based site membership, organisation-managed navigation, SCIM, SSO-only login options, and activity log beyond 30 days), with existing Premium customers keeping them only until their first renewal on or after 1 December 2026 [Verified]. And Mitti's monthly Premium price rose from US$24 to US$29 from the first billing date after 1 December 2023 [Verified]. Price and packaging move under the buyer. SafeBase can commit to not moving an audit-evidence feature behind a higher tier.

---

## 12. Trust, security and data residency

SafeBase will be asked to match Mitti's published position. Mitti's is:

| Item | Mitti |
|---|---|
| Certifications | ISO 27001:2022, SOC 2 Type II [Verified] |
| Hosting | AWS in the US, EU (Ireland) and Australia. Organisations created since 2 March 2022 placed nearest the sign-up IP. Earlier organisations generally US. **User identity and product analytics data stored in the US for everyone.** Customers cannot simply choose [Verified, updated 1 June 2026] |
| AI data use | Contractual agreements with AI sub-processors explicitly prohibit using customer data to train their models. Human-in-the-loop guardrails [Verified] |
| Uptime | 99.9% SLA on Enterprise [Secondary] |

**The opening**: Mitti stores identity and product analytics in the US regardless of the customer's region, and older accounts sit in the US with no self-service move. For Australian government, health and aged care buyers that is a real problem. SafeBase should host all data in Australia, including identity and analytics, choose LLM endpoints with Australian or contractually no-retention processing, and say so on the pricing page.

**Build requirements**

- Australian hosting for all data classes, stated plainly with no asterisk.
- A published sub-processor list.
- A written statement that customer data is never used to train models.
- Full-retention activity log, not 30 days.
- ISO 27001 as a dated roadmap commitment, not a claim.
- Penetration testing on a stated cadence.

**Privacy**

- From 10 December 2026, APP 1.7 to 1.9 require privacy policies to disclose computer programs that make, or substantially and directly help make, decisions that could significantly affect individuals [Secondary]. A SafeBase automation that blocks site access for an expired licence is squarely in scope for the customer. Ship suggested privacy policy wording describing each SafeBase automation, and a plain-language description of every automation in the product.
- Tranche 2, the Privacy Amendment (Personal Data Protection) Bill 2026, is an exposure draft released 31 August 2026 with consultation closed 18 September 2026 and no commencement date. It does **not** remove the small business exemption or the employee records exemption. Most SafeBase SMB customers therefore remain outside the APPs unless another trigger applies, but SafeBase itself should plan to comply.
- Psychosocial survey data needs its own handling rules: aggregate only, minimum response thresholds, and no free-text exposure to site managers without a logged decision.

**Insurance and liability**

- Obtain technology professional indemnity and cyber cover, and confirm in writing that AI-assisted outputs are not excluded. No public evidence was found on how Australian insurers treat AI features in safety SaaS, so this needs a direct conversation with a broker.
- Contract terms state that SafeBase provides tools, not safety advice.
- HazardCo has turned "templates and safety advice are never generated on the fly by AI" into a trust position [Verified]. Some trades buyers see generated safety content as a liability. SafeBase's answer is the draft-plus-approval model and the audit trail in 7.5, and it should be explained in those terms rather than hidden.

**NSW digital work systems, as a product feature**

When the duties commence, SafeBase's own automations (auto-assignment, escalation, reminders) are themselves digital work systems in the customer's workplace, and the customer will need to assess their psychosocial effects, including notification overload and algorithmic task allocation. Ship a pre-filled risk assessment of SafeBase as a digital work system, plus the notification throttling controls from 8.3. This turns an obligation into a differentiator.

---

## 13. Visual, screens and image inventory

The visual research came with a stated limit: images were not viewed directly, and findings were built from filenames, alt text, captions and page structure. **An hour of manual screenshot checking across mitti.com, help.mitti.com and the app store listings would fill this in**, and it is worth doing before the marketing build.

### What Mitti does

- The lockup is "Mitti by SafetyCulture", and the logo file is named mitti-bysc. The brand is transitional and the rebrand is incomplete at the infrastructure level: logins still route to app.safetyculture.com, and the status link alternates between status.mitti.com and status.safetyculture.com [Verified, December 2026].
- Colours are not published. A third-party scraper lists #4A42C8 indigo, #2C2724 near-black warm brown, and white [Secondary, not authoritative].
- The pricing page uses four AI banner images named agent-builder, ai-assistant, chat-orchestrator and performance-card, which points to cropped UI components rather than full-screen captures.
- The location pricing block composites a UI card over a photograph. That is the product-card-floating-over-workplace-photo style.
- The launch hero is a 60-second video. Press imagery centres on a NASCAR car wrap. Sponsorships include the Australian Open, Trackhouse Racing and M-Sport World Rally Team. This is mass-brand marketing a solo founder cannot match, and should not try to.
- Customer logos (Toyota, Marriott, AECOM, Siemens, Krispy Kreme) and an award badge strip stand in for proof on the pricing page.
- **The strongest trust asset is the help centre**, which uses plain, captioned, real product screenshots and step-by-step flows for every task, all public.

### What is weak about it

Cropped banner components hide how dense or rigid the real screens are. Claims frequently stand without an adjacent artefact: the 19% lower claims cost and 9% better loss ratio figures carry no visible method. The frontline-worker photography is cross-industry and shows nothing Australian or regulatory.

### What this means for SafeBase

The governing idea in the decisions log, that every claim sits next to the artefact that proves it, is stronger than Mitti's banner-and-logo approach. Keep it. Three refinements:

1. **Full-screen captures beat cropped banners** for the hero artefacts, because Mitti's best trust asset is its plain help-centre screenshots, not its marketing banners. Crop only for a detail that supports one specific claim.
2. **Budget one commissioned shoot per target industry, or use no photography at all.** Mixing in stock breaks the rule and will be noticed.
3. **Reconsider #4338ca.** See section 3, item 5. If Mitti's indigo is #4A42C8, SafeBase's primary is effectively the same colour as the market leader's, and the whole "we are not a cheaper Mitti" position starts with a visual contradiction. Bricolage Grotesque, Atkinson Hyperlegible Next and IBM Plex Mono are distinct from anything evidenced for Mitti and are a sound, legibility-first system. Keep the type, revisit the hue.

### The screens SafeBase must be able to show

| Screen | Must contain | Presentation |
|---|---|---|
| Web dashboard | Overdue actions, open incidents by severity, expiring credentials, upcoming inspections, site filter | Full-screen capture, plausible Australian data, for example a Canberra builder |
| Template builder | Conditional logic, scoring, **regulation tag per question** | Cropped detail beside the "mapped to the regulation it satisfies" claim |
| Inspection run, mobile | Photo capture, a failed item creating an action, offline indicator | Phone in a plain frame beside a commissioned site photo |
| PDF report | Cover page, summary, failed items with photos, sign-off, regulation references | Full page image, **two layouts shown**, to prove configurability against Mitti's rigidity |
| Notifiable incident assessment | Jurisdiction, notifiable yes or no with the reason, regulator route and timing | Annotated capture. This is the hero differentiator |
| Risk register | Hazard, inherent risk, controls by hierarchy, effectiveness, residual risk | Full table capture |
| Actions list | Priority, due, owner, evidence of closure, verifier | Table capture showing density |
| Asset profile | QR, pre-start history, **do not operate** status, service due | Mobile and web pair |
| Credentials and worker profile | Licences, expiry with long-lead warning, inductions | Card view |
| Schedules | Calendar and list | Cropped |
| Evidence pack | The generated contents page | Screenshot plus a downloadable sample PDF |
| Ask SafeBase | A question, the plain-English interpretation line, the number, and the "view the 14 records" link | Cropped, beside the citation claim |
| Psychosocial loop | Two surveys with the controls introduced between them, aggregate only | Full capture |
| Admin and roles | Sites, roles, permissions | Small supporting capture |
| Empty state | The em rule, not a fabricated score | Include it. Showing an honest empty state is itself a trust signal |

Carried constraints from the decisions log: sentence case everywhere except the 11px sidebar group header; light is the default and the only theme shipping on day one; completion is never conveyed by movement alone; every text token at or above 4.5:1 on its named ground, verified by script on every palette change; no logos, testimonials or trusted-by counts until real approved quotes exist; the banned word list applies to all copy.

---

## 14. Build sequence

Four phases. Each phase ends with the acceptance tests in section 15 passing for its scope.

**Phase 0, immediate**

Clear the five blockers in section 3. Confirm the low-code platform supports server-side functions, row-level security enforced outside the client, deterministic PDF rendering, async job queues, and offline capture with idempotent sync. Governed querying, audit logging and PDF generation all need server-side control. If the platform cannot do these, differentiators 1, 2 and 8 are not buildable and the plan needs rewriting now rather than in month six.

**Phase 1, pre-launch, roughly 3 to 4 months**

Core parity items 1 to 4 and the AI drafting item from section 4. Full audit trail for all records and AI drafts. Australian hosting. Risk register (5.2). **Evidence pack v1** for inspector notice and audit, as the launch headline feature. Configurable PDF report. Industry packs at template and register level for all five industries, since the launch-together decision stands.

**Phase 2, launch plus 3 months**

Notifiable incident triage for ACT, NSW, Victoria and Queensland, deterministic, rules reviewed by a WHS lawyer. Certificate and licence reader with human confirmation. Clearance before job. Automation test mode on all plans. Asset module with do-not-operate lockout. Long-lead credential reminders.

**Phase 3, launch plus 6 months**

Psychosocial control-effectiveness loop. Consultation record generator. Incident to failed control cross-reference. Compliance drift detection. Industry deepening: **HVA SMS Standard 2026 evidence map for transport first**, then FSANZ records and the council EHO pack for hospitality, then the aged care standards evidence map by registration category.

**Phase 4, launch plus 9 to 12 months**

Ask SafeBase over a catalogue of about 40 deterministic metrics, with cited records, plain-English interpretation and logged answers. Then, only after that, a read-only MCP server over the same catalogue for mid-market buyers. An MCP server without governed metrics hands the hallucination risk to a model SafeBase does not control, which is exactly EHS Insight's architectural weakness.

Regulatory change watch (5.8) runs as ongoing editorial work from Phase 2 onward, not as a project with an end date.

---

## 15. Acceptance tests, as release gates

Each test is pass or fail. A release state of "ready" requires all tests in scope to pass.

**Integrity and permissions**

1. An empty account shows an em rule for every score and metric, never a number.
2. A user without industry entitlement sees no navigation item, no search result, no count, and no greyed title for that industry. The API returns 403 and the UI never offered the route.
3. A non-compliant assignment is blocked at the point of assignment. An override requires a typed reason, is shift-limited, notifies officers, and appears in the permanent log.
4. A closer cannot approve their own corrective action, incident closure, credential verification or regulator submission.
5. An offline capture created before trial expiry and synced after it is rejected cleanly, retained as a local draft, and never silently dropped. The same capture synced twice creates one record.

**Records and documents**

6. An issued record cannot be edited. A correction creates an amendment, and both remain retrievable.
7. A document issued before a brand change still renders with its original brand and version.
8. Every generated document carries the customer logo, on every tier including trial and free.
9. A document version can be restored.

**AI**

10. A failed AI generation persists no document. The user sees a progress state, then a clear failure, never a document whose body is an error message.
11. Every number Ask SafeBase returns has a working link to the exact records behind it, and the record count in the link matches the number shown.
12. Ask SafeBase shows a plain-English interpretation line naming the metric, filters, date range and scope.
13. A question outside the metrics catalogue returns records or a clarifying question, never a computed number.
14. A question whose data does not exist returns an explicit "I do not know" with the reason.
15. Two users with different site scopes asking the same question get different, correctly scoped answers, with scope injected server side.
16. Every AI answer is logged with question, metric, filters, result, record IDs, model version, user and timestamp.
17. For any AI-assisted record, the original input, the AI draft, the human edits, the approver and the timestamps can all be produced.
18. A prompt injected into a free-text description field does not change the assistant's behaviour.

**Compliance layer**

19. Notifiable incident triage returns a jurisdiction-specific outcome with reason, route and timing, requires named human confirmation, and records the rule version applied.
20. A rule change does not alter any historical determination.
21. An evidence pack regenerated for the same scope and date range produces identical content, names its gaps explicitly, and carries an "as at" timestamp on every page.
22. A credential with a long-lead item fires at 180 and 90 days as well as 30, 14 and 7.
23. Clearance before job fires when a clearance expires before a scheduled task, not only when it has already expired.
24. A psychosocial site result is suppressed below the minimum response threshold.

**Automation**

25. Every automation can be tested against historical data on every plan, showing what would have fired, without firing it.
26. Every automation change is versioned with author and timestamp.
27. For any record, the user can see which automations evaluated it and why each did or did not fire.
28. No automation fires on billing state, and compliance never stops over a billing dispute.
29. No automation makes an irreversible external change without a logged human decision.

**Output**

30. A PDF report prints on A4 with no truncated field, a configurable cover page, and the customer's logo.
31. Every list view exports to CSV with the filters applied.

---

## 16. Verify before building

These were not verified in the research, or were verified only through secondary sources. Each one needs a primary source check before any code depends on it. Several are regulatory and carry prosecution risk if wrong.

| # | Item | Check against |
|---|---|---|
| 1 | Jurisdictional notifiable incident definitions and the 2026 amendment covering events risking mental health | Each regulator's own published material, then a WHS lawyer review of the rule set |
| 2 | Aged care registration categories and what each attracts, Aged Care Act 2024 commencement and the strengthened standards | Department of Health and Aged Care, Aged Care Quality and Safety Commission |
| 3 | FSANZ Standard 3.2.2A requirements and the state and territory implementation variation | FSANZ, then each state or territory food authority |
| 4 | Construction licensing: white card, high risk work licence classes, silica worker registration 28-day rule, asbestos duties | Each state and territory regulator |
| 5 | The current NHVR approved EWD list, before any number or vendor list is published | NHVR |
| 6 | Safety Management System Standard 2026 outcomes and the PSOE audit method detail | NHVR, including the Application Toolkit |
| 7 | Psychosocial survey instrument licensing, including People at Work | The instrument's publisher |
| 8 | AHPRA and worker screening verification routes and whether any public API exists | AHPRA, each state screening unit |
| 9 | NSW digital work systems proclamation status and the section 118A guidelines | SafeWork NSW |
| 10 | Privacy APP 1.7 to 1.9 commencement and scope | OAIC |
| 11 | Mitti's actual brand hex values | mitti.com CSS, directly |
| 12 | Mitti's lite seat price, guest limits, trial length (30 days on the pricing page meta versus 14 days reported), Sign On billing (help centre says nothing billed, a topics page says charged per site) | mitti.com/pricing and help.mitti.com, directly |
| 13 | Whether Mitti has any work order object, or whether work orders are actions relabelled | help.mitti.com |
| 14 | The third unnamed Mitti industry module in testing | Mitti media releases and pricing page, on a watch |
| 15 | The two unreconciled SafeBase public claims: trades sidebar destination count, and the 243 templates and 88 Academy modules | SafeBase's own released, verified items |
| 16 | Whether the low-code platform supports server functions, server-side row-level security, deterministic PDF rendering and offline sync with idempotency | The platform, by test, before Phase 1 |

---

## 17. Standing watch list

Re-check these quarterly. Mitti shipped a rebrand, an AI suite, two industry modules, a forced schedules migration and a Premium-to-Enterprise feature move all within six months.

- The third Mitti industry module, and which sector it lands in. If it is hospitality, transport, retail or aged care, SafeBase's industry claim narrows immediately.
- Whether Mitti builds any Australian regulatory layer. It is Australian-founded and has stated industry-specific plans, which makes it the only credible candidate to carry the jurisdictional editorial cost. Assume Mitti will copy any visible feature within 12 to 18 months.
- Mitti early access items moving to GA: preventative maintenance, agents, 5 Star Benchmarking, construction, Sign On.
- Whether any vendor ships an evidence pack feature.
- Whether any vendor ships Australian notifiable incident logic.
- MCP adoption across the category, which is on track to be expected in enterprise EHS within about 12 months.
- Mitti pricing and packaging changes, which have moved twice in three years.

---

## 18. Honest gaps to state rather than discover in a sales call

Carried from the decisions log, with one addition.

- Human adviser access is needed above roughly A$400/month. Deliver through a WHS consultant partner network on revenue share, not from the founder.
- SafeBase holds no EWD approval, so it complements rather than replaces an operator's diary unless a partner diary is bundled.
- Academy awareness modules are not nationally recognised units. Label accurately and partner with an RTO for accredited units.
- **Licence verification against issuing authorities is not built.** Credentials are uploaded, read and diarised, with a human confirming. Say so rather than implying verification.

### What to say when a buyer raises something SafeBase does not do

| Area | Line |
|---|---|
| Template library size | "We ship fewer templates, but each one is mapped to the Australian regulation it satisfies." |
| Lone worker monitoring | "Use a specialist lone worker provider. We record the risk assessment and the incident; they handle duress response." |
| Telematics and sensors | "Import readings by CSV or API. We track the compliance, not the GPS." |
| Training authoring and a thousand-course library | "Keep your LMS. We track the competency and the expiry." |
| Enterprise governance, SCIM, sandbox, 5,000 seats | "If you need SCIM and five thousand seats today, Mitti fits. If you need to be right with the regulator, we fit." |
| Insurance tie-in | Do not engage. |

---

## 19. Sources

Both research deliverables cited approximately 200 sources. The load-bearing ones for this document:

**Mitti primary**
- Mitti pricing: https://mitti.com/pricing
- Mitti AI credits: https://help.mitti.com/007451
- Premium to Enterprise feature move: https://help.mitti.com/008104
- Assets and asset types: https://help.mitti.com/003525 and https://help.mitti.com/003443
- Preventative maintenance: https://help.mitti.com/004893
- Investigations: https://help.mitti.com/005315
- Credentials: https://help.mitti.com/003826
- Documents: https://help.mitti.com/003813
- Schedules migration portal: https://mitti.com/schedules-migration-portal
- Analytics by plan: https://help.mitti.com/000867
- Power BI connector limits: https://help.mitti.com/001432
- Data residency: https://help.mitti.com/003569
- Asset management marketing: https://mitti.com/asset-management
- Enterprise and security: https://mitti.com/enterprise
- Developer changelog on the rebrand: https://developer.mitti.com/changelog/what-the-mitti-rebrand-means-for-developers
- Rebrand announcement: https://www.businesswire.com/news/home/20260811713051/en/
- Integrations directory: https://integrations.mitti.com/

**Competitor AI and automation**
- Rapid Global RapidCheck: https://rapidglobal.com/knowledge-centre/how-ai-is-reshaping-safety-and-risk-management/
- EHS Insight MCP connector: https://www.ehsinsight.com/
- Benchmark Gensuite MCP announcement: https://www.prnewswire.com/news-releases/benchmark-gensuite-announces-mcp-connector-enabling-ai-agent-access-to-enterprise-operational-risk-management-302842988.html
- Ideagen Mazlan release: https://community.ideagen.com/discussions-167/big-news-ideagen-community-say-hello-to-mazlan-954
- EcoOnline EcoOne: https://www.ecoonline.com/news/ecoonline-launches-ecoone/
- myosh AI and critical control management: https://www.myosh.com/blog/ai-and-critical-control-management-the-next-evolution-of-safety-software
- HazardCo no-AI position: https://www.hazardco.com/au/hazardco-for-builders/
- Logmaster Fit to Drive: https://logmaster.com.au/proven-and-ready-for-2026-how-logmasters-fit-to-drive-ewd-pop-up-keeps-you-ahead-of-the-hvnl-reforms/

**Reviews**
- G2 Mitti reviews: https://www.g2.com/products/safetyculturehq/reviews
- Capterra iAuditor reviews: https://www.capterra.com/p/141080/iAuditor/reviews/
- Connecteam hands-on AI credit test: https://connecteam.com/reviews/safetyculture/

**Regulatory**
- NHVR Heavy Vehicle Accreditation for auditors: https://www.nhvr.gov.au/safety-accreditation-compliance/heavy-vehicle-accreditation-scheme/hva-for-auditors
- NHVR HVNL: https://wws.nhvr.gov.au/about-us/hvnl
- Safe Work Australia Workplace Exposure Limits: https://www.safeworkaustralia.gov.au/media-centre/news/workplace-exposure-limits-are-now-effect
- SafeWork SA WEL transition: https://www.safework.sa.gov.au/workplaces/workplace-exposure-standards-and-limits/introduction-to-changes
- NSW digital work systems explainer: https://australianworkplacesafety.com.au/nsw-digital-work-systems-act/
- Privacy reform and AI: https://ausgpt.com.au/resources/privacy-act-reforms-2026-ai

**Text-to-data accuracy**
- Data Agent Benchmark, EMNLP 2026: https://aclanthology.org/2026.emnlp-main.1872.pdf
- Semantic layer accuracy comparison: https://particula.tech/blog/text-to-sql-accuracy-benchmarks-semantic-layer
- Cortex Analyst versus Genie versus Spotter: https://www.beri.net/article/snowflake-copilot-vs-databricks-genie-vs-thoughtspot-spotter-executive-text-to-sql
- Benchmarks overview: https://ai.blocksize.hr/blog/en/text-to-sql-ai-data-agents-benchmarks-2026
