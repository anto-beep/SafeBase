Launch specification · November 2026

# SafeBase Launch Specification

Pricing, product scope and design direction for the Australian WHS compliance platform, across trades and construction, hospitality, transport and logistics, healthcare and aged care, and retail. This edition folds the design overhaul, the per-industry data model, the tier definitions, the full frontend audit, the work diary decision and the billing rules into the pricing work.

**Edition** 2.3 **Industries** 5 **Palette** light, WCAG 2.2 AA **Trial** 14 days, no card **Status** pre-revenue, Emergent build

Contents

1. [What changed](#changed)
2. [Design direction](#design)
3. [Menu, header, footer](#nav)
4. [Signup and plan choice](#signup)
5. [Industry field dictionary](#fields)
6. [Adding people](#people)
7. [Policy groups](#policy)
8. [Tiers and pricing cards](#pricing)
9. [Trial to view only](#trial)
10. [Confirmations](#confirm)
11. [Frontend audit](#audit)
12. [Predictions and alerts](#ai)
13. [Mobile parity](#mobile)
14. [Work diary and HVA](#ewd)
15. [Billing boundaries](#billing)
16. [Acceptance tests](#accept)
17. [Forms and autofill](#forms)
18. [Analytics and dashboards](#analytics)
19. [Events and grouping](#events)
20. [Anonymous reporting](#anon)
21. [Marketing art direction](#mktdesign)
22. [Marketing page copy](#mktcopy)
23. [Image inventory](#images)
24. [Build order](#order)

01

## What changed in this edition

The first edition answered one question: what should SafeBase charge. This edition answers the rest of the build, and revises two earlier decisions.

Revised Plan chosen at signup

The earlier flow asked for industry, role, email and password, then recommended a plan on day 13. The plan is now selected during signup, so the buyer knows what they are trialling and the account is provisioned against a known tier from minute one.

Revised Day 15 is view only, not a cut down tier

The earlier plan dropped a lapsed trial to a small free tier. It now drops to full view only access across every screen and every record. Nothing is hidden, nothing is deleted, nothing can be changed.

Revised Priced as base plus included units

The flat per unit multiplication is gone. Each tier is now a base price including a quantity, then a published rate above it, which both quotes and defends better. Price levels are unchanged.

Lighter Palette rebuilt brighter

Deep petrol on warm paper is gone. The primary is a bright teal on a cool near white, industry and chart colours are saturated, and table chrome is lighter. Every text colour still clears AA.

### Everything this edition adds

| Area | What is now specified | Section |
| --- | --- | --- |
| Colour and graphics | Brighter light palette, button and text colours, chart and analytics colours, lighter data tables, premium light backend, high quality graphics approach | 02 |
| Typography | Three new faces, and sentence case enforced across frontend and backend with a named list of what to fix | 02 |
| Motion | Animation tokens and the rule for where motion is allowed and where it is not | 02 |
| Accessibility | Built in rather than retrofitted: contrast, keyboard, screen reader, text scaling, reduced motion, colour blindness, low vision mode | 02 |
| Document branding | The customer logo on every generated document, certificate and pack, with the fallback when no logo exists | 02 |
| Navigation | Menu, header and footer redesigned with subheadings, interactive states and a cap on item count | 03 |
| Signup | Plan selection in the flow, and exactly what each industry is asked for | 04 |
| Data model | Field dictionary per business, per site, per venue, per store, per driver, per vehicle, per bed, per participant | 05 |
| Adding people | Who adds a worker, what happens next, and six upload routes including contractor self registration | 06 |
| Policy groups | Groups per industry, where each sits in the process, and how notifications route to them | 07 |
| Tiers | What each tier includes per industry, and pricing cards written to sell | 08 |
| Confirmations | What the screen says when something is saved, edited or deleted, and when undo is offered | 10 |
| Frontend | Page by page audit with keep, redesign and delete decisions | 11 |
| AI | Predictions from account data, and the reminder and alert engine | 12 |
| Mobile | What is identical to desktop, what differs, and why | 13 |
| Work diary | What an approved electronic work diary actually requires, the three ways to have one, and the HVA opening that matters more | 14 |
| Billing | What counts as a billable unit, and the rules that stop a per unit price becoming a dispute | 15 |
| Release | Acceptance tests and the four release states, so nothing is sold above the state it is actually in | 16 |
| Forms | Autofill from what the system already knows, how manager and supervisor resolve, and the fields that must never be pre-filled | 17 |
| Analytics | A defined measure library, dashboards users build themselves, multi-year comparison and drill down to the record | 18 |
| Events | Grouping related incidents under one event, by location or period, without changing any individual obligation | 19 |
| Anonymous reporting | On every report type, enforced technically rather than by a flag, with a claim code for two-way contact | 20 |
| Marketing | Art direction, the exact page copy and the named image inventory | 21 to 23 |

One blocker sits above all of this

AI document generation currently times out after 35 to 60 seconds, returns a 503, and still saves a document whose body reads `Error: AI provider slow, please retry`. The AI key is live, because the concierge answers in about ten seconds, so this is a generation route timeout rather than an outage.

Document generation is the product. It is the first thing a trial account does and the thing the price is justified by. Nothing in this specification should ship ahead of fixing it.

02

## Design direction

Brighter, lighter, and premium without being loud. The constraint that shapes every decision below: this product is read for hours by people in bright places, on dusty phones, in kitchens and cabs, and some of them do not see well.

### The palette

The original palette used a deep petrol primary on a warm paper ground and read heavy. Raising saturation rather than dropping contrast fixed the weight. The primary then moved again, from teal to indigo, which is where it has settled.

Canvas

#f7fafc

cool near white

Brand

#4338ca

7.9:1 with white

Brand bright

#6366f1

graphics only

Accent

#fbbf24

never carries text

Success

#047857

5.5:1

Warning

#b45309

5.0:1

Danger

#cf2222

5.4:1

Info

#0369a1

5.9:1

Three rules hold the palette together.

- **Text stays dark.** Lightening body text is the one change that would make the product harder to read rather than brighter. Brightness comes from the grounds, the fills, the charts and the chrome.
- **Indigo is the primary.** It carries a white button label at 7.9:1 and works as link text at 7.5:1, so it never needs a size or weight exception to be legible. It is also clear of the two colours already owned in this market, the blue of SafetyCulture and the orange of HazardCo.
- **The amber is an accent, not a brand colour.** At 1.6:1 against white it cannot legally carry text or an icon, and it is never the only signal of a state. An active nav item gets an amber rail plus a tinted background plus a bold label, so the amber reinforces and never carries.
- **Every colour has a named ground.** A token is approved against the specific surface it sits on, in both themes, and the contrast figure is recorded beside it.

#### Industry colours

Each industry has one saturated accent, used in exactly three places: a three pixel rail on an industry scoped card, the industry badge, and that industry's series in a cross industry chart. It is never a theme that recolours the application, because an account only ever has one industry.

Retail moved off purple when the primary became indigo. Purple sat 28 degrees from the brand on the colour wheel, close enough that a retail card rail beside an active nav item read as a mistake rather than a distinction. Deep olive is the one part of the wheel still free: it clears every other accent and the brand by at least 68 degrees. Transport blue is the next closest at 43 degrees, which is tight but holds because it is visibly cyan against the brand indigo.

Trades

#c2410c

5.2:1

Hospitality

#be185d

6.0:1

Transport

#0369a1

5.9:1

Healthcare

#047857

5.5:1

Retail

#3f6212

7.1:1

### Buttons

| Role | Fill | Label | Where |
| --- | --- | --- | --- |
| Primary | Indigo `#4338ca` | White, 7.9:1 | One per page, top right. The single most likely next action. |
| Secondary | White, 1px grey border | Dark ink | Alternatives beside the primary. Export, filter, cancel. |
| Ghost | None until hover | Dark ink | Row actions and toolbar items where a bordered button would create visual noise. |
| Destructive | White, red border and red label | Red `#cf2222` | Delete and archive. Filled red is reserved for the confirmation step inside the dialog, never the trigger on the page. |

Button height is 36px standard and 44px on touch. Hover moves the fill to `#3730a3`, press darkens it again and drops it one pixel, and both run at 80ms. Focus is a two pixel indigo ring at a two pixel offset and is never removed. A loading button keeps its width, replaces the label with a spinner, and keeps the accessible name, so a screen reader still announces what is happening.

### Lighter data tables

Compliance work is table work, so this is where most of a user's time goes. The old treatment used a grey header band and heavier rules, which made long registers feel dense. The lighter version:

- Header row drops to `#f1f6fa`, which reads as a tint rather than a band, with the label in 12px medium.
- Row rules drop to `#e8eef4`, a one pixel light rule under every row, with no zebra striping. Striping was a fix for tables without rules and it fights the status colours.
- Hover is a single very light wash. Selection uses the stronger brand tint so it is distinguishable from hover.
- Rows are 36px on desktop and 44px on touch. Density comes from tightening whitespace, never from shrinking text. 13px is the floor for anything a person reads.
- Reference numbers, dates, licence numbers, quantities and currency set in the mono face with tabular figures, so a column scans. Names and free text stay in the sans face.
- Status is always the last column, because that is where the eye lands and it is what the user came for. Never more than six columns on desktop.
- Default sort is by urgency rather than alphabetically. A credential register opens sorted by expiry ascending, so the thing about to lapse is at the top.

### A lighter, premium backend

Premium in this category does not mean decorated. It means a person can tell, in one glance, what needs them. Five moves get there.

- **One number first.** Every screen has a single most important figure, set large in the mono face. Everything else is secondary by size, not by colour.
- **White cards on a cool canvas.** The canvas is slightly darker than the cards, so cards lift without needing heavy shadows. A one pixel light border plus a barely there shadow is the house card.
- **Cool tinted shadows.** Shadows carry a slight blue bias rather than neutral black. This is the detail that stops a light interface looking washed out.
- **Earn density.** A new account shows few, large, well spaced elements. Density arrives as the account fills, not before.
- **Restrained radius.** Nothing above ten pixels in the app. Oversized radii read as consumer software, not compliance software.

On "not busy"

The audited build served 51 sidebar items to a one person account and rendered a compliance score of 75 on an empty database. Both are the same mistake: showing everything the system can do rather than everything this account can act on. The cure is in section 03 for navigation and section 11 for pages, and the rule is the same in both. If acting on it needs data the account does not have, or a module the industry does not use, it is not on screen.

### Typography and capitalisation

| Role | Face | Used for |
| --- | --- | --- |
| Display | Bricolage Grotesque | Marketing headlines, page titles, plan names on pricing cards. Characterful without being decorative. |
| Interface | Atkinson Hyperlegible Next | Everything in the application. Drawn by the Braille Institute specifically to be legible to low vision readers: letterforms are differentiated rather than harmonised, so a capital I, a lowercase l and a numeral 1 cannot be confused. In a product read for hours by people checking licence numbers, that is worth more than elegance. Falls back to Atkinson Hyperlegible, then Public Sans. |
| Data | IBM Plex Mono | Metrics, dates, licence and reference numbers, currency. Tabular figures throughout. |

The mono face matters more than it sounds. A column of expiry dates or licence numbers in a proportional face cannot be scanned. In mono it can.

#### Sentence case, everywhere

The build currently sets nav items, table headers, field labels, buttons and section headings in capitals or title case, inconsistently. Capitals slow reading, remove the shape a reader recognises a word by, and read as shouting. The rule is sentence case for everything, with one exception.

| Element | Wrong, as built | Correct |
| --- | --- | --- |
| Nav item | `DOCUMENT LIBRARY` | `Documents` |
| Table header | `EXPIRY DATE` | `Expiry date` |
| Field label | `Worker First Name` | `First name` |
| Button | `GENERATE SWMS` | `Generate SWMS` |
| Page title | `Credential Management` | `Credentials` |
| Status pill | `EXPIRED` | `Expired` |
| Section heading | `Site Work & Safety` | `Site work` |

The single exception is the eleven pixel sidebar group header, which is structural furniture rather than content and takes small caps with letter spacing. Acronyms keep their capitals: SWMS, HACCP, SIRS, NDIS, CoR, RSA, FSS, AHPRA, NHVR, ABN. Proper nouns keep theirs. Nothing else does.

### Motion

Motion explains what just happened: where a panel came from, which row changed, that a save landed. Nothing moves for decoration, because scattered animation is the clearest signal that software was generated rather than designed.

| Token | Duration | Used for |
| --- | --- | --- |
| `duration-instant` | 80ms | Hover, press, checkbox tick |
| `duration-fast` | 140ms | Dropdown, tooltip, status pill change, toast entry |
| `duration-base` | 200ms | Modal, drawer, accordion, row insert and remove |
| `duration-slow` | 320ms | Side sheet slide, nav group expand, chart series draw in |
| `duration-count` | 600ms | KPI count up and compliance score ring sweep, on first paint only |

#### Where motion is allowed

- A side sheet slides in from the edge it is anchored to, so the user knows where it came from and where it will go back to.
- A newly created row fades and slides down four pixels into place, with one gentle overshoot, so the user sees where the thing they just made landed.
- A deleted row collapses its height rather than vanishing, so the list does not jump under the cursor.
- A status pill cross fades when it changes, which is how a user notices a credential moved from current to expiring.
- KPI numbers count up once on first paint. Never on refresh, because a number that re animates every poll is unreadable.
- Charts draw their series left to right once on load.
- Skeleton rows at the real row height while loading, so the layout does not jump.

#### Where it is not

No animated page transitions. No parallax. No elements sliding in on scroll. No spinning logos. No bouncing icons. No carousel that moves on its own. Every animation sits inside a `prefers-reduced-motion` guard that drops it to an opacity change at 80ms, because for some users motion causes nausea rather than delight.

**Completion is never conveyed by movement alone.** A progress bar that fills, a tick that draws itself or a row that slides into place must each be accompanied by a text state a screen reader can announce and a reduced motion user can read. If turning the animation off removes the information, the animation was carrying the information, which is a defect.

### Graphics

High quality here means purpose built and consistent, not stock. Four categories, and nothing outside them.

- **Icons.** One family, line style, 1.6px stroke, 20px grid, drawn on the same optical weight. Never two icon libraries in one product, which is the fastest way to look assembled rather than built.
- **Empty state and explainer figures.** Flat geometric shapes in the brand teal and its tints. No illustrated people, which are the clearest signal of a templated build, and no third party illustration packs.
- **Data graphics.** The six series palette, a faint grid, an emphasised endpoint, direct labels beyond four series. Charts get the same care as type.
- **Marketing figures.** Real product screens at real data, cropped tight, on a soft gradient wash. A screenshot of the actual dispatch board sells better than any abstract graphic, and it also forces the product to look good, which is the point.

Two gradients exist, both for marketing and empty state grounds only. Never behind text, never on a button, never on a chart.

### Accessibility, built in

This is a product sold to businesses with a legal duty of care. Accessibility is part of the product rather than a later pass, and it is also a procurement question that government and enterprise buyers will ask.

| Requirement | How it is met |
| --- | --- |
| Text contrast | Every text token clears 4.5:1 on its named ground, in both themes. The lightest permitted text is 5.2:1, which leaves headroom rather than sitting on the line. |
| Non text contrast | Input borders, control outlines, focus rings and chart marks clear 3:1. The amber accent does not, which is why it never carries meaning alone. |
| Keyboard | Every action reachable without a mouse. Visible two pixel focus ring at all times. Logical tab order. Arrow keys move between table rows. Row actions reachable without hover, which is the common failure in compliance tables. |
| Screen reader | Real semantic markup. Tables use `th scope`, sortable headers are buttons carrying `aria-sort`, every form control has a real label, every icon button has an accessible name, and status is announced as text rather than inferred from colour. |
| Colour independence | Status is always colour plus a word plus a shape. A red pill says "Expired". A greyscale print of any register is still readable, which also matters because registers get printed for auditors. |
| Text scaling | Layout holds to 200% zoom with no loss of function and no horizontal scrolling. Relative units throughout, so a user who has set a larger default font gets it. |
| Touch targets | 44px minimum on touch, with primary actions in the lower third of the screen where a thumb reaches. |
| Motion | `prefers-reduced-motion` respected on every animation without exception. |
| Errors | Named in text next to the field, never colour alone, and the message says what to do rather than what went wrong. |

#### Low vision mode

A switch in the user profile, not buried in an admin area, which does four things: raises every body size by two steps, raises all borders to the strong token, forces the high contrast variant of every status colour, and turns off all non essential motion. It is a user level setting that persists per person rather than per account, because the person who needs it is not necessarily the account owner.

### Five document objects

The build treats a document as one kind of thing, which is why the library has a generated document sitting beside a template. They are five distinct objects with different lifecycles, different permissions and different retention, and conflating them is what makes the library confusing to use and unsafe to audit.

| Object | What it is | Rules |
| --- | --- | --- |
| **Template** | The approved starting point for a document type, per industry and jurisdiction | Versioned. Carries its audience, applicable activity, owner, reviewer, source and effective date. Only a safety or quality manager publishes a version. A customer never edits a template in place. |
| **Draft** | A work in progress against a template | Private to its author and the reviewer until submitted. Autosaves. Can be abandoned without trace. Never appears in a register or an evidence pack. |
| **Issued record** | An approved, versioned document in force, such as a current SWMS | Immutable once issued. A correction creates an amendment carrying a reason, a link to what it replaces and the reviewer. Signatures attach to this object and the version, never to the template. Superseded versions stay readable. |
| **Regulator form** | A submission to an external authority, such as a reportable incident notification | Drafted by the authorised notifier, submitted by the authorised approver. Stores the submission reference and the confirmation separately. Never auto filed. The interface does not label it submitted without a portal reference or a human confirmation. |
| **Evidence pack** | A bundle assembled for a third party: a builder, a council officer, an assessor, an insurer | A dated snapshot with its scope recorded, not a live view. Carries the customer brand as at generation. Reissued rather than edited. Who it went to and when is part of the record. |

Two consequences worth stating. A generated draft does not replace an official certificate, and the product must never imply it does. And a document generated before a rebrand keeps the brand and version it was issued under, because reissuing history to match current branding destroys the evidentiary value of the original.

### The customer logo on generated documents

A SWMS, a food safety program, a CoR plan or an audit pack is handed to a head contractor, a council officer, an assessor or an insurer. It is the customer's document, so it carries the customer's brand and not SafeBase's.

| Where | Treatment |
| --- | --- |
| Document header | Customer logo top left at a fixed 120px bounding box preserving aspect ratio, business name and ABN beside it, document title and version on the right. |
| Every page footer | Business name, document reference, version, page number, and the date generated. This is what makes a document defensible eleven months later. |
| Certificates and induction records | Logo centred above the certificate title, with the signature block and issue date below. |
| Audit and evidence packs | Logo on the cover page and on each section divider. |
| Worker facing pages | QR induction pages, the worker app and emailed notifications carry the customer logo, because a worker should see their employer rather than a vendor. |
| Admin interface | Stays SafeBase branded. The customer's own brand applies to what their workers and third parties see. |

#### Collection and fallback

The logo is asked for at the moment the first document is generated, not in a setup wizard, with the reason attached: "this goes on the document you are about to produce." Accepted as PNG, JPG or SVG, with a dark and light variant optional. If no logo has been uploaded, the document uses the business name set in the display face at 20px, which looks deliberate rather than broken. There is no SafeBase logo on a customer document at any point, including on the free and trial tiers, because a document with a vendor logo on it is less useful to the customer and therefore worth less.

The customer also supplies one brand colour. The system derives the usable set and checks contrast automatically. If the colour fails 4.5:1 as text on the light ground, it is kept as a fill and accent only and a darkened variant is generated for text, which is the same treatment the SafeBase amber receives. The customer is told in one line what happened. They upload a logo and pick a colour, and they never touch a token.

03

## Menu, header and footer

The audited build served 51 sidebar items to a one person trades account, including a food safety link belonging to hospitality and a "Legacy Documents" item leaking internal naming. This replaces all three surfaces.

SafeBase Trades and construction Search workers, documents, sites⌘K Trial · 9 days

Today

Overview

Inbox 4

People

Workers

Credentials 2

Site work

SWMS

Site inductions

Toolbox talks

Records

Incidents

Documents

Tomorrow on site

Every crew member due on site tomorrow, and whether they are cleared to be there.

Cleared

14

Blocked

2

Expiring 7d

3

Sites

4

The shell at trades, day nine of a trial. Fourteen items rather than 51, grouped under six subheadings, with the industry module named for what it is rather than labelled generically.

### The menu

Seven groups, in the same order for every industry, each with a subheading. What sits inside them changes by industry. Nothing is ever added to the top level.

| Group | Contains | Purpose |
| --- | --- | --- |
| Today | Overview, Inbox | What needs you now. The landing surface. |
| People | Workers, Credentials, Inductions | Who works here and whether they are cleared to. |
| *Industry primary* | Three or four industry modules | The work this business actually does. |
| Records | Incidents, Documents, Registers | Evidence that already exists. |
| Risk | Risk register, Actions | What could go wrong and who is fixing it. |
| Insight | Reports, Analytics | Trends and board ready output. |
| Settings | Business, Team, Billing, Capabilities | Owner and safety manager only. |

The industry primary group is the single biggest difference between accounts, and it is named after the work rather than the software.

| Industry | Group name | Items |
| --- | --- | --- |
| Trades and construction | Site work | SWMS, site inductions, plant and equipment, toolbox talks |
| Hospitality | Food safety | Temperature logs, HACCP tasks, allergens, cleaning schedule |
| Transport and logistics | Fleet and fatigue | Dispatch board, pre starts, work diary, chain of responsibility |
| Healthcare and aged care | Care quality | Reportable incidents, quality standards, screening and registration, restrictive practices |
| Retail | Store operations | Lone worker, quick induct, roster compliance, customer incidents |

#### How 51 items becomes 14

Items appear as the account earns them. Three tiers.

- **Day one, 14 items.** Overview, Inbox, Workers, Credentials, the three or four industry modules, Incidents, Documents, Risk register, Actions, Reports, Settings.
- **On first use.** Competency matrix appears at five workers. Sites appears when a second site is added. Inspections appears when an inspection template is first used. Plant and Substances appear when the first asset or chemical is entered. Multi site rollups appear at three sites.
- **Opt in from Settings, Capabilities.** Partner portal, webhooks, API keys, automations, white label branding. Each listed with a one line explanation and moved into the sidebar once switched on.

Everything in the later tiers stays reachable from day one through the command palette, which is the pressure valve that makes hiding safe.

#### Interaction

- Groups collapse and remember their state per user. A transport scheduler who never opens Insight collapses it once.
- Active item: brand tinted background, bold label, and a two pixel amber rail on the left edge.
- Hover: a very light wash at 80ms. Nothing moves horizontally, because sliding nav items make a list hard to aim at.
- Count badges sit right aligned on the item and appear only when the count is above zero and actionable. Four overdue credentials earns a badge. Forty eight documents does not.
- Collapsed to a 64px icon rail on narrow desktop, with the label in a tooltip on hover and focus.
- The sidebar is rendered from the server capability response rather than a static list, so the same registry that returns `403 feature_not_available` decides what is shown. This is the fix for the food safety link appearing in a trades account.

### The header

One row, 56px, six elements in a fixed order, and nothing else is ever added.

| Position | Element | Behaviour |
| --- | --- | --- |
| 1 | Logo and business name | Returns to Overview. Shows the customer logo in own brand mode. |
| 2 | Business and industry badge | Shows the active industry. For a user holding several business accounts, this is the switcher, with a compliance score beside each. |
| 3 | Search | Opens the command palette. Shows the `⌘K` hint rather than hiding it, because the palette is only useful if people know it exists. |
| 4 | Trial or plan state | During a trial, days remaining and an upgrade link. On view only, a lock chip linking to billing. On a paid plan, nothing, because a paid customer does not need reminding. |
| 5 | Notifications | Bell with an unread count. Opens a panel grouped under subheadings: needs you, waiting on others, and done. Each item carries its action inline, so a credential can be acknowledged without leaving the panel. |
| 6 | Profile | Avatar with initials. Menu: name, email, role and business at the top, then My credentials, Profile and notifications, Accessibility, Switch business, Keyboard shortcuts, Help, and Sign out last and styled as the destructive item. |

The header does not carry navigation. Everything is in the sidebar or the palette, because two navigation systems in one product means neither gets learned.

#### Breadcrumbs

Inside the page rather than the header, above the page title, and only below the second level. `Workers · Dale Mwangi · Credentials`. Every segment is a real link, and the last segment is the current record and is not a link.

### The command palette

`Cmd/Ctrl+K` searches every record and every action, whether or not the relevant nav item is visible. It searches workers, credentials, documents, incidents, risks, sites, vehicles, participants and actions by verb: "generate SWMS", "log incident", "add worker", "export audit pack". Results group under subheadings by type, recent items show first on an empty query, and the first result is selected so Enter does the obvious thing.

Scope is enforced before anything is returned, including titles, counts and suggestions. A supervisor searching a name they are not permitted to see gets no result rather than a redacted one, because a count or a greyed title still discloses that the record exists. Search is also industry aware: "white card" finds the credential, "fridge" finds venue checks, and "reportable incident" returns only the workflows that account actually runs.

### The footer

Two footers, for two different jobs.

#### In the application

A single 40px row, muted, carrying only what a user in a compliance product occasionally needs: the account name and plan, a link to what changed this month, status, and help. It does not carry marketing links, social icons or a sitemap, because a person inside the product has already bought it.

#### On the marketing site

Four columns under subheadings, which is the structure the current footer lacks.

| Industries | Platform | Resources | Company |
| --- | --- | --- | --- |
| Trades and construction Hospitality Transport and logistics Healthcare and aged care Retail | Documents and SWMS Credentials and expiry Incidents and regulators Risk register Analytics Academy API and webhooks | Pricing Build a quote WHS guides by state What changed in the law Help centre System status | About Partners and consultants Security and data Accessibility statement Privacy Terms Contact |

Below the columns, one line: the business entity, ABN, and a short statement that SafeBase is a compliance management system and not legal advice. That line is worth having, because it is the first thing a cautious buyer looks for.

04

## Signup and plan choice

A buyer who signed up to find out whether this product is any good should not be asked for eight minutes of data entry first. Signup collects the minimum that lets the product produce something real, and the plan is chosen inside it.

### The five steps

| Step | Asks for | Why here |
| --- | --- | --- |
| 1. Industry | One of five | Decides every module, document type, credential and regulator pipeline that follows. This is the single most consequential answer and it comes first. |
| 2. Size | The primary unit count for that industry: workers, venues, drivers, beds, participants or stores. Number of sites. | Drives the recommended tier and the price shown on the next step. |
| 3. Plan | Three cards, with the recommended one marked, and a monthly or annual toggle | The buyer picks their plan here, so they know what they are trialling and the account is provisioned against a known tier. No card is taken. |
| 4. Account | Full name, work email, password, role | The minimum to create a user. |
| 5. Business | Business name, primary state | State decides which regulator, which legislation and which document variants apply. It cannot be deferred. |

Under two minutes, no credit card, and the plan is visible rather than guessed at. Everything else is collected progressively, at the moment it is first needed, with the reason attached. ABN is asked for when the first document is generated, because the document needs it. A site address is asked for when the first site is created. A field with a visible reason gets answered. A field in a wizard gets guessed at.

Then the first real output, within ninety seconds

Immediately after signup the account contains one generated document relevant to that industry, produced from the signup answers plus industry defaults. Trades gets a SWMS. Hospitality gets a food safety program. Transport gets a chain of responsibility plan. Healthcare gets a quality standards self assessment. Retail gets a lone worker procedure.

That document is the product demonstrating itself, and it is also why the generation timeout is the highest priority bug in the system. It breaks the first ninety seconds of every trial.

### What each industry is asked at step 2

The unit asked for is the one that industry already budgets in, because a price in an unfamiliar unit cannot be compared to anything and therefore cannot be approved.

| Industry | Primary unit | Also asked | Conditional follow up |
| --- | --- | --- | --- |
| Trades | Workers on the tools | Active sites, trade type | Do you engage subcontractors, and roughly how many businesses |
| Hospitality | Venues | Staff across all venues, licensed yes or no | If licensed, do you have gaming machines |
| Transport | Drivers | Heavy vehicles, depots | Fatigue scheme: standard hours, basic or advanced. Accreditation held |
| Healthcare and aged care | Service type first, then beds or active participants | Sites, clinical staff count | Registrations held: ACQSC, NDIS, neither. This decides which reportable incident pipelines run. |
| Retail | Stores | Staff across all stores | Do you sell food, alcohol, tobacco or vaping products. Does anyone ever work alone. |

Healthcare asks service type before the unit count, because a residential aged care provider is priced per bed and an NDIS or home care provider is priced per active participant, and the two are different businesses with different obligations. Asking "how many beds" of a home care provider is the kind of question that loses the sale in the first thirty seconds.

### Progressive setup

A dismissible checklist docks bottom right with four steps and time estimates, and it never blocks a route. Completion is what moves the compliance score out of its "not enough data" state.

- Add your first worker, 30 seconds
- Upload a credential, 1 minute
- Generate your first document, 1 minute
- Invite your safety manager, 30 seconds

The compliance score shows an em rule until at least three inputs exist. The audited build showed 75 on an empty account, which is worse than showing nothing, because it teaches the user that every number in the product is invented.

### Industry seed data

On signup, every account is pre loaded with its industry's defaults, each marked as a starting point: risk register processes, activities and controls; the credential types that industry tracks with their standard validity periods; the document templates available to generate; the Academy modules that apply; and the regulator pipelines that run. Sample records, one example document, one incident and one risk, are included, visibly labelled as samples, with a one click action to clear them.

This is what makes the first session feel like a configured product rather than an empty database, and it is the largest single differentiator against form builder competitors where the customer has to construct the register themselves.

05

## Industry field dictionary

What SafeBase collects, at which level, and when. Every field below is either required because a document or a regulator needs it, or it is not collected. A field with no downstream use is a field that makes onboarding worse.

The three collection rules

**Required at creation** means the record cannot be saved without it, because the record is meaningless without it. Keep these lists short.

**Required before use** means the record saves, but the thing it feeds is blocked until the field is filled, and the block says which field and why. A worker saves without a licence number, but cannot be rostered to licensed work.

**Progressive** means asked at the moment it is first needed, with the reason attached.

### Business level, all industries

| Field | When | Feeds |
| --- | --- | --- |
| Legal entity name | At creation | Every document header, every certificate |
| Trading name | Progressive | Documents, worker facing pages, where it differs from the entity |
| ABN | Before first document | Document headers, contractor packs, insurer and head contractor submissions |
| ACN, if a company | Progressive | Officer duty records, board packs |
| Primary state or territory | At creation | Which Act applies, which regulator, which document variant, notification routes and timeframes |
| Other states operated in | Progressive | Multi jurisdiction document variants. Matters most for transport and for any business crossing a border. |
| Registered and postal address | Before first document | Document headers, regulator correspondence |
| Industry and sub type | At creation | Modules, documents, credentials, pipelines, seed data |
| Primary unit count | At creation | Tier, price, and the shape of the dashboard |
| Logo, light and dark | Before first document | Every generated document and worker facing page |
| Brand colour | Progressive | Own brand mode, with automatic contrast checking |
| Officers and responsible persons | Before first document | Due diligence records, and the escalation top tier. Name, position, email, mobile. |
| WHS representative or safety contact | Before first document | Named on documents, consultation records, default escalation |
| Health and safety representatives, if elected | Progressive | Consultation evidence, which is a question asked at audit |
| Workers compensation insurer and policy number | Progressive | Incident records, return to work, contractor packs |
| Public liability insurer, policy number, expiry | Progressive | Contractor prequalification packs, with expiry tracked like any credential |
| Emergency contact and after hours number | Before first document | Emergency plan, which is mandatory for every workplace |

### Multi site: what a site must carry

Multi site is not a setting. It appears when a second location is created, and from that point every record in the system carries a location, every register can be filtered by it, and every score can be read by it. The question "which site" has to be answerable for any record, because that is the first question an inspector asks.

#### Required at creation, every industry

| Field | Note |
| --- | --- |
| Site name | What the crew calls it, not a formal address. "Brunswick East" beats "Site 004". |
| Site reference or code | Auto generated, editable. Appears on every document and every export. |
| Full address with state and postcode | Drives the jurisdiction applied to records at this site, which can differ from the business primary state. |
| Site type | Industry specific list. Decides which checklists and inspections apply. |
| Status | Planned, active, suspended, closed. A closed site keeps its records and stops accepting new ones. |
| Site manager | A real user, not a text field, because this is the tier two escalation target and the default approver. |

#### Required before the site is operational

| Field | Why it is blocking |
| --- | --- |
| Emergency assembly point and evacuation contact | The emergency plan is mandatory per workplace and cannot generate without it |
| First aid provision and trained first aiders at this site | Named in the emergency plan and checked at audit |
| Site specific hazards | Pre populated from the industry library, then confirmed or amended per site. This is what makes a document site specific rather than generic, which is the difference between a compliant SWMS and a worthless one. |
| Operating hours and whether anyone works alone | Triggers the remote and isolated work obligations and the lone worker module |
| Geolocation | Set from the address, adjustable. Used for geo fenced inspections and site sign on. |

#### Progressive, per site

Site induction content and version, access and parking instructions, amenities, utilities isolation points, nearest hospital, contractor list, plant stationed at the site, chemicals stored on site, council or landlord contact, lease or permit expiry, and any site specific permit such as a fire safety statement.

#### Multi site behaviour

- **Rollup appears at three sites.** A side by side comparison table of all sites by compliance domain, a heatmap of sites against domains, and a drill down into any single site.
- **Site scoped roles.** A site manager sees only their sites. This is attribute based rather than role based, so a person can manage two sites out of nine.
- **Inheritance with override.** Policies, templates and controls are set at business level and inherited by every site, which can override with a recorded reason. The reason is what an auditor asks for.
- **Transfers keep history.** Moving a worker between sites keeps every credential, induction and incident attached to the person, and records the move.

### Trades and construction

#### Per site, additional

| Field | Feeds |
| --- | --- |
| Principal contractor, or us | Decides who holds the WHS management plan duty |
| Project value | At $250,000 the construction project duties and the WHS management plan obligation trigger, and at $350,000 in Victoria. The system should apply the threshold for the site's state rather than the business state. |
| Project start and expected completion | Document review cycles, site diary, SWMS retention clock |
| Builder or client contact | Evidence pack recipient, which is the most common reason a trades account exports anything |
| High risk construction work categories present | Multi select against the 18 categories, or 19 in Victoria. This is the field that determines which SWMS are required, so it is the most important field in the trades data model. |
| Asbestos register exists, and asbestos present | Mandatory where asbestos is identified or likely. Blocks certain work types until answered. |
| Site sign on method | QR, kiosk or manual. Decides how the daily site register is built. |

#### Per worker, additional to the common worker record

Trade and qualification, white card number and issue date, last date on site (because a white card holder with more than two years out of the industry needs to re do it), high risk work licence classes with numbers and expiry per class, trade licence or registration number with its state and expiry, electrical or plumbing licence class where relevant, asbestos awareness, working at heights, confined space and first aid currency, and apprentice status with year and supervising tradesperson.

### Hospitality: per venue

| Field | When | Feeds |
| --- | --- | --- |
| Venue name and type | At creation | Restaurant, café, pub, club, hotel, QSR, function venue, caterer. Decides checklists. |
| Address, state, local council | At creation | Council is the inspecting authority, so it is collected rather than derived, and it is the recipient of the inspection pack. |
| Food business registration number and renewal date | Before operational | Council registration, tracked for expiry |
| Food safety classification | Before operational | Whether the venue is category one, handling unpackaged ready to eat potentially hazardous food, which decides whether the Standard 3.2.2A records tool is mandatory |
| Nominated food safety supervisor | Before operational | A real user. One per premises, with the certificate on file and five year currency tracked. This is the first thing an environmental health officer asks for. |
| Liquor licence number, type, expiry | Conditional | Only if licensed. Drives the RSA register and the incident register obligations. |
| Licensee and approved manager | Conditional | Named on the licence, personally accountable |
| Trading hours and whether late night | Before operational | Shift level RSA coverage, lone worker and close down risk |
| Gaming machines and RCG requirement | Conditional | Responsible conduct of gambling register and advanced RCG for senior staff |
| Seating capacity and kitchen type | Progressive | Evacuation planning and cleaning schedule scope |
| Refrigeration units, each named | Before operational | Every fridge, freezer, cool room, bain marie and display unit is its own record with a name, a target range and an alarm threshold. This is the spine of the temperature log. |
| Thermometer assets and calibration dates | Progressive | Calibration log, which is an audit question |
| Cleaning zones | Progressive | Kitchen, front of house, bathrooms, cool rooms, ducting, each with its own frequency |
| Pest control provider and next service | Progressive | Pest records, which councils ask for |
| Menu items and allergen matrix | Progressive | The eleven declared allergens against each menu item, using the prescribed names. Plain English allergen labelling has been fully enforceable since 25 February 2026. |
| Suppliers with certification expiry | Progressive | Supplier compliance and recall traceability |

### Transport and logistics

#### Per driver

| Field | When | Feeds |
| --- | --- | --- |
| Full name, date of birth, employee or contractor | At creation | Work diary, driver register, accreditation records |
| Driver licence number, class, state, expiry | Before dispatch | HR, HC or MC class checked against the vehicle being allocated. Blocks dispatch if lapsed. |
| Medical certificate type, date, expiry, restrictions | Before dispatch | Fatigue scheme drivers require periodic medicals, and a lapsed medical blocks dispatch |
| Fatigue scheme | Before dispatch | Standard hours, basic fatigue management, or advanced. Decides which work and rest limits the scheduler is held to. |
| Work diary type and number | Before dispatch | Written diary or an approved electronic work diary, with the device identifier |
| Base location and usual depot | At creation | The 100km radius from base test, which decides whether a work diary is required at all |
| Dangerous goods licence, class, expiry | Conditional | Only if the operation carries dangerous goods |
| Forklift and other high risk licences | Progressive | Warehouse and yard work |
| Induction into the accreditation system, signed and dated | Before dispatch | A signed induction is a standard requirement under the accreditation modules, not optional paperwork |
| Drug and alcohol test history | Progressive | Testing program records and the test rate against target |
| Fitness for duty declaration, per shift | Daily | Signed before dispatch. The dispatch board shows signed and unsigned. |
| Cumulative work hours and next mandatory rest | Computed | The dispatch block. Not a stored field but the most important number about a driver. |

#### Per vehicle

Registration and state, VIN, make, model and year, vehicle type and configuration, gross and combination mass ratings, registration and CTP expiry, accreditation module the vehicle sits under, concessional or higher mass limit approvals, performance based standards approval where held, last and next service by date and by kilometres, odometer, current defect status and whether out of service, last roadworthy or inspection, telematics or electronic work diary device identifier, and the trailers or dollies it is permitted to tow.

#### Per depot or site

Depot name and address, whether it is a nominated base for the radius test, yard traffic management plan, loading and unloading facilities, maintenance performed on site or outsourced with the provider named, and weighbridge or on board scale availability.

### Healthcare and aged care

This industry has two quite different shapes, and the data model must not force one into the other.

#### Residential aged care, per facility

| Field | When | Feeds |
| --- | --- | --- |
| Facility name and service ID | At creation | Regulator correspondence and reporting |
| Approved provider name | At creation | Regulator correspondence and reporting |
| **Registration category** | At creation | The field that decides which obligations actually apply. Applicability of the strengthened Quality Standards depends on it: the lower categories do not carry the requirement at all, and the higher categories carry progressively more of the standards. Mapping all seven to every provider is wrong and a quality manager will see it on the first screen. Categorise at onboarding, apply only the standards that category attracts, and keep the applicable set on the record rather than deriving it in the interface. |
| Operational bed count, and funded places | At creation | Price, care minutes targets, quality indicator denominators |
| Wings, houses or units with bed counts | Progressive | Incident location, outbreak containment, staffing allocation |
| Beds as individual records | Progressive | Bed number, wing, room, occupancy status, and current resident reference. An incident, a restrictive practice and a pressure injury all attach to a bed and a resident. |
| Infection prevention and control lead | Before operational | A named role required in residential aged care |
| Clinical governance lead and committee | Before operational | Governance evidence, where the provider's registration category attracts the governance standard |
| On site kitchen | Progressive | If yes, the food safety program and Standard 3.2.2A obligations apply, which many providers overlook |
| Care minutes target and actuals | Monthly | Funding and reporting, split by registered nurse, enrolled nurse and care worker |

#### NDIS and home care, per active participant

| Field | When | Feeds |
| --- | --- | --- |
| Participant reference | At creation | Internal identifier. Held separately from clinical records, with access restricted by policy group. |
| Service types delivered | At creation | Decides which practice standard modules apply, including the high intensity and behaviour support modules |
| Supports delivered in the home, or in the community, or both | At creation | Lone worker obligations for the staff attending |
| Service address and access notes | Before service | Worker safety, which is a genuine hazard in home based care |
| Status and start date | At creation | Active participant count, which is the billing unit |
| Behaviour support plan in place, and authorisation status | Conditional | Restrictive practice records, authorisation expiry, and the reportable incident test for unauthorised use |
| Restrictive practices in use, by type | Conditional | Register, monitoring frequency, and reporting |
| Assigned workers and the required credential set | Before service | Credential gated rostering for this participant |
| Nominee or guardian contact | Progressive | Incident notification and complaints |

#### Per clinical worker, additional

AHPRA registration number, profession, registration type and expiry, any conditions, undertakings or notations on the registration, continuing professional development hours against the board requirement, worker screening clearance number with its state and five year expiry, working with children check where applicable, NDIS worker orientation module completion, code of conduct training date, immunisation and serology status, and the mandatory training set for the role with completion and refresh dates.

A note on AHPRA verification

There is no public bulk registration check. Verification runs as a scheduled per practitioner check against the public register and should be presented to the customer as a 24 hour service level rather than live. Promising real time verification is a promise the data source does not support.

### Retail: per store

| Field | When | Feeds |
| --- | --- | --- |
| Store name and number | At creation | Network reporting and league tables |
| Format | At creation | Supermarket, fashion, convenience, fuel, pharmacy, bottle shop, QSR, big box. Decides the checklist set. |
| Address, state, centre or strip | At creation | Jurisdiction, and centre management as an emergency contact |
| Ownership | At creation | Corporate or franchise. Decides what head office can see and direct. |
| Trading hours, and whether open after dark | Before operational | Lone worker risk and close down procedure |
| Does anyone ever work alone, and when | Before operational | Triggers the remote and isolated work duty, the check in schedule and the escalation chain. This is the single most important retail field. |
| Check in interval and escalation contacts | Conditional | Lone worker monitoring. Missed check in escalates in minutes, not hours. |
| Cash held on site and banking pattern | Before operational | Hold up risk assessment and cash handling procedure |
| Duress alarm and CCTV present, and monitoring provider | Progressive | Incident timestamping and the emergency procedure |
| Age restricted products sold | Conditional | Multi select across alcohol, tobacco, vaping, knives. Drives the refusal log, staff training currency and underage purchase testing. |
| Food handling on site | Conditional | If yes, a food safety supervisor and food handler training obligations apply, plus refrigeration records |
| Refrigeration units, each named | Conditional | Temperature exceptions and corrective actions |
| Plant on site | Progressive | Slicers, ovens, balers, forklifts, pallet jacks, each with maintenance and operator licence requirements |
| Store manager and area manager | At creation | Escalation tiers two and three |
| Headcount by employment type | At creation | Casual proportion predicts induction load, which is the main retail workload |

06

## Adding people

Two things get confused in most WHS products: adding a *person* to a register, and giving a person a *login*. SafeBase separates them, because most workers never log in and should not be billed or blocked as if they would.

### The model

Worker record

A person in the compliance register. Holds credentials, inductions, training, incidents and signatures. Created by a manager. Does not need an email address. Counts toward the priced unit.

User account

A login with a policy group. Created by invitation to an email address. Can be attached to an existing worker record or stand alone, as a head office user does. Does not add to the priced unit.

Worker access

A lightweight self service route for a worker with no login: a magic link or a QR scan that lets them see their own credentials, sign a document and report a hazard. No password.

### Worked example: adding a worker in trades and construction

A six person electrical contractor takes on a new second year apprentice starting Monday on a commercial fit out. Here is the whole path, and who does what.

#### Step 1. The office manager creates the worker, 30 seconds

From Workers, the primary action is Add worker. The form asks four things only: first name, last name, mobile, and start date. Employment type defaults to employee and role defaults to the most common role in the account. The record saves on four fields, because a half entered worker in the system is better than a complete worker in someone's head.

On save, a toast confirms it and offers the obvious next step inline. The system then does three things without being asked:

- Applies the **required credential set** for the role. For an apprentice electrician in New South Wales that is white card, first aid, and the apprentice registration, with asbestos awareness and working at heights flagged as conditional on the work type.
- Applies the **required induction set**: the business WHS induction, plus a site induction for each site they are assigned to.
- Creates the worker as **not cleared**, and says so plainly on the record: "Not cleared for site work. Three items outstanding."

#### Step 2. Credentials get onto the record, three possible routes

| Route | Who does it | How it goes |
| --- | --- | --- |
| Manager uploads | Office manager | Photograph or PDF of the card, then the type, number, issue and expiry dates. Where the card is readable, the fields are pre filled from the image and the manager confirms rather than types. |
| Worker uploads | The apprentice | An SMS with a link. They photograph their white card on their phone. No login, no app install. This is the route that actually gets used. |
| Bulk import | Office manager | Where the business already keeps a spreadsheet of tickets, covered below. |

Each credential lands as **unverified**. A credential has three states: unverified, verified, and rejected. Verification is a named person confirming the document matches the record, and who verified it and when is recorded, because that is the question asked after an incident.

#### Step 3. Induction, by the supervisor

The business WHS induction is assigned automatically and completed on the worker's phone before Monday. The site induction is either completed in advance or completed at the gate by QR scan, which adds them to that day's site register and checks their credentials in the same action.

#### Step 4. The clearance gate, by the system

The worker becomes cleared when every required credential is present, verified and unexpired, and every required induction is complete. Until then, assigning them to a site shows a block with the reason and a one tap path to fix it. The block is at the data layer rather than a warning banner, so it holds whether the assignment is made in the web app, on a phone, or through the API.

Override, deliberately uncomfortable

An owner or safety manager can override a block. It requires a typed reason, it is time limited to that shift, it notifies the officers, and it writes a permanent record that survives deletion of the assignment. Overrides appear on their own report, because an override pattern is itself a finding.

No other policy group can override. A site supervisor who could override a credential block would remove the point of having one.

#### Step 5. Monday on site

The supervisor's dispatch view shows the apprentice green. They scan the site QR, which signs them on, confirms clearance, and presents the SWMS for the day's high risk work for signature. The signature attaches to the person, the SWMS version, the site and the timestamp, which is the chain that proves induction before entry eleven months later.

#### Step 6. Ongoing, by the system

The white card now sits in the credential register with its expiry. Reminders run at 90, 60, 30, 14, 7 and 1 days, routed by policy group as set out in section 07. On expiry the worker drops out of cleared status automatically and out of any future roster they were assigned to, and the supervisor is told which shifts are now short.

### Who adds a worker, by industry

| Industry | Usually added by | Credentials usually verified by | The clearance that matters |
| --- | --- | --- | --- |
| Trades | Owner or office manager | Office manager | White card, high risk work licence, trade licence, site induction |
| Hospitality | Venue manager, often mid shift on a phone | Venue manager | Food handler training, RSA where licensed, and a food safety supervisor rostered on every shift |
| Transport | Operations or compliance manager | Compliance manager, never the scheduler | Licence class, medical, fatigue scheme induction, fitness for duty each shift |
| Healthcare and aged care | HR or practice manager, with a quality manager sign off | Quality manager, because this is a registration obligation | AHPRA registration, worker screening clearance, mandatory training, orientation module |
| Retail | Store manager, with head office visibility in a network | Store or area manager | Induction completed before the first shift, plus age restricted sales training where applicable |

Two patterns follow from this table. In hospitality and retail, the person adding workers is doing it in a hurry, on a phone, between other tasks, so the add flow has to work in four fields and under a minute. In transport and healthcare, the person adding workers is accountable for the verification, so the flow needs a visible verification step and an audit trail rather than speed.

### Six ways to get workers in

A new customer with 40 existing staff will not hand type them. The import is the difference between an account that gets used and one that goes quiet after day two.

| Route | Best for | How it works |
| --- | --- | --- |
| **1. Single form** | One new starter | Four fields, saves immediately, everything else progressive. |
| **2. Spreadsheet upload** | Migrating an existing list | Accepts CSV, XLSX and Google Sheets exports. Columns are mapped on screen rather than requiring a fixed template, because every business names its columns differently. A preview shows the first ten rows as they will land, errors are listed per row with the row number, and valid rows import while invalid rows stay behind for correction. Nothing is rejected wholesale for one bad cell. |
| **3. Paste a table** | A list in an email or a Word document | Paste directly into a grid. Columns are detected and mapped the same way. This is the route for the business whose staff list lives in an email thread. |
| **4. Bulk invite by email** | Office based teams | Paste addresses, pick a policy group and a site, send. Each person completes their own profile and uploads their own credentials. The register fills itself. |
| **5. Self registration by QR or link** | Site gates, inductions, high turnover casuals | A poster at the gate or a link in a group chat. The worker enters their details, uploads credentials, completes the induction, and lands in the register as pending verification. A manager approves in one tap. This is how a retail chain inducts 30 casuals in a week. |
| **6. Contractor self registration** | Subcontractor businesses, labour hire, external providers | The contracting *business* is invited, not each person. They get a portal, add their own people, upload their own insurances and licences, and keep them current. Their expiries flow into the head contractor's dashboard without anyone chasing by email. This is the clearest competitive gap in the Australian market and the biggest time saver for trades and transport. |

#### Rules that apply to every route

- **Duplicates are detected, not created.** Matching on name plus mobile, or name plus date of birth, with a merge screen rather than a silent skip.
- **Imports are reversible.** Every import is a batch with a timestamp and an undo for 24 hours. A 200 row mistake must not need 200 deletions.
- **Partial is allowed.** A worker with a name and nothing else is a valid record flagged as incomplete. The alternative is customers keeping a shadow spreadsheet.
- **Credential files come too.** A folder of PDFs or photographs can be dropped in and matched to workers by filename, with the unmatched ones presented for manual assignment.
- **Every import previews before it commits**, and says in one line what will happen: "38 workers will be added, 2 rows have errors, 1 looks like a duplicate of Dale Mwangi."

07

## Policy groups

A policy group bundles three things that are usually configured separately and then drift apart: what a person can see and do, where they sit in approval and escalation, and which notifications reach them on which channel.

### The six base groups

| Group | Scope | Can | Cannot |
| --- | --- | --- | --- |
| Owner or officer | Whole business, all sites | Everything, including billing, industry change, override of a clearance block, and deletion | Nothing restricted, but every destructive action is logged against them by name |
| Safety or quality manager | Whole business, all sites | All compliance data, approvals, regulator submissions, verification, override, reporting | Billing, deleting the business, changing the industry |
| Site, venue, fleet or store manager | Their assigned locations only | Manage workers and records at their locations, approve inductions, close actions, verify credentials | See other locations, override a clearance block, submit to a regulator |
| Supervisor or team lead | Their team, within a location | Assign work, complete inspections and checks, report and investigate incidents, deliver inductions | Verify credentials, approve their own closures, change policies |
| Worker | Themselves only | See and update their own credentials, complete inductions and training, sign documents, report a hazard or incident, check in | See anyone else's records |
| External or read only | A defined scope, time limited | View and export an evidence pack for the scope granted | Edit anything, see anything outside the scope, or keep access past the expiry date |

Access is role based with a location overlay, so a person can hold the site manager group for three sites out of eleven. Field level restriction sits on top for personal information: date of birth, licence numbers, medical certificates, worker screening results and participant records are visible to the groups that need them and nobody else, which matters most in healthcare.

### Industry groups, added to the six

| Industry | Additional groups | What they are for |
| --- | --- | --- |
| Trades | Principal contractor Subcontractor admin Builder or client | The principal contractor collects and monitors subcontractor documents. The subcontractor admin manages their own people inside the portal. The builder gets time limited read only access to an evidence pack rather than an emailed zip file. |
| Hospitality | Food safety supervisor Licensee or approved manager Shift lead | The food safety supervisor signs off daily records and is the named certificate holder. The licensee owns the liquor incident register. The shift lead completes the open and close run. |
| Transport | Scheduler Driver Workshop or maintenance Compliance manager | Separating the scheduler from the compliance manager is a chain of responsibility requirement in practice: the person who schedules work must not be the person who clears a fatigue breach. The scheduler gets the dispatch block and cannot lift it. |
| Healthcare | Clinical governance lead Authorised notifier Authorised approver Behaviour support practitioner Care worker | The notifier and approver split mirrors the regulator portals: one person drafts a reportable incident, a different person submits it. Both are recorded. |
| Retail | Area manager Head office or franchisor Lone worker monitor | Head office can see the network and push a directive, with what it may see in a franchise network bounded by the franchise agreement rather than by convenience. |

### Where each group sits in a process

Three processes, as examples, showing the same group structure doing different work.

| Process | Raises | Actions | Approves or closes | Notified |
| --- | --- | --- | --- | --- |
| Credential expiring | System | Worker uploads renewal | Manager verifies | Worker, then supervisor, then safety manager, then officers, widening as the date approaches |
| Incident | Any worker, including anonymously | Supervisor investigates | Safety manager approves the closure, and never the person who completed it | Supervisor and site manager immediately, safety manager and officers if notifiable |
| Reportable incident, healthcare | Any worker, with the first aware time captured | Authorised notifier drafts | Authorised approver submits to the regulator | Quality manager within minutes, chief executive and board within the hour for a priority one |

Closer and approver are never the same person

This is the single most common complaint about competing Australian WHS platforms: the person who completes a corrective action can mark it approved. SafeBase enforces separation by default on corrective actions, incident closures, credential verification and regulator submissions. A one person business is the exception, and in that case the product says plainly that the owner is self approving rather than pretending a control exists.

### Notification routing

Routing is set per policy group, per event type, and per channel, with sensible defaults so a new account never has to configure it.

| Group | Default channels | Reasoning |
| --- | --- | --- |
| Worker or driver | Push and SMS. No email. | Workforce email open rates do not support a compliance obligation. An expiring licence reaches a tradesperson by text or not at all. |
| Supervisor or shift lead | In app, push, and a daily digest | They are on the floor. Per event email would be noise. |
| Site, venue or store manager | In app, email, push, daily digest at 7am | They plan the day before it starts. |
| Safety or quality manager | In app, email, daily digest, and immediate for anything with a regulator clock | They own the deadline. |
| Owner or officer | Weekly digest. Immediate SMS only for a regulator clock, a compliance score fall of more than ten points in seven days, or a notifiable incident. | An owner who gets everything reads nothing. |
| Head office or franchisor | Weekly network rollup | They manage by exception across many stores. |

#### Escalation

Five tiers, the same shape everywhere: worker, then supervisor, then location manager, then safety or quality manager, then officer or board. Each tier has a configurable interval, with defaults of 24 hours between tiers for credentials, four hours for incidents, and 30 minutes for a missed lone worker check in. An unacknowledged notification escalates. An acknowledged one stops.

#### Two rules that prevent the usual failures

- **Notifications are scoped to location.** A manager at one venue does not receive alerts about another venue. This is the second most common complaint about competing products and it is the fastest way to train people to ignore alerts.
- **Every recipient can tune their own channels** in Profile and notifications, but cannot switch off a legal obligation class. A quality manager can move regulator clock alerts from email to SMS. They cannot turn them off.

08

## Tiers and pricing cards

Four tiers, priced in the unit each industry already budgets in, and raised across the board from the first edition. The price is carried by a named list of things no competitor at any price does, which is what the pricing page has to lead with.

### The ladder

All figures in Australian dollars excluding GST, monthly. Annual is ten months of the monthly rate.

| Industry | Billed by | Essential | Professional | Enterprise |
| --- | --- | --- | --- | --- |
| Trades and construction | workers and sites | **$199** 10 workers, 1 site then $12 a worker | **$549** 40 workers, 5 sites then $9 a worker, $59 a site | **$1,199** 120 workers, sites unlimited then $7 a worker |
| Retail | stores | **$169** 1 store then $149 a store | **$389** 2 stores then $259 a store | **$1,290** 6 stores then $199 a store |
| Hospitality | venues | **$229** 1 venue then $199 a venue | **$479** 2 venues then $369 a venue | **$1,590** 6 venues then $329 a venue |
| Transport and logistics | active drivers | **$279** 5 drivers then $39 a driver | **$549** 12 drivers then $39 a driver | **$1,299** 30 drivers then $32 a driver |
| Aged care, residential | in service beds | **$549** 40 beds then $12 a bed | **$899** 50 beds then $18 a bed | **$2,190** 100 beds then $24 a bed |
| NDIS and home care | active participants | **$329** 15 participants then $16 each | **$749** 50 participants then $12 each | **$1,799** 150 participants then $9.50 each |
| Allied health and practices | clinicians | **$259** 10 clinicians then $19 each | **$579** 40 clinicians then $15 each | **$1,299** 100 clinicians then $11 each |

Every tier is a base price that includes a quantity, then a rate for each unit above it. This replaces the flat multiplication in the first edition. It quotes better, because a small customer sees a real starting price rather than an arbitrary number, and it defends better, because the included quantity and the overage rate are both written down before anything is billed. Section 15 sets out what actually counts as a unit.

A fourth tier sits above Enterprise and is never shown as a price. **Network** covers a franchisor, an industry association or a WHS consultancy running SafeBase across a portfolio of client businesses, with their own branding, their own billing relationship and a portfolio console. It starts at A$2,999 a month and is quoted.

#### Where this lands at the top

| Customer | Monthly | Annual | What they are replacing |
| --- | --- | --- | --- |
| 200 bed residential aged care group | $4,590 | $45,900 | A quality consultant retainer plus audit preparation engagements, typically $3,000 to $15,000 each |
| 40 venue hospitality group | $12,776 | $127,760 | A food safety consultancy, per venue council remediation, and an operations manager's week each month |
| 60 truck fleet | $2,259 | $22,590 | Chain of responsibility advisory and accreditation audit preparation, against directors carrying personal liability |
| 120 store retail network | $23,976 | $239,760 | Network induction administration, lone worker monitoring contracts, and public liability claim exposure |
| Six person electrical contractor | $199 | $1,990 | Paper, a template pack, and the owner's Sunday afternoons |

The one place I would still hold the line

Everything above is higher than the first edition, which is the call you have made twice and it is defensible from Professional upward, because those buyers have a compliance budget and are replacing something measurable.

Essential for a sole trader or a two person outfit is the exception. HazardCo sells that buyer at A$119 a month including phone access to human safety advisers. At A$199 SafeBase is within arguing distance and wins on the product. Much above that and the comparison stops being about quality, because the buyer never gets as far as comparing. My recommendation is to hold Essential near A$199 and put the ambition into Professional and Enterprise, where the ladder now reaches considerably higher than before.

### What justifies the price

A premium price needs a list a buyer can check. These are the things SafeBase does that no Australian competitor at SMB pricing does, and the pricing page should lead with them rather than with a feature count.

Regulator clocks that run themselves

An incident is classified at intake and routed into the right pipeline, with a live countdown against the real statutory deadline: a 24 hour reportable incident, a 30 day follow up, a 60 day final report, a notifiable occurrence. The clock starts from first awareness by any staff member, which is the legal test and the thing providers get wrong. Competitors store the incident. They do not run the clock.

Clearance enforced at the data layer

A non compliant assignment is blocked when it is made, not reported after the shift. It holds in the web app, on a phone and through the API, because it sits below all three. Every other product in this market warns.

Configured for the industry on day one

The risk library, credential types with their validity periods, document templates, training modules and regulator pipelines are all pre loaded for that industry. A form builder makes the customer construct the register themselves, which is the work they were trying to avoid.

Contractor self registration

The subcontractor business maintains its own people, insurances and licences in a portal, and the expiries appear in the head contractor's dashboard without a chasing email. This is the clearest gap in the market.

Separation of duties by default

The person who completes a corrective action cannot approve it. The scheduler who allocates a run cannot clear a fatigue breach. The notifier who drafts a regulator submission cannot submit it. This is the top recurring complaint about the incumbents.

Real API and webhooks on every plan

Including Essential. Competitors gate integration behind an enterprise tier, which is the thing that makes a growing business feel punished for growing.

Stop anchoring the price against fines

The current pricing page says A$7,990 is "6.9% of one WorkSafe prosecution" against an average of A$116,979. The median Victorian fine in 2025 was closer to A$31,000, which makes the real figure about 26%, and an informed buyer or their adviser will do that arithmetic in front of you.

Anchor on replacement instead: your documents, registers, credential tracking and audit packs for less than an hour of consultant time a month. That claim survives scrutiny. Fine figures can stay as supporting context if they quote the median and the maximum rather than a selected average.

### What each tier includes

#### Common to every industry

| Capability | Essential | Professional | Enterprise | Network |
| --- | --- | --- | --- | --- |
| Worker and credential register with expiry alerts | Yes | Yes | Yes | Yes |
| AI document generation | 20 a month | Unlimited | Unlimited | Unlimited |
| Incident, hazard and near miss reporting | Yes | Yes | Yes | Yes |
| Risk register, pre populated | Yes | Yes | Yes | Yes |
| Corrective actions with separation of duties | Self approve noted | Yes | Yes | Yes |
| Mobile app, offline capture | Yes | Yes | Yes | Yes |
| API and webhooks | Yes | Yes | Yes | Yes |
| Sites or locations | 1 | 5 | Unlimited | Unlimited |
| Credential gated assignment | Warn only | Enforced | Enforced | Enforced |
| Regulator pipelines with live clocks | No | Yes | Yes | Yes |
| Contractor self registration portal | No | 5 businesses | Unlimited | Unlimited |
| Own brand mode on documents and worker pages | Logo only | Yes | Yes | Full white label |
| Custom analytics and saved reports as widgets | No | Yes | Yes | Yes |
| Multi site rollups and heatmaps | No | At 3 sites | Yes | Portfolio wide |
| AI predictions and forecasting | No | Yes | Yes | Yes |
| Scheduled board and governance packs | No | No | Yes | Yes |
| Single sign on and SCIM | No | No | Yes | Yes |
| Named adviser access through the partner network | No | Quarterly | Monthly | Included |
| Portfolio console across client businesses | No | No | No | Yes |

#### What changes by industry

| Industry | In Essential | Added at Professional | Added at Enterprise |
| --- | --- | --- | --- |
| Trades | SWMS generation, site inductions, toolbox talks, plant register | QR site sign on, contractor portal, site diary, WHS management plan for projects over the threshold, multi site | Project rollups, builder read only access, job management integration |
| Hospitality | Temperature logs, cleaning schedule, food safety program, FSS and RSA register | HACCP task runs, allergen matrix, council inspection pack, shift level FSS and RSA coverage against the roster, supplier compliance | Group console, venue heatmap, sensor integration, gaming register |
| Transport | Driver and vehicle registers, pre start inspections, licence and medical tracking | **HVA readiness: the safety management system mapped to the Safety Management System Standard 2026, with a gap view before audit.** Dispatch board with fatigue blocking, chain of responsibility plan and party map, mass and maintenance records, notifiable occurrence pipeline, approved work diary records pulled in | HVA and legacy accreditation audit packs, driver scorecards, telematics integration, bundled approved work diary |
| Healthcare and aged care | Worker registration and screening tracking, incident register, mandatory training | Reportable incident pipelines with live clocks, evidence mapped to the standards that provider's registration category actually attracts, restrictive practices register, complaints register with its clocks | Board and governance packs, quality indicator submissions, care minutes tracking, multi facility rollups |
| Retail | Store register, induction, customer incident log, chemical register | Lone worker check in with escalation, quick induct, roster compliance, age restricted sales log | Network console, head office directives, store league tables, geo fenced inspections |

Each figure above is the base plus the overage at that quantity. A 200 bed provider on Enterprise is $2,190 plus 100 beds at $24. Show that arithmetic on the quote rather than only the total, because a finance manager who cannot reproduce the number will not approve it.

Every tier card names one thing it does *not* do. A page that only lists inclusions reads as marketing, and the limit is what makes the rest believable. Essential says "warns on a non compliant assignment rather than blocking it, and does not run regulator clocks." Professional says "no board packs and no single sign on." Enterprise says "one business, not a portfolio."

### The pricing cards

Four cards on a row at desktop, stacking at tablet, with a monthly and annual toggle above showing the saving as a figure rather than a percentage. The second card is marked recommended, raised slightly, given the only coloured border and the only shadow on the page.

#### What each card carries, in this order

1. **Plan name** in the display face, and one line saying who it is for in the customer's words. "For a growing business with several sites and a named compliance person" beats "For scaling teams".
2. **The price, in the industry's unit**, large, in the mono face, with the unit spelled out beneath. "$18 per bed, per month" is checkable. "$899" is not.
3. **What it works out to** for the size the visitor entered, computed live: "for your 86 beds, A$1,548 a month". This single line does more selling than the feature list, because it removes the arithmetic the buyer would otherwise do wrong or not at all.
4. **One sentence of value**, naming the outcome rather than the feature. "Blocks a non compliant shift before it is rostered, and runs your reportable incident clocks."
5. **Six to eight inclusions**, never more. Written as outcomes, grouped under two subheadings so the list is scannable rather than a wall of ticks. Everything above the previous tier is marked as new.
6. **The limit**, one line, in muted text, with no tick and no cross. Plainly stated.
7. **The action.** "Start 14 day trial" on every card, with "no credit card" directly beneath it in small text, because that is the objection being removed.
8. **A link to the full comparison**, which is the long table rather than a longer card.

#### Rules for the cards

- **Never a wall of ticks.** Eight inclusions per card, and the comparison table carries the rest. A card with 30 rows is read by nobody.
- **Price in the industry unit, always.** The hospitality page says per venue. The aged care page says per bed. A single generic pricing page across five industries is the fastest way to lose all five.
- **No crossed out fake discounts** and no countdown timers. This buyer is making a compliance decision and false urgency reads as a reason not to trust the vendor with their records.
- **The quote path is a peer of the cards**, not a footnote: a panel beside them saying "tell us about your business and get a price and a scope in two minutes".
- **GST stated once**, clearly, at the top. An Australian business buyer checks for this and its absence reads as amateur.

### The requirements quote engine

This is the mechanism that lets SafeBase publish a credible entry price and still quote A$5,000 a month without either number being wrong. Ten questions, under two minutes, and the answer appears before any contact details are asked for.

1. Industry, and sub type where it matters
2. Primary unit count: workers, venues, stores, drivers, beds or participants
3. Number of sites or locations, and the states they are in
4. Do you engage subcontractors or external providers, and roughly how many businesses
5. Do you hold or need an accreditation or registration
6. Are you subject to a mandatory regulator notification scheme
7. Does anyone's job include compliance, or does it sit with the owner
8. What are you using now: paper, spreadsheets, another platform, or a consultant on retainer
9. What made you look today: an audit, an incident, a client requirement, a renewal, or planning ahead
10. Which of these do you need in the first 90 days, across the modules

The output is three things on one screen: a recommended tier with a monthly and annual price; a scope statement naming the modules, document types, credentials tracked and regulator pipelines that will run; and a replacement estimate set against what they said they are paying now.

Question 8 sets the ceiling honestly. A business on paper is replacing nothing and buys on price. A business paying a A$1,500 a month retainer is replacing something measurable, and the conversation becomes about scope. Question 9 sets urgency and routes the lead: an audit date is a sales call, planning ahead is a trial. Answers persist, pre fill signup, and arrive in the account so onboarding skips what was already asked. Nobody answers the same question twice.

### Founding customers

Twenty five seats, about five per industry, at half of list for 24 months. In exchange: a 30 minute call fortnightly for the first eight weeks, permission to use their name, and a written case study by day 90. Setup done by hand, with their existing documents and registers imported for them.

Vary size deliberately within each industry, because five similar businesses agreeing on a price teaches nothing. For healthcare that means two small NDIS providers, one home care provider, one residential facility and one multi site group. For transport, fleets of about five, 20 and 50 drivers.

Quote the price out loud early in every conversation and watch the reaction. The signal worth having is not that they started a trial. It is that they did not flinch at the number, and then paid it.

09

## Trial, then view only

Fourteen days, every feature unlocked, no credit card. What matters is day 15, because the event that makes someone buy compliance software usually arrives weeks or months after they first looked.

### During the trial

Full access to everything in the plan they chose at signup, plus every add on, so they see the ceiling rather than the floor. Three emails only: day 0 with the first generated document attached, day 7 with their compliance score and what is still missing, day 13 with their plan and a one click upgrade. The header carries days remaining, and that is the only place the trial is mentioned inside the product.

### Day 15: everything becomes view only

The account does not lock, does not shrink to a cut down tier, and loses nothing. It becomes readable in full and editable nowhere. This is a deliberate change from the first edition, which proposed a small free tier.

| Still works | Does not |
| --- | --- |
| Every screen, every module, every record created during the trial | Creating, editing or deleting anything |
| Search and the command palette across all data | Generating a document |
| Filtering, sorting and drilling into any register or report | Submitting to a regulator |
| Viewing and downloading documents already generated | Inviting a user or adding a worker |
| Exporting their own data, in full, at any time | Running an inspection, check or induction |
| Their own compliance score and analytics, frozen at the last computed value with the date shown | Receiving reminder or alert notifications |

Data export stays available deliberately. A customer who can leave with their records is a customer who trusts the vendor enough to stay, and in a compliance product that holds legally required evidence, holding records hostage is both wrong and a reason not to buy.

### What "smoothly locked" means

The lock is a property of the account read once at render, not a wall in front of the app. Six rules.

- **No route is blocked.** Every page the user could reach on day 14 renders identically on day 15, with its real data. Nothing redirects to a billing page, because a redirect loop is how a trial ends in a complaint rather than a sale.
- **Controls become inert, not invisible.** A disabled control keeps its position, its label and its data. The layout does not move. Buttons take the locked tokens, which keep the label readable at 5.2:1, because greying data into illegibility is the usual mistake.
- **Every inert control says why, once.** Hover, focus or tap gives one line: "Read only while your trial has ended. Choose a plan to edit." The message is identical everywhere, so the user learns it once rather than reading twenty variations.
- **One banner, dismissible, sticky per session.** At the top of the page: what state the account is in, what still works, and one action. It does not reappear on every route in the same session.
- **The lock is enforced server side.** Every write endpoint returns a specific status with a machine readable reason, so the API, the mobile app and the web app behave identically. A disabled button in the interface is a courtesy, not a control.
- **Unlocking is instant and total.** Paying restores write access immediately, with no re onboarding, no re import and no data migration, and the account resumes mid task. Every reminder and alert that would have fired during the locked period is recalculated against today rather than replayed, so the customer gets the current position instead of three weeks of stale notifications.

#### Offline and queued writes

A worker can be in a basement or a cab with no signal while the account state changes underneath them, so the lock has to handle work that was captured before expiry and arrives after it.

- **Entitlement is rechecked at sync, not at capture.** A queued write arriving after expiry is rejected cleanly rather than half applied.
- **A rejected write is never silently dropped.** It stays on the device as a local draft with a visible state, and the person is told what happened and offered a permitted export of their own entry so the work is not lost.
- **Never show a sent receipt while offline.** Queued, syncing, delivered and acknowledged are four different states and the interface shows which one it is.
- **Duplicate submission is prevented on reconnect** through idempotency keys, because the common failure is a worker tapping submit three times on a bad connection and producing three incidents.

#### What happens to the clocks

Notifications stop during view only, because a product that cannot be acted on should not be sending obligations. The underlying dates keep running and nothing is deleted. On reactivation the account shows a single summary of what moved while it was locked: credentials that lapsed, actions that fell overdue, and clocks that advanced. That summary is the most persuasive upgrade prompt in the product, and it is honest, because it is simply what happened.

#### Retention

Records are kept in full for 12 months of view only at no charge, which comfortably covers the gap between a trial and a trigger. After 12 months of no activity the customer gets 30 days notice with a full export attached before the account is closed. WHS records carry statutory retention periods of five years and longer, and in healthcare far longer, so the notice has to be real and early rather than buried in terms.

10

## Saved, edited, deleted

A compliance product holds records people are legally accountable for. Every change has to be visibly acknowledged, and nothing destructive should be possible by accident or irreversible by surprise.

### The four responses

Worker added

Dale Mwangi. Three credentials outstanding before site clearance.

Add credential

Credential updated

White card expiry changed from 14 Mar 2027 to 2 Apr 2029.

Undo

Incident archived

INC-0241 moved to archive. It stays in reports and audit exports.

Undo

Saved, with one problem

Site saved. The emergency assembly point is still needed before this site can be used.

Fix now

Four shapes. Each names the record, states what changed in specific terms, and carries the one action most likely to be wanted next.

| Action | Response | Rules |
| --- | --- | --- |
| **Saved** | Toast, top right, 4 seconds, green left edge | Names the record. Offers the next step inline, not a generic dismiss. Never the word "Success" on its own, which tells the user nothing. |
| **Edited** | Toast with undo, 8 seconds, blue left edge | States the old value and the new value where a single field changed. "Expiry changed from 14 Mar 2027 to 2 Apr 2029" is checkable. "Changes saved" is not. |
| **Deleted or archived** | Toast with undo, 10 seconds, red left edge | Says where it went and whether it still counts. Undo restores it completely, including its relationships. |
| **Saved with a gap** | Toast with amber left edge | The record saved, and the thing it feeds is blocked. Names the field and what is blocked, with a direct path to fix it. |

Toasts stack to a maximum of three, oldest dropping first, and pause their timer on hover and focus. Each is announced to a screen reader through a live region. An action with a visible result on the page, such as adding a row to the list you are looking at, animates the row in and does not also raise a toast, because the user already saw it happen.

### Inline confirmation, not just toasts

A toast is a notification and can be missed. Anything consequential also leaves a visible trace on the page.

- **Autosave on long forms** shows "All changes saved, 10:42am" beside the title rather than a toast per field. An incident investigation is not a form someone wants to lose.
- **Field level validation on blur**, with a tick for a valid entry on fields where correctness matters: an ABN, a licence number, an expiry date.
- **Every record carries its own history.** Who changed what, when, from what value to what value. In a compliance product this is the record, not a nice extra, and it is what an auditor asks for.

### Deletion

Three levels, and the product should almost always use the first.

| Level | Applies to | Interaction |
| --- | --- | --- |
| Archive, the default | Workers, sites, documents, incidents, risks, almost everything | One click, undo in the toast. The record leaves the working view and stays in reports, exports and the audit trail. A worker who has left is archived and never deleted, because their induction and incident history is evidence. |
| Delete with typed confirmation | A record with dependents: a site with workers assigned, a template in use | A dialog naming exactly what else is affected, with a count, and requiring the record name to be typed. No undo afterwards, and the dialog says so before, not after. |
| Blocked | Anything with a statutory retention period that has not expired | Cannot be deleted by any user at any permission level. The dialog explains which retention period applies and when it ends. A notifiable incident record carries five years. Health monitoring records run to 30 years. |

A destructive dialog never has a red filled default button, the primary position holds cancel, and the dialog states the consequence in the customer's terms: "This removes 14 credential records and 3 induction records attached to Dale Mwangi. It cannot be undone."

Bulk actions on more than ten records always confirm with the count and a sample of three affected names, because the most common support ticket in any register product is someone selecting all and then deleting.

11

## Frontend audit

Every page in the audited build, with a decision. The test applied to each: can a real person act on this page today, and does the page say what it is for.

### Marketing site

| Page | Decision | What it should hold |
| --- | --- | --- |
| Home | Redesign | Lead with the industry chooser, because a visitor self identifies in one click and everything after is specific. One headline naming the outcome, a real product screenshot, the five industries as cards, three differentiators from section 08, and one call to action repeated twice. Not a feature grid. |
| Industry pages, five | Build | The most important pages on the site and currently thin. Each one: the pain in that industry's own language, the screen that solves it shown as a real screenshot, the regulators and obligations named, pricing in that industry's unit, and one customer in that industry. These are what rank and what convert. |
| Pricing | Redesign | Per industry cards as specified in section 08, the quote panel as a peer, the comparison table below, and the fine based anchoring removed. |
| Build a quote | Build | The ten question engine. Price and scope shown before contact details are requested. |
| Features, single long page | Delete | Replaced by the five industry pages. A generic feature list across five industries speaks to nobody, and it is the page that makes a specialist product look generic. |
| About, Contact, Privacy, Terms | Keep | Add a security and data page and an accessibility statement. Both are asked for in procurement and their absence costs deals in healthcare and government adjacent work. |
| Blog or resources | Redesign | Reframe as WHS guides by state and industry, plus a what changed in the law feed. That is the search demand and it is also a reason for a customer to return. |

### Application

| Page | Decision | Notes |
| --- | --- | --- |
| Dashboard or Overview | Redesign | Becomes the industry's one screen that matters, named for the work: Tomorrow on site, Open and close, Dispatch board, The clock board, Who is on. Six KPI tiles, then the single most important list. Not a wall of widgets. |
| Inbox | Build | Missing, and it is the page a safety manager should live in. One prioritised queue of everything needing a person: overdue credentials, running regulator clocks, unactioned corrective actions, missed check ins. Sorted by consequence and proximity to deadline. |
| Workers | Keep | Add a clear cleared or blocked column, which is the question the page exists to answer. Add the six import routes. |
| Credentials | Redesign | Default sort by expiry ascending, not alphabetical. Filter chips for expiring in 30, 60 and 90 days. Verification state visible. Hide non expiring credential types from the expiry view, which is a specific complaint about a competitor and easy to get right. |
| Industry module pages | Keep | Rename to the work rather than the software. Gate from the server capability response. |
| Food safety, visible in a trades account | Delete from trades | The API correctly returns 403. The navigation does not know. A gated route must render a short capability page explaining what the module is and which industries use it, never the module shell with failing data calls, which reads as broken software. |
| Legacy Documents | Delete | Internal naming leaking into the interface. Merge the records into Documents with a filter. |
| Document library and AI documents, two pages | Merge | One Documents page. Generate is an action on it, not a separate destination. A user does not think of a generated document as a different kind of object. |
| Incidents | Redesign | Add the first aware timestamp as a distinct field from the occurrence time, which is the legal test for every reportable incident clock and cannot be retrofitted later. Add anonymous reporting, which is required in practice for bullying and psychosocial reports. |
| Risk register | Keep | Already a genuine differentiator because it arrives pre populated. Surface that in onboarding, since customers do not know it is there. |
| Actions | Redesign | Enforce closer and approver separation. Add overdue grouping and an owner filter. |
| Reports and Analytics, two pages | Merge | One Insight area. Saved reports become dashboard widgets, which is the pattern that makes custom analytics worth paying for. |
| Settings, flat list | Redesign | Group under Business, Team and policy groups, Locations, Billing, Capabilities, and Integrations. Capabilities is where opt in modules live with a one line explanation each. |
| Six step setup wizard | Delete | Replaced by three signup fields and a progressive checklist. A full screen overlay across every dashboard route before the user has seen anything is the single worst thing in the current build. |
| Academy | Keep | Be precise about what it is. Awareness training is not nationally recognised training, and claiming otherwise in a product sold to compliance buyers is a serious risk. Label it accurately and partner for accredited units. |
| Any page with a fabricated score or placeholder data | Delete the data | The compliance score of 75 on an empty account is the clearest example. Empty states show an em rule and name the next action. |

Settle the destination count before claiming a reduction

Two passes over the trades sidebar produced two different figures, 51 destinations and 42, depending on when it was counted and whether sub items and deep links were included. Neither number is wrong but only one can be used publicly. Export the route manifest from the build, count it one way, and record the method beside the figure. The same applies to the template and Academy totals in section 16.

Before hiding or retiring any route, map its owners, inbound links, historical records, tasks and export paths, then redirect compatible old URLs preserving record and filter context. Never delete records as part of a menu cleanup.

### Three rules for every page

- **One primary action, top right.** Everything else is secondary or ghost. A page with three equally weighted buttons has no primary action.
- **A mandatory context sentence under the title**, written for someone who has never seen the page. "Every licence and certificate your team holds, with alerts before they lapse" rather than "Manage licences".
- **Filters persist per user per page.** A manager who always filters to one site should not re filter every morning.

12

## Predictions, reminders and alerts

The account accumulates data that can answer a better question than "what has expired". It can answer "what is about to go wrong, and where".

### Predictions worth making

Each one has to be specific, dated, and attached to an action. A prediction with no action is a horoscope.

| Prediction | Built from | Shown as |
| --- | --- | --- |
| Credential cliff | Expiry dates across the register | "Nine tickets lapse in the week of 16 March, including both your confined space tickets. Start renewals by 2 February." Expiry clustering is invisible in a list and obvious in a forecast. |
| Clearance risk by date | Credentials plus roster plus required sets | "On 14 March you are short a food safety supervisor at Brunswick for the Saturday night shift." |
| Compliance score trajectory | Twelve weeks of score history | A projection with a confidence band, and the three items contributing most to the direction. |
| Overdue action forecast | Action age, owner load, historical closure rates | "Four actions assigned to one supervisor are unlikely to close by their due date based on their last twenty." |
| Incident concentration | Incident type, location, time, role | "Six of your last nine manual handling incidents were at one store, on delivery mornings." |
| Seasonal load | Twelve months of history plus industry pattern | "Your incident rate rose 40% last December. Your casual intake starts in three weeks." |
| Document staleness | Review dates, legislative change feed | "Eleven SWMS reference a code of practice updated in September." |
| Audit readiness | Evidence completeness against the framework | A percentage against the relevant framework with the named gaps, which is how a quality manager justifies the spend upward. |

Three rules, or this feature destroys trust

**Never predict on thin data.** Below the threshold the panel says what it needs and when it will be able to answer, rather than guessing. A confident wrong prediction in a compliance product is worse than silence.

**Always show the working.** Every prediction links to the records it was built from. A quality manager presenting this to a board has to be able to defend it.

**Never predict about an individual's conduct or health.** Forecast credentials, workload, documents and patterns by location and role. Do not score people. That is both an industrial relations problem and a privacy problem, and it is not what the customer is buying.

### Reminders

Cadence by lead time, with recipients widening as the date approaches, as set out in section 07.

| Class | Examples | Cadence, days before |
| --- | --- | --- |
| Long lead | Registration renewal, high risk work licence, worker screening, accreditation audit | 180, 90, 60, 30, 14, 7, 1 |
| Medium lead | RSA, food safety supervisor, first aid, driver medical, trade licence, insurance | 90, 60, 30, 14, 7, 1 |
| Short lead | Plant pre start, monthly inspection, weekly cleaning audit, toolbox talk | 14, 7, 1 |
| Daily recurring | Temperature checks, pre trip inspections, lone worker check in | At trigger time, then escalating if missed |
| Post expiry | Anything lapsed | Daily, escalating one tier a day until resolved |

These are sensible defaults rather than legal requirements, and every one is configurable per account and per item type. Lapsing something is not a notification failure, so on expiry the system also acts: the worker drops out of cleared status, the plant item goes out of service, the document is flagged stale, and whoever is affected is told what changed.

### Alerts

An alert is different from a reminder: it is unplanned and it is now.

- **Regulator clock started.** Immediate, to the quality manager and the officers, with the deadline and the remaining time. Then at halfway, four hours, and one hour.
- **Missed lone worker check in.** Escalates within minutes, not hours, through the named chain, and ends at a monitored response rather than an email.
- **Temperature or environmental exception.** To the shift lead immediately, with the corrective action already created rather than merely a red number.
- **Fatigue limit approaching.** To the scheduler and the driver before the allocation is confirmed, not after the run.
- **Notifiable incident classified.** To the full escalation chain at once, because the statutory clock is already running.
- **Compliance score fall of more than ten points in seven days.** To the owner, with the contributing items named.

Alert fatigue is the failure mode. Three defences: alerts are scoped to the recipient's locations, an acknowledged alert stops escalating, and the system reports monthly on which alert types are being dismissed without action so the thresholds can be tuned rather than endured.

13

## Mobile

A large share of real use happens on a phone, on a site, in a kitchen, in a cab or on a shop floor. The mobile app is built from the same design system, with the same tokens, the same palette, the same type and the same accessibility rules.

### Identical to desktop

Palette and tokens, typography and sentence case, status colour meanings, the confirmation and toast model, the deletion levels, policy groups and permissions, the locked view only behaviour, and every accessibility rule including contrast, focus, screen reader support, text scaling and reduced motion. A worker using a screen reader on a phone gets the same product as a manager on a laptop.

### Deliberately different

| Area | Mobile treatment | Why |
| --- | --- | --- |
| Navigation | Bottom tab bar: Today, Records, a centre report action, Inbox, Me | Thumb reach. The centre action is always report: a hazard, an incident, a check in. |
| Tables | Become cards below 768px: identity as the title, status as a pill top right, remaining fields as label and value pairs | Never horizontally scroll a compliance table on a phone. A worker checking a licence will not discover a column off screen. |
| Capture | Camera first, and works offline, queuing to sync with a visible pending state | A basement site has no signal and the report still has to be possible. This is a specific weakness of competing apps. |
| Touch targets | 44px minimum, primary actions in the lower third | Gloves, cold hands, movement. |
| Forms | One question per screen for anything over six fields, with progress saved per step | A long scrolling form on a phone gets abandoned halfway and loses the entry. |
| Sign on | QR scan for site and shift sign on, which also checks clearance and presents the document to sign | One scan replaces a register, a credential check and a signature. |
| Big button mode | Larger targets and type, fewer elements per screen | High visibility glove use, and it doubles as the low vision mode on mobile. |

What a worker sees on mobile is their own record and today's tasks, and nothing else, because a worker policy group is scoped to themselves. A manager on the same app gets their location's board. The app is not a cut down version of the product, it is the same product scoped to the person holding the phone.

14

## Work diary and HVA

The decision to put an electronic work diary inside SafeBase, what that actually requires, and the larger transport opportunity that opened on 1 August 2026.

An EWD is a regulated approval, not a feature

An electronic work diary can only be used in place of a written work diary if that specific system holds an approval from the National Heavy Vehicle Regulator. Building the functionality is not the hard part. Getting it approved is, and until it is approved the records it produces are not a lawful substitute for the diary.

Twelve systems currently hold approval: Bustle, Hubfleet, Intellisoft TripAssist, Kynection Q by Quallogi, Logmaster, MTData Talon and Swift, Netcorp, Netstar, OneRoad, Safee, Step Global Smart eDriver 2.0, and Teletrac Navman Sentinel.

### What approval involves

| Step | What happens |
| --- | --- |
| 1 | Register a notice of intent with the NHVR. Advised rather than mandatory, and explicitly not an application. |
| 2 | Request the Application Toolkit, which carries the standard hours and basic fatigue management rule sets, the test data for both, driver distraction guidance and the training standards. |
| 3 | Build the system to the EWD Standards, including Schedule A. These cover recording integrity, tamper evidence, the audit trail, driver distraction and the evidentiary quality of what the system produces. |
| 4 | Apply for approval of the candidate system. |
| 5 | Take part in the NHVR assessment and provide evidence that the system meets the requirements. |

The NHVR publishes no fee and no timeframe for approval, and recommends engaging with its fatigue management team before lodging anything. It is also currently working with Transport Certification Australia to strengthen the framework, including the standards themselves and the testing and assessment protocols. Systems already approved continue to be usable under the amended law, which means the bar for a new entrant is being raised at exactly the moment SafeBase would be applying.

Read plainly: this is a multi month certification against an evidentiary standard, running through a regulator that is mid review, and it needs engineering effort that is not reusable anywhere else in the product.

### Three ways to have a work diary

| Option | What it means | Cost and risk |
| --- | --- | --- |
| **A. Seek approval** | Build to the EWD Standards and apply. SafeBase becomes the thirteenth approved system. | Highest. A specialist build, an unpublished timeline, a moving standard, and ongoing conditions of approval and use that SafeBase must hold for the life of the product. Nothing else in the roadmap advances while it runs. |
| **B. Partner and resell** | Bundle an approved EWD from one of the twelve, under a reseller or white label arrangement, billed inside the SafeBase subscription so the customer buys one thing. | Moderate. Commercial negotiation rather than certification. The customer gets a lawful diary and a single invoice, and SafeBase carries no approval obligation. |
| **C. Integrate** | Pull diary records from whichever approved system the operator already uses, and be the compliance layer over the top. | Lowest. Most operators of any size already run one, and replacing it is a cost they did not ask for. |

Recommendation

**Do C now, package B as the answer to the sales question, and hold A until transport revenue justifies it.**

C is where the value actually sits. The diary is a commodity: Hubfleet sells an individual EWD at about A$14 a month and a fleet EWD at about A$19 a driver. Nobody is choosing a compliance platform because of its diary. They are choosing it because the diary, the pre starts, the defects, the medicals, the licences and the chain of responsibility evidence all sit in one place and produce an audit pack.

B is what you say when a prospect asks "does SafeBase do the diary", which they will, in the first call. "Yes, included, through an approved provider" closes that objection without a certification project.

A only makes sense once transport is a proven segment and the margin lost to a partner exceeds the cost of approval. Make that a revenue triggered decision rather than a roadmap item.

One honesty rule, whichever path: claim EWD replacement only for a specifically approved solution and scope. Telling an operator that SafeBase replaces their diary when it does not hold an approval is the kind of claim that ends a transport sale and attracts regulator attention.

### The bigger transport prize: HVA

The amended Heavy Vehicle National Law and the new Heavy Vehicle Accreditation scheme took effect on **1 August 2026**. From that date the NHVR can no longer grant new NHVAS accreditation. The scheme is tiered:

| Tier | What it does |
| --- | --- |
| General Safety Accreditation | Mandatory for entry to the scheme. Granted on an audit that verifies the operator's safety management system complies with the Safety Management System Standard 2026. |
| GSA Maintenance Assurance Program | Adds maintenance assurance, and can exempt operators in Queensland and New South Wales from certain annual registration inspections. |
| Alternative Compliance Accreditation, Fatigue | Lets an operator tailor work and rest hours within the legislated limits. Requires GSA. |
| Alternative Compliance Accreditation, Mass | Mass management assurance, required for certain notices and permit schemes. |

This is the opening, not the diary

Entry to HVA now turns on passing an audit of a safety management system against a brand new standard. An auditable SMS is precisely what SafeBase is. Every accredited operator in the country has to produce one, to a standard published this year, and most of them have been running NHVAS module paperwork rather than an SMS.

So the transport product should lead with **HVA readiness**: the SMS document set mapped to the Safety Management System Standard 2026, the evidence attached to each element, a gap view showing what is missing before audit, and an audit pack an approved auditor can work from. Price it against what an operator would otherwise pay a consultant to write the SMS and sit the audit.

Build the HVA module ahead of any diary work. It is a deadline the whole segment shares, it needs no regulator approval to sell, and it is the reason an operator would move platform at all.

Carry the scheme version on the record. An operator may hold legacy NHVAS accreditation, be mid transition, or be freshly accredited under HVA, and the evidence required differs. Store the scheme, the tier, the effective dates and the transition status per operator, and never rewrite a historical record when the scheme changes underneath it.

15

## Billing boundaries

Section 05 says what a unit is made of. This says what counts on the invoice. Without it, every per unit price in section 08 becomes a billing dispute, because the customer and the system count differently.

### The pricing shape

Each tier is a base price that includes a quantity, plus a per unit rate above it, rather than a flat multiplication. A trades Essentials plan is A$199 including one site, not A$199 times something. This is both easier to quote and easier to defend, and it lets a small customer start without the price looking arbitrary.

### What counts

| Unit | Counted as | Does not count |
| --- | --- | --- |
| Business | One contracted legal operator, by immutable entity ID | Branches, which are sites. One franchise brand can span many independent legal businesses, each billed separately. |
| Active job site | Authorised concurrent projects | Draft, closed and archived jobs, which keep their evidence without consuming a slot |
| Venue or store | One trading location | Several fridges, departments, zones or checklists inside it. Co located independent venues count separately, and the rule is shown to the buyer. |
| Active driver | Once across all depots in the agreed period | Standby and archived drivers, who stay viewable. Dispatchers are not drivers. Seasonal cover is agreed before it is billed. |
| In service bed | Serviceable beds in contracted scope | Occupancy. A bed empty this week is still a bed. Bed moves do not create new units, and capacity events are auditable. |
| Active participant or client | One unique active service allocation | Enquiries, waitlists and closed files. Where allocations overlap, one agreed billing assignment with a duplicate review. |
| Clinic | Practices with no bed or caseload model | Double counting inside a mixed group, where the contracted streams are itemised instead |

### Rules that prevent the argument

- **The quote sets an agreed monthly capacity.** Usage screens show the live count, the committed quantity, the proposed change date and the next invoice estimate, so nothing arrives as a surprise.
- **Never silently bill a peak.** A spreadsheet import that briefly creates 300 workers is not a plan change. Importing is not purchasing.
- **Notify before exceeding a commitment**, and require explicit approval before any recurring increase. Prorate agreed increases.
- **A mistaken activation is correctable**, with the credit or next period adjustment visible to the owner and an audit entry against the correction.
- **Compliance never stops over a billing dispute.** Safety records, reminders and regulator clocks keep working while a quantity is being argued about. Withholding a statutory obligation as leverage is not a position to take in this market.

16

## Acceptance tests

What has to pass before a workflow is sold rather than merely built. A feature that appears in a menu, or shows a blank register, is not a feature.

### The four release states

Every module carries one, visibly, in Settings and on the pricing page. Nothing is sold above its state.

| State | Meaning | May be |
| --- | --- | --- |
| Specified | Designed and documented, not built | Shown on a roadmap. Never on a pricing card. |
| Sample data | Works against seeded examples | Demonstrated, clearly labelled as an example |
| Verified | Passes the tests below end to end | Sold, with its scope stated |
| Released | Verified and in use by paying customers | Claimed as a differentiator |

### What has to pass

| Test group | Pass condition |
| --- | --- |
| Five industries by four tiers | A seeded tenant per combination. Exercise owner, site manager, supervisor, worker, auditor and restricted case reviewer. Signup, role based landing, permitted actions, site separation, and a blocked out of scope workflow all behave. |
| Trial lifecycle | Move an account through active, expiring, expired and reactivated. Every previously authorised screen still opens, reads and exports work, and every new write is refused through the interface, the API, imports and automations alike. |
| Worker and site lifecycle | Create, bulk add, invite, verify, reject a stale edit, change site, transfer, end an assignment, archive, and recover. Data survives reload, on another device, and under a second authorised user. |
| Industry evidence | One real scenario per industry: a signed SWMS revision, a failed reading with a verified correction, a missed check in with responder failure, a vehicle blocked until signed release, and a late awareness touching two reporting schemes. |
| Every document | Per released template and jurisdiction: prefill, validation, save, reload, amendment, sign off, customer branding, unbranded fallback, accessibility, and correct output format. The PDF reconciles with the source record. |
| Access and data | Tenant isolation, site scoping, group inheritance and time bound auditor links, through normal authorised test fixtures. Data flows, backup and restore, AI subprocessors, residency and retention reviewed before any public claim. |
| Coverage | Export the actual route, template, role and entitlement manifest from the build and match every entry to an issue ID, evidence level, owner, expected result, build version and retest date. |

Two claims to reconcile before publishing either

The **243 templates and 88 Academy modules** currently claimed in public material have not been reconciled against released, verified items. Inventory them one row per item with a stable ID, industry, release state, reviewer, last check and a generated sample, then publish the number that survives. A buyer who finds a "coming soon" behind an advertised template stops believing the rest of the page.

The **aged care standards mapping** needs correcting rather than counting. Applicability depends on the provider's registration category: the lower categories do not carry the strengthened standards requirement at all, and the higher categories carry progressively more of them. Mapping all seven to every provider is wrong and a quality manager will see it immediately. Categorise the service at onboarding, apply the standards that category actually attracts, and keep a separate effective dated legacy view so historical evidence against the earlier eight standards is preserved rather than rewritten.

17

## Forms, autofill and defaults

The rule is simple and it applies to every form in every industry: if the system already knows it, the system fills it. A person should only ever be typing something SafeBase could not have worked out.

### Where a value comes from

Every field resolves through this chain, top to bottom, and stops at the first source that has an answer.

| Order | Source | Example |
| --- | --- | --- |
| 1 | The record's own parent | An incident raised from a site inherits that site, its address, its jurisdiction, its manager and its emergency contact. |
| 2 | The signed-in person | Reported by, their role, their team, their default site, the current date and time, and the correct timezone for the site rather than for their phone. |
| 3 | The subject of the record | Pick a worker and their employer, employment type, role, supervisor, site assignments and credential set all arrive with them. |
| 4 | Site or location defaults | Site manager, first aiders, assembly point, operating hours, council or regulator, site-specific hazards. |
| 5 | Business defaults | Legal entity, ABN, insurer and policy number, officers, WHS representative, logo, branding. |
| 6 | Industry defaults | Credential validity periods, required document fields, standard control measures, reporting pathways. |
| 7 | The person's last entry of this type | A supervisor completing the fourth pre-start of the morning gets the same depot and shift already set. |

### Manager and supervisor, specifically

This is the field people retype most often and get wrong most often, so it is never free text.

- **Derived, not typed.** A worker's supervisor comes from their team. A team's manager comes from its site. A site's manager is a real user on the site record. Pick the worker and the chain resolves.
- **Shown with its reasoning.** The field displays the name and, beneath it in muted text, where it came from: "from Brunswick East site record". A person can see why it says what it says, which is what makes them trust it.
- **Always overridable, and the override is recorded.** Changing it asks for nothing, but the change is written to the record's history with who changed it and when. On an incident or an approval, an override also asks for a reason, because the approver matters.
- **A gap is named, not guessed.** If a worker has no team and the site has no manager, the field says "No supervisor set for this worker" with a link to fix it. It never silently falls back to the account owner, which is how an approval ends up with someone who knows nothing about the job.
- **It follows a transfer.** Move a worker between sites and their supervisor updates from the new site, while every historical record keeps the supervisor who was actually responsible at the time.

### How autofilled fields behave

| Rule | Why |
| --- | --- |
| An autofilled value is visibly marked, with a small source note beneath the field | A filled field that looks the same as a typed one gets accepted without being read, which is how wrong data enters a compliance system. |
| Every autofilled value is editable | The system is often right and sometimes is not. A field nobody can correct is worse than a field nobody filled. |
| Editing clears the source note and records the change | The record then shows a human made this call. |
| Nothing is filled from a guess | Only a value that can be traced to a record. No inference, no "most businesses pick this", no statistical default. |
| Names come from the register, never free text | Typeahead against existing people, sites, vehicles and assets. Free text is how one worker becomes "Dale Mwangi", "D Mwangi" and "dale m" in the same register. |

Never autofill these, under any circumstance

A signature. A verification that a document matches a record. An attestation of fitness for duty. The time a person became aware of an incident. A witness account. A risk rating the regulations require a competent person to set. An approval.

Each of these is a person asserting something personally. Pre-filling it manufactures evidence, and when an investigator later asks who attested to it, the honest answer would be that the software did. Leave them empty and make the person act.

### Inheritance and override

Policies, templates, control measures, check schedules and reminder cadences are set at business level and inherited by every site. A site can override any of them, and the override records who made it and why. An auditor asking "why does this site do it differently" gets the answer from the record rather than from somebody's memory.

The site view shows inherited and overridden values differently, so a manager can see at a glance what is local to them. Changing a business-level value shows how many sites will be affected and which ones have overridden it and will not change.

### Form craft

- **Ask in the order a person thinks.** What happened, where, who, when, how bad, what was done. Not the order the database stores it.
- **One question per screen on mobile** for anything over six fields, with progress saved per step. A long scrolling form on a phone gets abandoned halfway and loses the entry.
- **Conditional fields appear, they do not grey out.** A disabled field a person cannot use is noise. If it does not apply, it is not there.
- **Validate on blur, not on submit.** Finding six errors at the end is the worst form experience there is.
- **Autosave every long form**, with "All changes saved" and a time beside the title. An incident investigation must never be lost.
- **The required set is the legal minimum, nothing more.** Every extra mandatory field is a reason somebody keeps a shadow spreadsheet instead.
- **Units and formats are shown, not assumed.** Degrees Celsius, kilometres, kilograms, DD/MM/YYYY, 24 hour time where it matters.
- **Photographs attach from the camera first** on mobile, and work offline.

#### Simplicity rules for every screen

The test for whether the backend is simple is not how it looks in a screenshot. It is whether a supervisor who uses it twice a week can finish a task without stopping to think.

- One job per screen. If a screen does two things, it is two screens.
- One primary action, top right, filled. Everything else is secondary or ghost.
- No screen opens with more than six numbers. If the data needs more, the rest are one click down.
- Nothing is more than three clicks from the overview, and the command palette makes everything one.
- A task that spans screens shows where you are and what is left.
- No modal opens another modal. Ever.
- Empty states name the next action. Nothing is a dead end.

18

## Analytics and dashboards

The ask is business intelligence inside the product rather than a reports page. That is achievable, but only if the hard part is built first. The hard part is not charts. It is a defined set of measures everyone agrees on, and the ability to get from any number back to the records underneath it.

Why a measure library comes before any chart

Ask three people in one business what the incident rate is and you get three numbers, because they used different denominators and different periods. A reporting tool that lets everyone invent their own calculation industrialises that disagreement.

So SafeBase defines each measure once, centrally, with its formula, its denominator, its grain and its time basis. Users compose dashboards from those measures rather than writing their own arithmetic. This is the thing that separates a reporting feature from a reporting product, and it is what makes a number safe to put in front of a board.

### The measure library

Every measure carries a definition a user can open: what it counts, what it divides by, which records are in and out, which date it uses, and who owns the definition. Measures are versioned, so a chart saved last quarter says which version produced it.

| Measure | Definition | Date basis |
| --- | --- | --- |
| Credential currency | Credentials current and verified, divided by credentials required, across workers in scope | As at the selected date |
| Clearance rate | Workers cleared for assignment, divided by workers assigned | As at the selected date |
| Expiry exposure | Credentials lapsing in the next 30, 60 and 90 days, by type and by site | Forward looking from today |
| Incident frequency | Incidents, divided by exposure hours or by headcount, at a stated multiplier | Date of occurrence |
| Time to close | Median and 90th percentile days from raised to approved closure | Date raised, bucketed by close |
| Overdue actions | Corrective actions past due, divided by actions open | As at the selected date |
| Check completion | Scheduled checks completed, divided by checks scheduled | Date scheduled |
| Exception rate | Readings or inspections outside tolerance, divided by total taken | Date recorded |
| Time to correction | Minutes from an out of range result to a verified correction | Date recorded |
| Notification timeliness | Regulator notifications submitted inside the statutory window, divided by notifications due | First awareness |
| Training currency | Mandatory modules current, divided by modules required by role | As at the selected date |
| Compliance score | The weighted composite, with each component and its weight shown | Computed nightly, timestamped |

Industries add their own on the same pattern: pre-start completion per scheduled vehicle shift and time from defect to verified release for transport; missed check-ins against expected and local induction completion against assigned casuals for retail; supervisor cover per shift for hospitality; time from provider awareness to assessor review for healthcare.

### Dimensions you can slice by

Every measure can be broken down by any of these, in any combination, and the available list is the same everywhere so nothing is only sliceable on one screen.

**Location:** site, venue, store, depot, facility, region, state, and any custom site group a user creates such as "northern stores" or "new builds". **People:** team, role, employment type, supervisor, employer or contracting business. **Record:** incident type, severity, status, cause category, credential type, document type, event. **Time:** day, week, month, quarter, Australian financial year, calendar year, shift, and day of week.

### Time comparison

Comparison is a first class control rather than a separate report, because the question is almost never "how many" and almost always "more or fewer than before".

| Control | Options |
| --- | --- |
| Period | This week, this month, this quarter, financial year to date (from 1 July), calendar year to date, last 30, 90 or 365 days, a custom range, and all time |
| Compare to | Previous period, same period last year, same period two years ago, a named baseline period, or a target |
| Multi year | Up to five years on one chart, overlaid by period position so financial years line up, or stacked as separate series |
| Granularity | Daily, weekly, monthly, quarterly, yearly, adjusted automatically when a range makes a grain unreadable |
| Display | Absolute values, change, percentage change, or indexed to 100 at the start of the period |

Two rules keep comparisons honest. A part period is labelled as one, so November against a full October is marked rather than quietly compared. And where a comparison period has materially less data, the chart says so rather than drawing a dramatic line from almost nothing.

### Drill down

Every number anywhere in SafeBase is a link. There is no number a user can see and not interrogate, which is the single most common complaint about reporting in this category.

1. **The number.** 23 overdue actions.
2. **The breakdown.** Click it and see those 23 split by the most useful dimension for that measure, usually site or owner.
3. **The list.** Click a bar and get the actual records, filtered, in a normal table with the usual sort, filter and export.
4. **The record.** Click a row and open it, with a visible trail back to where you came from.

The breadcrumb carries the filters, so a person can step back one level rather than starting again, and the whole path is in the URL so it can be sent to someone else and arrive showing the same thing.

### Dashboards users build themselves

| Capability | Detail |
| --- | --- |
| Canvas | A 12 column grid. Widgets are dragged in, resized by handle and snapped to the grid. Dashboards reflow to one column on mobile in the order they were placed. |
| Widget types | KPI tile with a trend and a sparkline, line and area, bar and column, stacked and grouped bar, heatmap of two dimensions, table with conditional colour, leaderboard, distribution, gauge for a score against a target, and a text panel for commentary. |
| Building a widget | Pick a measure, pick a breakdown, pick a period, pick a comparison, choose a visual. No formula writing and no query language. The preview updates as choices are made. |
| Dashboard filters | A filter bar at the top applies to every widget at once: site or site group, team, period, and any dimension on the board. A person opens one dashboard and reads it for their own patch. |
| Cross filtering | Click a segment in one widget and the rest of the dashboard filters to it, with a visible chip showing what was applied and a one click clear. |
| Templates | Every industry and every role starts from a prebuilt dashboard that can be copied and changed. Nobody faces an empty canvas, which is where self-service reporting usually dies. |
| Sharing | Share with a person, a policy group or a site. Sharing shares the definition, never the data: each viewer sees it computed within their own scope. |
| Scheduling | Any dashboard or widget goes out daily, weekly, monthly or at quarter end, as PDF or a link, to named people or a group, with the scope and period recorded on the output. |
| Export | Any widget to CSV or XLSX with its filters applied, and the whole dashboard to PDF carrying the customer logo, the period, the scope and the computation time. |

Sharing a dashboard must never widen access

A dashboard is a saved definition, not a saved result. When a site manager opens a dashboard built by the safety manager, every widget recomputes inside the site manager's own scope and they see their sites only. Totals change between viewers and that is correct behaviour.

Building this the other way, where a shared dashboard carries its creator's data, is the single most common way a reporting feature becomes a privacy breach. Enforce scope on the server at query time, never by filtering in the browser.

### Honesty rules for every number

- **Show the denominator.** "82% of checks completed" means nothing without "of 340 scheduled". Both appear.
- **Show when it was computed**, and whether the figure is live or from the nightly build.
- **Say when the sample is too small.** Below the threshold the widget says so instead of drawing a rate from four records.
- **Suppress small cohorts.** A breakdown that would identify an individual, which in practice means a group under five, is suppressed and labelled, not rounded. This matters most for anonymous reports and for anything touching a person's conduct or health.
- **Distinguish a rule from a forecast.** An expiry date is a fact. A projection is an estimate. They never share a visual treatment, and a forecast always shows its horizon and its uncertainty.
- **Missing is not zero.** A site that filed nothing is shown as no data, never as a perfect score, which is the failure mode that makes a compliance dashboard actively dangerous.

### Chart craft

Direct labels on the series rather than a colour legend wherever there is room. The six series palette in order, which varies in hue and lightness so it survives greyscale and colour blindness. A faint grid in `data-grid` that sits behind the data. Axes that start at zero for bars and may be truncated for lines only when the truncation is marked. Tabular figures everywhere. A data table alternative behind every chart for screen reader users and for anyone who wants the numbers. Series draw in once on load and never again on refresh.

### What this is not

SafeBase is not a general BI tool and should not pretend to be. There is no SQL window, no custom data model, no joining in an external dataset, and no arbitrary calculated columns. A customer who needs that gets the API and their own BI tool, which is why the API is on every plan. What SafeBase offers is every question a compliance manager actually asks, answerable without help, from measures that are defined once and the same for everyone.

19

## Events: grouping related records

One storm, one gastro outbreak, one power failure, one bad week at a single store. Each produces several incidents that are obviously connected, and counting them as unrelated is how a register misleads the person reading it.

### The event object

An event is a container with its own identity, sitting above the records it holds. It does not replace them and it never changes their individual obligations.

| Field | Detail |
| --- | --- |
| Event reference and name | Auto-generated reference, plus a name people will recognise. "Cool room failure, Kingston, 14 to 16 March". |
| Event type | Weather, equipment or plant failure, outbreak or illness, utility or service failure, security or intrusion, external or third party, process failure, or other. Industry sets add their own. |
| Period | Start, and end once closed. An event can stay open while records continue to attach. |
| Location scope | One site, several named sites, a site group such as a region, or the whole business. This is how grouping by location works. |
| Owner | A real user accountable for the event as a whole, usually above the individual record owners. |
| Narrative | One account of what happened, written once rather than copied into fourteen records. |
| Status | Open, under investigation, actions in progress, closed. |

### What can attach

Incidents, hazards and near misses, corrective actions, inspections and checks, defects, temperature or environmental exceptions, missed check-ins, documents, costs and days lost. Anything with a date and a location can be attached to an event.

A record belongs to at most one event. Allowing many would make every count ambiguous, and an ambiguous count in a compliance register is worse than no grouping at all. Where something genuinely spans two events, it attaches to the primary one and is cross referenced to the other.

### Creating and finding events

- **From a selection.** Tick several records in any register and choose "group into an event". This is the common path, used after the fact when someone notices a pattern.
- **From one record.** Open an incident and create an event from it, which becomes the first attachment.
- **Ahead of time.** Open an event when a storm is forecast or a system goes down, then attach records as they arrive over the following days.
- **Suggested groupings.** SafeBase proposes candidates where records cluster in time, location and type, and presents them as a suggestion a person accepts or dismisses. It never groups anything automatically, because a wrong grouping hides an incident inside another story.

### What an event gives you

- **One investigation instead of fourteen.** Contributing factors, root cause and corrective actions are analysed once at the event level, with findings visible on every attached record.
- **Real totals.** Days lost, cost, people affected, sites affected and time to resolution, added up across the whole event.
- **Honest reporting.** Analytics can count incidents, count events, or count both. Eleven incidents across three events tells a very different story from eleven unrelated incidents, and a board pack should be able to say which it is.
- **Pattern detection across years.** Events carry a type, so a business can see that it has had a cool room failure every February for three years, which no incident-level view would surface.

Grouping never changes an individual obligation

Each attached incident is still assessed on its own for notifiability, and each still carries its own regulator clock running from its own first awareness. Attaching an incident to an event does not pause a countdown, merge two notifications or create a single combined report, and the interface must never suggest it does.

If a regulator requires a notification for three of the fourteen incidents in an event, three notifications go. Building this the convenient way, with one event-level notification, would be a compliance failure caused by a reporting feature, which is exactly the kind of thing a product in this category must not do.

20

## Anonymous reporting

Available on every report type, not only bullying. The constraint that shapes the whole design: if SafeBase offers anonymity, it has to deliver it technically, because an identity that leaks is a legal problem for the customer and not merely an embarrassment.

The legal frame

Under the Corporations Act whistleblower provisions, a person making a qualifying disclosure does not have to give their name, their identity must be kept confidential even from other eligible recipients, and unauthorised disclosure of it is both a criminal offence and a civil penalty with compensation exposure. Identifying details may be removed and the substance used in an investigation, but only with all reasonable steps taken to reduce the risk of the person being worked out.

Public companies, large proprietary companies and corporate trustees of registrable superannuation entities must have a whistleblower policy. Separately, the psychosocial hazard obligations expect a reporting path a worker will actually use, and nobody names themselves in a bullying report to the person they are reporting.

### Three levels, chosen by the reporter

| Level | What is captured | Who can see it |
| --- | --- | --- |
| **Named** | Everything, as now. The default. | Per the normal policy groups. |
| **Confidential** | Identity captured and stored, but restricted. The reporter is contactable through the system. | A named restricted reviewer group only. Not the reporter's own manager unless that person is in the group. Never visible in any register, export, dashboard or notification. |
| **Anonymous** | No identity captured at all. | Nobody, because there is nothing to see. The record exists with no author. |

The choice is made at the start of the form, in plain language, with a one line explanation of what each actually means and, for anonymous, what SafeBase cannot do afterwards.

### What anonymous means technically

Anonymity that is only a flag on a record is not anonymity, because the account id, the device, the session and the timestamp are all still sitting there. The implementation has to be deliberate.

- **No identifiers are written.** No user id, no session token, no IP address, no device fingerprint, no push token on the report. Not stored and later hidden. Not stored at all.
- **Separate storage with no join path.** Anonymous reports live in their own collection with no foreign key to a person, so no query, export, backup or future feature can reconnect them.
- **Timestamp coarsened.** Recorded to the day and shift rather than the second, because an exact time on a small roster identifies the reporter.
- **Free text is the risk and the reporter is warned.** Before submitting, the form says plainly that details in the description may identify them, and invites them to re-read it. No automated redaction, which gives false confidence.
- **Attachments are stripped of metadata.** A photograph carries location, device and time in its EXIF data, which defeats the whole exercise.
- **No read receipts and no reporter-specific notifications**, because a notification has to be addressed to someone.

### Talking back without identifying anyone

The usual objection to anonymous reporting is that it cannot be investigated because nobody can ask a follow up question. That is solved with a claim code.

On submission the reporter is given a one time code, shown once and never emailed. Returning to a public URL and entering the code lets them read responses, answer questions and add information, as many times as they like. The code is the only link between the reporter and the report, it is held only by them, and SafeBase cannot reverse it. If they lose it, the thread is closed permanently, and the form says so before they leave the page.

### Handling, routing and analytics

- **Routed to a restricted reviewer group** defined per account, never to the general incident queue.
- **Conflict routing.** If a report names someone in the reviewer group, it routes to the alternate automatically, and the named person is never notified that a report mentioning them exists.
- **A separate audit trail.** Every open, read and export of an anonymous report is logged with who and when, and the log is visible to the officers. Access leaves a mark.
- **Suppressed in analytics.** Anonymous reports count in totals but never appear in any breakdown that could re-identify. Any cohort under five is suppressed and labelled, never rounded.
- **Excluded from manager-level views** entirely, including counts. "Your team has one anonymous report" is enough information to start a hunt.
- **Available on every type.** Incident, hazard, near miss, bullying or harassment, psychosocial, food safety, fatigue, vehicle defect, lone worker concern, quality of care, and anything else. Restricting anonymity to bullying tells a worker which box to tick to signal what it is about.

### What it cannot do, said up front

Shown on the form before submission, not discovered afterwards.

A reportable incident still has to be notified to the regulator with the detail that regulator requires, and that may include matters the reporter would rather keep in. Anonymity protects the reporter's identity inside the business, not the facts of a notifiable event from the authority entitled to them. Where a report is likely to be notifiable, the form says so before the person commits, and tells them what will and will not be passed on.

Equally, SafeBase cannot promise that a determined person could not work out who made a report from its content. It can promise that the system holds nothing that would tell them. That distinction is the honest one and it is the one to put in writing.

21

## Marketing art direction

One idea runs through every page: show the evidence. Competitors in this market sell with stock photography of people in high visibility vests and abstract shield icons. SafeBase sells by putting a real record on the page beside the claim.

### The governing idea

Every claim sits next to the artefact that proves it

A buyer in this category has been sold compliance software before and has learned to discount the adjectives. What they have not seen is the actual output: a signed SWMS with its revision history, a cold room reading with the correction underneath it, a defect traced from pre start to release, a case timeline showing when awareness began.

So no section of the marketing site makes a claim on its own. Each one pairs a short line of copy with a real screen or a real document. The screens are the design. This is both more persuasive and considerably harder to fake, which is the point.

### Layout system

| Element | Treatment |
| --- | --- |
| Grid | 12 columns, 1200px maximum, 24px gutter. The content column for running text never exceeds 68 characters. |
| Hero | Asymmetric 7 and 5 split: copy left, one real record right. Never a centred headline over a gradient, and never a full viewport height hero, which pushes everything else out of the first screen. |
| Section rhythm | Alternating. A full width band in `gradient-wash`, then a plain canvas section, then a band. Vertical padding 96px desktop, 56px mobile. The rhythm is what stops a long page feeling like a scroll. |
| Record cards | The recurring unit. A white card, 14px radius, one pixel border, a soft shadow, holding a cropped real screen with a one line caption beneath in muted text. Captions are factual, never salesy. |
| Industry accent | Each industry page takes its accent from the token set on a three pixel top rail and the badge only. The rest of the page stays in the house palette, so five pages look like one site. |
| Type | Bricolage Grotesque for headlines at a tight negative tracking. Atkinson Hyperlegible Next for all body. IBM Plex Mono for figures, prices and reference numbers. Headlines take `text-wrap: balance`. |
| Motion | One orchestrated moment on load: the hero copy and the record card arrive in a short stagger. After that, hover states only. No scroll triggered reveals, no parallax, no counters that animate on the way past. |
| Buttons | One primary per screenful. Filled brand teal, white label. Secondary is a bordered ghost. Both 44px tall on touch. |

### Writing rules

These apply to every word on the site and are the difference between copy that reads as written by a person who knows this industry and copy that reads as generated.

- **Lead with the moment, not the category.** "An inspector is standing in your kitchen" beats "comprehensive food safety management".
- **Use their nouns.** White card, ticket, pre start, cool room, SWMS, fit for duty, closing shift, reportable. Not "compliance artefacts" or "safety assets".
- **Numbers over adjectives.** "90, 30 and 7 days before it lapses" rather than "timely reminders".
- **Short declaratives.** Most sentences under 18 words. Vary length deliberately rather than uniformly.
- **No em dashes anywhere**, in any copy, including captions and alt text.
- **Name the limit.** Every page says one honest thing about what SafeBase does not do. It is the single cheapest trust signal available and almost nobody in this market uses it.

#### Banned constructions

None of these appear anywhere on the site: "not just X, but Y"; "in today's fast paced"; "say goodbye to"; "unlock", "empower", "seamless", "robust", "leverage", "elevate", "streamline", "revolutionise", "game changing", "effortlessly", "peace of mind" as a headline; a colon reveal headline such as "Compliance, reimagined"; three item lists used as a rhythm device in every paragraph; a question as a headline where a statement would do; exclamation marks; and any sentence that could appear on any other software company's site unchanged.

### Photography and screens

| Asset type | Rule |
| --- | --- |
| Product screens | Real captures from the running product, with realistic Australian data: real suburb names, real licence number formats, plausible business names that are clearly fictional. Cropped tight to the part that matters. Never a full browser chrome screenshot, which wastes two thirds of the space. |
| Photography | Commissioned documentary, or licensed with documented rights. Real Australian workplaces: a site shed, a commercial kitchen at service, a depot yard at dawn, an aged care corridor, a store at closing. People at work, not posed, not smiling at camera, not holding a tablet and pointing at it. |
| Banned imagery | Stock photos of models in clean high visibility vests. Handshakes. Abstract shields, locks and ticks. Isometric illustrations of tiny people climbing charts. Anything with a magnifying glass over a document. Purple to blue gradients. |
| Treatment | Photography runs at a slight cool grade to sit with the palette, never heavily filtered. Product screens sit on the gradient wash with a soft shadow, cropped on a consistent radius. |
| Labelling | Every illustrative record carries a small "example record" label. This is both honest and, in a compliance product, reassuring. |

Accessibility applies to the marketing site too

Every image carries real alt text, written in section 23 rather than left to whoever builds the page. Any chart has a data table alternative. Menus open on click, tap, Enter and Space, close on Escape and outside click, and return focus to the trigger. One H1 per page, descriptive headings, landmarks and a skip link. The accessibility statement is a real page with known limitations and a contact path, not a badge.

22

## Marketing page copy

The exact words. Everything below ships as written. Where a figure appears it must be verified before the page goes live, and where a customer is quoted the quote must be real and approved in writing.

### Navigation and global

Header, left to right

SafeBase · Industries · Platform · Pricing · Resources · then right aligned: Log in · Start free trial

Industries and Platform are disclosure menus grouped under subheadings. Industries lists the five by name. Platform groups under "Daily work" (documents and SWMS, credentials and expiry, incidents, risk register, inspections) and "Governance" (analytics, regulator pipelines, Academy, API and webhooks).

Footer columns

**Industries:** Trades and construction · Hospitality · Transport and logistics · Healthcare and aged care · Retail

**Platform:** Documents and SWMS · Credentials and expiry · Incidents and regulators · Risk register · Analytics · Academy · API and webhooks

**Resources:** Pricing · Build a quote · WHS guides by state · What changed in the law · Help centre · System status

**Company:** About · Partners and consultants · Security and data · Accessibility · Privacy · Terms · Contact

Legal row: SafeBase is operated by \[entity name\], ABN \[number\]. SafeBase is a compliance management system. It is not legal advice, and it does not replace advice from your regulator or your own adviser.

### Home

Hero

Eyebrow

###### WHS and compliance software, built in Australia

H1

##### Be ready before they ask.

Someone will ask you to produce evidence. A builder before the next job. A council officer at the back door. An assessor, an insurer, a head contractor. SafeBase keeps that evidence current and finds the gaps while you still have time to close them.

Start 14 day trialBuild a quote in 2 minutes

No credit card. Set up in under two minutes. Your data stays in Australia.

Industry chooser, immediately under the hero. The primary interaction on the page.

###### Start with your industry

What you have to prove is different in each one, so SafeBase is different in each one.

- **Trades and construction.** Tickets, SWMS and site inductions. Know who can start tomorrow.
- **Hospitality.** Temperatures, allergens and supervisor cover. Be ready for the council.
- **Transport and logistics.** Fatigue, defects and chain of responsibility. Accredit under HVA.
- **Healthcare and aged care.** Registrations, screening and reportable incidents. Never miss a clock.
- **Retail.** Casual inductions, lone workers and customer incidents. Cover every closing shift.

Section 2, three real moments. Each one pairs a line of copy with a real screen.

###### The moment it matters is never convenient

**6:40pm, Thursday.** The builder wants proof your crew is cleared for tomorrow. Two of them are not, and you find out now rather than at the gate.

**Monday, mid service.** The cool room ran at 8 degrees overnight. The reading, the discard, the corrective action and who signed it are one record, not four conversations.

**11pm, night shift.** A carer reports an incident. The clock started when she became aware of it, not when you read the email in the morning. SafeBase knows the difference.

Section 3, what it does. Four blocks, each beside a real screen.

###### Four things, done properly

**It writes the documents.** SWMS, food safety programs, chain of responsibility plans, quality self assessments, lone worker procedures. Generated for your business, your state and your site, then yours to edit and sign. Not a template pack you fill in yourself.

**It watches every expiry.** Every licence, ticket, registration, certificate and insurance your people and your business hold. Alerts at 90, 30 and 7 days, to the person who can actually renew it.

**It stops the job before it starts.** Roster someone whose ticket lapsed and SafeBase stops the assignment when you make it. Most systems tell you afterwards, in a report nobody opens.

**It runs the regulator clocks.** A reportable incident starts a countdown against the real statutory deadline, with the draft started and the right person assigned. The clock runs from first awareness, which is the legal test and the part providers get wrong.

Section 4, differentiation. Honest and specific.

###### What you are actually paying for

There is cheaper software in this market. Here is what it does not do.

- **It arrives configured.** Your risk register, credential types, document templates and regulator pipelines are loaded for your industry on day one. A form builder makes you construct all of that yourself, which is the work you were trying to avoid.
- **Your subcontractors maintain themselves.** Invite the business, not the person. They add their own people, upload their own insurances and keep them current. Their expiries appear on your dashboard without you sending a single chasing email.
- **Nobody approves their own work.** The person who closes a corrective action cannot sign it off. The scheduler who allocates a run cannot clear a fatigue breach. Separation is on by default, because that is the first thing an auditor tests.
- **The API is on every plan.** Including the cheapest one. Growing should not cost you your integrations.

Section 5, the honest limit. Sits on the home page, deliberately.

###### What SafeBase does not do

It does not give you legal advice, and it does not replace your regulator or your own adviser. Our Academy modules build awareness and are not nationally recognised training. We do not hold an approved electronic work diary, so in transport we work alongside the diary you already run rather than replacing it. If any of that is a problem for you, better to know now than in month three.

Section 6, pricing preview

###### Priced the way your industry already budgets

Per site, per venue, per store, per driver, per bed, per participant. A base that includes a quantity, then a published rate above it, so you can work out your own bill before you talk to anyone.

See pricingBuild a quote

Section 7, closing. No testimonial block until real approved quotes exist.

###### Try it on a real job

Fourteen days, every feature, no credit card. Bring one real thing: your next subcontractor, one shift of fridge readings, one vehicle defect, one de-identified case. If it does not hold up against the real thing, it will not hold up in an audit.

Start 14 day trial

When the trial ends your account stays open and readable. Nothing is deleted and you can export everything at any time.

Until there are customers, the proof section stays empty

No logos, no testimonials, no "trusted by" counts, no invented case studies. In their place, run the founding customer offer: twenty five Australian businesses, five per industry, at half price for twenty four months in exchange for a written case study. The honest version of an empty proof section is an invitation, and it converts better than a fabricated one survives.

### Industry page: trades and construction

Hero

Eyebrow: For builders, electricians, plumbers and fit out crews

##### Know who can start tomorrow.

SafeBase holds every ticket, licence and induction your crew and your subbies hold, writes the SWMS for the work you are actually doing, and tells you who is not cleared while there is still time to sort it out.

Start 14 day trialSee a job start check

No credit card. From A$199 a month including 10 workers and one site.

The moment

###### Thursday evening, and the builder wants a pack

You have four jobs running. The apprentice's white card expired on Friday and nobody noticed. One subbie has not sent through his insurance since the renewal, and the SWMS in the ute is the one you copied off a mate in 2022.

Open SafeBase and tomorrow is on one screen: who is on each site, a green or a red against every name, and the reason beside each red. Fix the two that matter, send the builder the pack, go home.

The screen

###### Tomorrow on site

Every person due on a site tomorrow, what they are cleared for, and what is stopping the rest. A supervisor checks this at 6pm and either sleeps or makes two phone calls.

What it covers

- **SWMS that are actually site specific.** Pick the high risk construction work from the eighteen categories, nineteen in Victoria, and SafeBase writes it for that site, that state and that crew. Workers sign on their phones and every revision is kept.
- **Tickets and licences.** White cards, high risk work licences by class, trade licences, first aid, asbestos awareness, working at heights. A white card holder who has been out of the industry more than two years gets flagged, because that card is no longer valid.
- **Subcontractors who maintain themselves.** Invite the business. They add their own people and upload their own insurances and licences. You stop chasing.
- **Site inductions by QR.** One scan signs a worker onto the site, checks their clearance and puts the day's SWMS in front of them to sign.
- **Plant, toolbox talks and incidents.** Pre starts, service dates, test and tag, weekly talks with attendance, and an incident register that knows what is notifiable in your state.
- **Evidence packs.** One click, the builder gets a dated pack. You keep a record of what you sent and when.

Obligations named

SafeBase is built against the model WHS Regulations, and Victoria's OHS Regulations where they differ. It knows the construction project threshold is A$250,000 in most states and A$350,000 in Victoria, and applies the one for the site rather than your head office. It follows WorkSafe Victoria's guidance that a SWMS is for the high risk work only, with no risk matrix and no references workers cannot reach.

Pricing and limit

**From A$199 a month** including 10 workers and one site, then A$12 a worker. Professional at A$549 adds the subcontractor portal, QR sign on, five sites and job start blocking.

Honest limit: on the Essential plan SafeBase warns you about an uncleared worker. Blocking the assignment outright starts at Professional.

### Industry page: hospitality

Hero

Eyebrow: For cafés, restaurants, pubs, clubs and venue groups

##### Be ready for the council, on any day they walk in.

SafeBase runs your open and close checks, keeps ninety days of temperature records with every correction attached, and tracks which supervisor and which certificates are on each shift.

Start 14 day trialSee a kitchen check

No credit card. From A$229 a month for one venue.

The moment

###### An environmental health officer is standing in your kitchen

She wants ninety days of temperature logs, your food safety supervisor's certificate, the cleaning schedule and the pest reports. You have two minutes and a chef who is mid prep.

One tap produces the council pack, dated and complete. The cool room that drifted to 8 degrees three weeks ago is in there, and so is the discard record and the manager who signed it off, which is the answer she is actually looking for.

The screen

###### Open and close

Today's checks in service order. Fridges at open, holding temperatures through service, cleaning at close, with the food safety supervisor on shift named at the top. Complete this daily and everything else follows.

What it covers

- **Temperature records that produce an action.** A reading outside range creates a corrective action, a discard record and an alert, rather than a red number nobody follows up. Enter by hand or feed it from a sensor.
- **Food safety supervisor cover.** Who is nominated, when their certificate expires, and whether one is actually rostered on each shift. Certificates run five years and lapse quietly.
- **Allergens.** The eleven declared allergens mapped against every menu item using the prescribed names, kept current as recipes change. Plain English allergen labelling has been fully enforceable since 25 February 2026.
- **RSA and the incident register** where you are licensed, including refusals and ID checks.
- **Cleaning, pest and supplier records,** each with its own schedule and sign off.
- **The council pack.** One click, dated, with everything an officer asks for in the order they ask for it.

Obligations named

Built against Standard 3.2.2A of the Food Standards Code, including the three management tools: a certified food safety supervisor, food handler training, and prescribed records for category one businesses handling unpackaged ready to eat food. Your local council is the inspecting authority, so SafeBase records which one and builds the pack for them.

Pricing and limit

**From A$229 a month** for one venue, then A$199 a venue. Professional at A$479 adds allergen versioning, shift level supervisor cover against the roster, and the inspection pack.

Honest limit: sensor integration is available on Professional and above, and the hardware is bought and installed separately. We do not sell or fit probes.

### Industry page: transport and logistics

Hero

Eyebrow: For contract fleets, depots and distribution operators

##### Accreditation moved on 1 August 2026. Your system probably did not.

The new Heavy Vehicle Accreditation scheme grants entry on an audit of your safety management system against the Safety Management System Standard 2026. SafeBase builds that system, maps your evidence to it, and shows you the gaps before the auditor does.

Start 14 day trialFollow a vehicle defect

No credit card. From A$279 a month including five drivers.

The moment

###### Your accreditation is up and the rules changed underneath you

No new accreditation is being granted under the old scheme. Entry to HVA now turns on a safety management system audited against a standard published this year, and what you have is a folder of module paperwork that satisfied a different test.

SafeBase maps what you already hold against the new standard, names what is missing, and assembles the pack your auditor will work from. Meanwhile it keeps the daily job running: pre starts, defects, licences, medicals and the fatigue picture.

The screen

###### Dispatch board

Every driver rostered today with hours worked, hours left under their fatigue scheme, fit for duty signed or not, licence and medical currency, and the vehicle's pre start status. Green means dispatch. Red means do not, and says why.

What it covers

- **HVA readiness.** Your safety management system mapped element by element to the Safety Management System Standard 2026, with your evidence attached and a gap view before audit.
- **Chain of responsibility.** Where your business sits in the chain, the duties that attach, and the evidence that you took reasonable steps. Directors carry personal liability here, which is usually why the buyer is reading this page.
- **Pre starts and defects.** A failed brake check puts the vehicle out of service automatically, records the defect, notifies maintenance and tells the scheduler the run needs reallocating.
- **Fatigue that blocks before the load is confirmed.** Allocate a fourteen hour run to a driver with four hours left and SafeBase stops it at the point of allocation.
- **Driver records.** Licence class, medical, dangerous goods, accreditation induction signed, and a fit for duty declaration each shift.
- **Work diary records** pulled in from the approved diary you already run.

Obligations named

Built against the amended Heavy Vehicle National Law and the HVA scheme that took effect 1 August 2026, including General Safety Accreditation and the alternative compliance tiers for fatigue and mass. Also covers notifiable occurrence reporting and the chain of responsibility primary duty.

Pricing and limit

**From A$279 a month** including five drivers, then A$39 a driver. Professional at A$549 adds the dispatch board with fatigue blocking, the chain of responsibility plan and the HVA mapping.

Honest limit, and it matters: SafeBase does not hold an approved electronic work diary. Keep the diary you have and we will read from it. Anyone telling you their software replaces your diary without naming its NHVR approval is worth a second question.

### Industry page: healthcare and aged care

Hero

Eyebrow: For residential aged care, home care, NDIS providers and clinics

##### The clock starts when your staff member knew, not when you did.

SafeBase captures the moment awareness began, starts the right countdown, assigns the investigator and keeps the draft moving. It also watches every registration and screening clearance your workforce holds.

Start 14 day trialReview a sample case

No credit card. From A$549 a month including 40 beds, or A$329 for up to 15 participants.

The moment

###### 11pm, and a carer reports something

She tells the team leader. The team leader finishes the shift. The quality manager reads it at 8am. By then nine hours of a twenty four hour window are gone and nobody has written down when the service first became aware, which is the test that will be applied.

SafeBase records the awareness time separately from the occurrence time, starts the countdown from the right one, and tells the people who need to know in minutes rather than in the morning.

The screen

###### The clock board

Open reportable incidents in lanes by deadline, each with a live countdown, the assigned investigator and the draft status. Nothing else in the product carries this much consequence.

What it covers

- **Reportable incidents, done properly.** Awareness time captured separately, the right pathway selected at intake, a live countdown, and a draft started. One person drafts and a different person submits, which mirrors how the regulator portals work.
- **Registrations and screening.** Practitioner registration across the registered professions, worker screening clearances with their five year expiry, working with children checks, and any conditions or undertakings flagged.
- **Standards evidence, mapped to your category.** Which standards apply depends on your registration category, so SafeBase applies the set your category actually attracts rather than all of them.
- **Restrictive practices** with authorisation status, behaviour support plan linkage and expiry tracking.
- **Complaints, training and quality indicators,** each with the clocks and cycles that attach.
- **Worker safety too.** Lone worker check ins for staff in homes and the community, which is a real hazard and often the gap in a clinical system.

Obligations named

Built against the Aged Care Act 2024 and the strengthened Quality Standards that commenced 1 November 2025, the Serious Incident Response Scheme, and the NDIS reportable incident rules including the immediate notification and the detailed follow up. Registration verification runs on a scheduled check against the public register with a 24 hour service level. Anyone promising live verification is promising something the data source does not support.

Pricing and limit

**Residential from A$549 a month** including 40 beds, then A$12 a bed. **NDIS and home care from A$329** for 15 active participants. Professional adds the reportable incident pipelines, standards evidence mapping and the complaints register.

Honest limit: SafeBase is a compliance and quality system. It is not a clinical care system and does not hold care plans or clinical notes. It sits alongside the one you use.

### Industry page: retail

Hero

Eyebrow: For store groups, franchise networks and single site operators

##### Nobody closes alone without someone knowing.

SafeBase inducts a casual in under thirty minutes before their first shift, runs check ins for anyone working alone, and escalates a missed one to a real person in minutes.

Start 14 day trialPreview a store induction

No credit card. From A$169 a month for one store.

The moment

###### 9:15pm and the check in did not come

One person closing. The welfare check was due fifteen minutes ago. In most businesses this is noticed the next morning, or not at all.

SafeBase escalates: a push, then a call to the duty manager, then the backup contact, with the whole chain timestamped. If a shift is rostered to someone who has not completed their induction, the roster shows as non compliant before the shift starts rather than after an injury.

The screen

###### Who is on, and are they safe

Live check in status with overdue and missed states, next check in due, and the escalation path, beside whether every rostered person is inducted and credentialed for the shift they are on.

What it covers

- **Induction that travels with the worker.** A casual moving to a second store completes the local part only, not the whole thing again. Under thirty minutes on their own phone, before the first shift.
- **Lone worker check ins** with timed escalation, a named responder and a manual fallback when delivery fails.
- **Customer incidents** with photographs, witnesses and a CCTV reference, exported in a form an insurer will accept.
- **Age restricted sales.** Refusal logs and staff training currency for alcohol, tobacco and vaping products.
- **Store checks, chemicals and plant,** including opening and closing runs with sign off.
- **Network view for head office.** Every store with its score, outstanding actions and policy acknowledgements, and a directive you can push to all of them.

Obligations named

Built against the model WHS Regulations including the remote and isolated work duty, the psychosocial hazard requirements, and state guidance on work related violence in retail. Where you handle food, the food safety supervisor and handler training obligations apply and SafeBase turns them on.

Pricing and limit

**From A$169 a month** for one store, then A$149 a store. Professional at A$389 adds lone worker escalation, roster compliance and the shared induction. Enterprise adds the head office console at A$199 a store.

Honest limit: our lone worker escalation reaches people you nominate. It is not a monitored security service. If your risk assessment calls for a graded monitoring centre, we integrate with one rather than pretending to be one.

### Pricing

Hero

##### Work out your own price before you talk to us.

Every plan is a base that includes a quantity, then a published rate above it. Pick your industry and the numbers change to the unit you already budget in. All prices in Australian dollars and exclude GST.

Industry selector sits immediately below, and the whole page re-renders to that industry's unit.

Card copy pattern, shown for retail Professional

###### Operations

For area managers running several stores

**A$389** a month, includes 2 stores, then A$259 a store

**For your 4 stores: A$907 a month.** A$389 base plus 2 extra stores at A$259.

Covers every closing shift, moves an induction with the worker, and shows you which store has not acknowledged the latest procedure.

Includes everything in Essentials, plus: lone worker check ins with timed escalation · roster compliance before the shift starts · shared inductions across stores · customer incident exports for your insurer · saved reports as dashboard widgets · the contractor portal for cleaners and trades

**Not included:** head office console and network directives, which start at Enterprise.

Start 14 day trial

No credit card

Quote panel, beside the cards

###### Not sure which one

Answer ten questions about your business and we will show you the plan, the price and exactly what is included before you give us an email address.

Build a quote, about two minutes

Below the cards

###### Questions people actually ask

**What happens when the trial ends?** Your account stays open and everything stays readable. You can search, filter, open and export every record. You cannot create or change anything until you pick a plan. Nothing is deleted and we hold your records for twelve months.

**Do I need a credit card to trial?** No, and we do not ask for one at any point during the fourteen days.

**What counts as a store, a bed or a driver?** A store is one trading location. A bed is a serviceable bed in your contracted scope, so occupancy changes do not change your bill. A driver counts once, even across depots. The full definitions are published before you sign anything.

**What if I import a spreadsheet with everyone on it?** Importing is not purchasing. We never change your plan or bill you because a file briefly created more records.

**Can I get out?** Monthly plans cancel at renewal. You can export everything you have put in, at any time, on any plan, including while read only.

**Is my data in Australia?** Yes. Details are on the security and data page.

### Build a quote

Intro and close

##### Ten questions. No email until the end.

We ask what you run, what you are accountable for and what you use now. At the end you get a plan, a monthly and annual price, and a list of exactly which modules, documents, credentials and regulator pipelines you would have. Then you decide whether to tell us who you are.

Progress indicator shows question number and a time remaining estimate. Every answer is saved so a reload does not lose it.

Result screen heading: **Here is what SafeBase would cost you, and what you would get.** Secondary line: these numbers come from what you told us, so change an answer and the quote changes with it.

### Platform overview

Hero

##### One record, from the moment it happens to the day an auditor asks.

SafeBase is built around evidence that holds up later. Everything is versioned, everything is attributed, and nothing important can be quietly deleted.

Section copy, one block per capability

**Documents.** Written for your business, your state and your site, then yours to amend and sign. A template, a draft, an issued record and an evidence pack are four different things here, and the issued record cannot be edited after the fact. A correction creates an amendment with a reason and a reviewer.

**Credentials.** Every licence, ticket, registration and certificate, with the validity period that type actually carries. Verified by a named person, with the verification recorded. Alerts widen as the date approaches, from the worker to the supervisor to the manager.

**Incidents.** Reported by anyone, including anonymously, which matters for bullying and psychosocial reports. Classified at intake, routed to the right regulator pathway, investigated by one person and closed by another.

**Risk register.** Arrives populated for your industry with real processes, activities and controls, then you adjust it. You are not handed an empty grid.

**Analytics.** Build a view by role, metric, site group and period, save it and it becomes a dashboard widget. Every number shows its denominator and the date it was computed.

**API and webhooks.** On every plan, including the cheapest. Events for credential expiry, incident creation, regulator deadlines and score changes.

### Resources

Hero and structure

##### What the law actually says, by state and by industry.

Plain English guides to the obligations in trades, hospitality, transport, aged care and retail, written against the regulator's own material and dated so you can see how current they are.

Three content types, filterable by industry, jurisdiction and topic: **Guides** (what you have to do), **What changed** (a dated feed of amendments with their commencement dates), and **Templates** (named downloads where the file format is stated). Every item shows its source, who reviewed it and when it was last checked. Items that are not ready are not listed, rather than listed as coming soon.

### Security and data

Full page copy

##### Where your records live and who can reach them.

Procurement will ask these questions, so they are answered here rather than in a sales call.

**Residency.** Your data is stored in Australia. Backups stay in Australia.

**Access.** Role based with a location overlay, so a manager sees their own sites and nothing else. Personal information such as dates of birth, licence numbers, medical certificates and screening results is restricted by field, not just by page.

**Our access.** Support staff can open your account only with a logged reason and a time limit, and the session is visibly labelled while it runs.

**AI.** Documents are generated using a third party model. We name the provider, we do not use your data to train models, and generated content is yours. Every generated document is a draft until a person in your business approves it.

**Retention and export.** You can export everything you have entered, at any time, on any plan, including while your account is read only. Records inside a statutory retention period cannot be deleted by anyone, including us, until that period ends.

**What we have not got.** We are not yet certified to ISO 27001 and we do not claim to be. Here is what we do instead, and here is when we expect to start the process.

### Accessibility

Full page copy

##### Built to be used by people who do not see well.

SafeBase targets WCAG 2.2 level AA across the website, the application and the documents it produces. We test with keyboard only, with screen readers on desktop and mobile, at 200 per cent zoom, and with reduced motion turned on.

The interface typeface is Atkinson Hyperlegible Next, drawn by the Braille Institute so that a capital I, a lowercase l and a numeral 1 cannot be confused. In a product where people read licence and reference numbers all day, that is worth more than a fashionable font.

Status is never shown by colour alone. Every state carries a word. A printed register in black and white is still readable, which matters because registers get printed for auditors.

There is a low vision setting in your profile that raises text size, strengthens borders, forces high contrast status colours and turns off non essential motion. It follows the person, not the account.

**Known limitations.** We publish them here and keep the list current. If something blocks you, tell us at \[address\] and we will give you a workaround and a date.

Reviewed \[date\]. Next review \[date\].

### Partners

For WHS consultants, associations and franchisors

##### Run SafeBase as your own.

If you advise businesses on safety, you already know what they need. SafeBase gives you a portfolio console across your clients, your branding throughout, and your own billing relationship. You keep advising and billing for your time. We handle the software.

Twenty per cent recurring revenue share for twelve months on referred customers. White label from A$2,999 a month. Tell us about your practice and we will work out which one fits.

### About and contact

About

##### Built in Canberra, for Australian rules.

SafeBase exists because compliance software in this country is either a generic forms builder that makes you do the work, or an enterprise platform priced for a company with a safety department. Neither helps a six person electrical contractor or a three venue group.

We build for five industries specifically rather than one product for everyone, because what you have to prove in a commercial kitchen has almost nothing in common with what you prove at a weighbridge.

Operated by \[entity\], ABN \[number\]. Verified business identity and registered address shown.

Contact and demo

##### Talk to someone who knows your industry.

Book thirty minutes and bring something real: your next subcontractor, one shift of readings, one vehicle defect, one de-identified case. We will run it through the product rather than show you slides.

Form shows duration, who you will be speaking to, and an accessible confirmation with a calendar file. If nobody is available in your timezone that week, the form says so rather than taking a booking it cannot honour.

23

## Image inventory

Every image on the marketing site, with what it shows, how it is made and its alt text. Alt text is written here rather than left to whoever builds the page, because that is how it ends up saying "image" or being left empty.

Two sources, no third

**Product captures** come from the running build with realistic Australian data and are cropped tight to the part that matters. They carry a small "example record" label. **Commissioned photography** is shot in real Australian workplaces, or licensed with documented rights, and never shows a posed model in a clean vest. There is no third category: no stock illustration, no icon sets standing in for a screenshot, no AI generated imagery of people or workplaces.

### Home

**HOME-01 · Hero, product capture**\
Tomorrow on site at a trades account. Six KPI tiles reading 14 cleared, 2 blocked, 3 expiring, 4 sites, with the crew list beneath showing two red rows and the reason beside each. Cropped to the card, no browser chrome, sitting on the gradient wash with a soft shadow.\
**Alt:** "SafeBase showing tomorrow's crew across four sites. Fourteen workers cleared, two blocked, with the reason listed beside each blocked name."

**HOME-02 to 06 · Industry chooser, photography**\
Five tight crops, one per industry, each 4:3. A site shed noticeboard with signed paperwork. A commercial kitchen pass mid service. A depot yard at first light with a prime mover being walked around. An aged care corridor, staff only, no residents identifiable. A store counter at closing with the lights half down.\
**Alt:** each names the setting plainly, for example "A commercial kitchen during service, with the pass and holding units in view."

**HOME-07 · The builder moment, product capture**\
An evidence pack preview: cover page with the customer logo, the site name, the date range and the contents list.\
**Alt:** "An evidence pack cover page carrying the customer's own logo, the site name and a list of what the pack contains."

**HOME-08 · The kitchen moment, product capture**\
A temperature exception expanded: the out of range reading at 8 degrees, the discard record, the corrective action and the manager who verified it, with times.\
**Alt:** "A cool room reading of 8 degrees with the discard record, corrective action and the manager's verification shown underneath, each with a time."

**HOME-09 · The night shift moment, product capture**\
The clock board with one case open, showing awareness time and occurrence time as separate fields and a countdown running from the awareness time.\
**Alt:** "A reportable incident with the time staff became aware recorded separately from the time it occurred, and a countdown running from the awareness time."

**HOME-10 to 13 · Four capability blocks, product captures**\
A generated SWMS with its revision history panel. A credential register sorted by expiry with 90, 30 and 7 day chips. A roster save blocked, showing the block reason inline. A regulator pipeline with lanes and live countdowns.\
**Alt:** written per image, each describing what is on screen rather than what it proves.

### Industry pages, one set each

| Page | Hero capture | Supporting photograph | Secondary capture |
| --- | --- | --- | --- |
| Trades | Tomorrow on site, crew cleared and blocked | A site induction happening at a gate, phone in hand, in real light | A SWMS open on a phone with the sign on sheet and three signatures |
| Hospitality | Open and close run, today's checks in service order | A chef checking a probe thermometer in a cool room | The council pack contents list, dated |
| Transport | Dispatch board, drivers green and red with hours remaining | A driver walking around a prime mover at a depot before dawn | HVA readiness view: elements of the safety management system with evidence attached and gaps marked |
| Healthcare | The clock board, lanes with live countdowns | A care worker at a nurses station, no resident identifiable, no screens legible | A de-identified case timeline from awareness to submission |
| Retail | Who is on and are they safe, with one missed check in | A single staff member closing a store, shot from outside through glass | The escalation trail for a missed check in, with times and who was reached |

### Other pages

**PRICE-01 · Pricing, product capture**\
The live computed line in a pricing card, showing base plus overage arithmetic for an entered quantity.\
**Alt:** "A pricing card showing the base price, the included quantity and the extra units added together for the size entered."

**QUOTE-01 · Build a quote, product capture**\
The result screen: recommended plan, monthly and annual price, and the scope list of modules, document types, credentials and pipelines.\
**Alt:** "A quote result showing the recommended plan, its monthly and annual price, and a list of the modules and regulator pipelines included."

**PLAT-01 to 06 · Platform overview, product captures**\
One per capability block: document versions, credential register, anonymous incident intake, the pre-populated risk register, a saved analytics view, and a webhook configuration screen.\
**Alt:** written per image.

**ABOUT-01 · About, photography**\
Canberra, shot plainly. Not a stock skyline and not an office with people laughing at a laptop.\
**Alt:** "Canberra, where SafeBase is built."

### Production rules

- **Serve modern formats** with a fallback, at the right density for the slot, lazy loaded below the fold. Reserve the space so the page does not shift as images arrive.
- **Every product capture is reshot when the interface changes.** A screenshot showing the old palette or an old label is worse than no screenshot, because it tells a careful buyer the site is not maintained.
- **No identifiable person in a healthcare or aged care image**, and no legible screen behind anyone in any photograph. Check the background of every shot for whiteboards, rosters and name tags before it is approved.
- **Data in captures must be plausible and clearly fictional.** Real suburb names and correct licence number formats, invented business and people names. Never a real customer's records, even with permission, until there is a signed release.
- **Decorative images get an empty alt attribute**, not a description. Only images carrying information get alt text, and the text describes what is shown rather than restating the marketing claim beside it.

24

## Build order

What to do, in sequence, and why that sequence. Everything in this document is deliverable, but not simultaneously, and the order matters more than the scope.

#### First, and alone: fix document generation

It times out after 35 to 60 seconds, returns a 503, and saves a document whose body is an error message. It is the first thing every trial account does. No pricing change, design change or new module should ship ahead of it, because all of them depend on the product working in the first ninety seconds.

#### Then the things that are cheap and change the first impression

The bright palette and tokens, sentence case everywhere, the lighter table treatment, the seven group navigation rendered from the capability response, deleting the six step wizard in favour of three fields, and the empty state fix so no account ever shows a fabricated score. This is a week or two of work and it is the difference between software that looks built and software that looks generated.

#### Then the things the price depends on

Plan selection at signup, the view only lock enforced server side, the confirmation and undo model, the pricing cards and the quote engine. These are what let you charge the numbers in section 08 and collect money without a human in the loop.

#### Then the per industry depth

The field dictionary in section 05, the import routes in section 06, and policy groups with notification routing in section 07. Do one industry end to end before starting the next. Trades first, because it has the largest market, the simplest regulator surface and the clearest trigger moment.

Transport is the exception to "largest market first". Put HVA readiness ahead of everything else in that industry, including any work diary: accreditation moved to the new scheme on 1 August 2026, entry now turns on an audit of a safety management system against a standard published this year, and no new accreditation is being granted under the old scheme. That is a deadline the whole segment shares and it needs no regulator approval to sell. The diary is a partner integration, not a build.

#### Then the differentiators that justify the premium

Contractor self registration, regulator pipelines with live clocks, credential gated assignment enforced at the data layer, separation of duties, and the Inbox. These are the list in section 08 that carries the price, and until they exist the price is a promise rather than a description.

#### Last

AI predictions, custom analytics, board packs, white label and the integrations. All valuable, none of them a reason anyone buys on day one.

### The honest gaps

Three things in this document are not fully solvable with software alone, and the go to market should say so rather than discover it in a sales call.

- **Human help above about A$400 a month.** A competitor includes phone access to safety advisers at A$119. Above a few hundred dollars, software alone stops being credible. Deliver it through a WHS consultant partner network on revenue share rather than from the founder, at 20% recurring for twelve months, with the consultant still billing their own advisory time.
- **Electronic work diary approval in transport.** Without an approved device, SafeBase complements an operator's existing diary rather than replacing it. The pitch has to be honest about that, and the honest version still sells, because the diary is not the hard part of chain of responsibility.
- **Accredited training.** Awareness modules are not nationally recognised units. Label the Academy accurately and partner with a registered training organisation for the units that have to be accredited. Overclaiming here to a compliance buyer is the one marketing mistake that could end the business.

**SafeBase launch specification, edition 2.3.** Prepared November 2026. Pricing in Australian dollars excluding GST. Regulatory references reflect requirements current at the date of writing and should be confirmed against the relevant regulator before publication, because obligations in these five industries change several times a year.

Design tokens, components and\
guidelines live in the SafeBase\
design system.