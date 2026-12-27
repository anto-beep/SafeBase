Implementation pack · November 2026

# SafeBase Emergent Prompts

Seventeen prompts in the order they should be run. Each one is bounded, carries its own acceptance check, and uses concrete values rather than pointing at a document. Do not paste the specification into Emergent: it is the reference you check against, not the instruction.

1

**One prompt per message**

Emergent degrades badly on multi-part instructions. Run one, verify it, then move on.

2

**Checkpoint between every prompt**

Save or commit before the next one, so a bad generation costs one step instead of a day.

3

**Run the check before continuing**

Each card carries one. A prompt that half-landed and was built on top of is the main way these builds go wrong.

4

**Paste the primer once per session**

Prompt 00 below. Emergent loses product context between sessions and will invent its own conventions without it.

Every session

## Context primer

Paste this first in any new Emergent session, before the day's prompt. It costs one message and prevents a dozen wrong guesses.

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

Phase 0 · before anything else

## Unblock the product

Document generation is the product and it is currently broken. Everything else waits. This is a debugging task, so the prompt asks for diagnosis before a fix.

01

Fix the document generation timeout

Highest priority. Do not run any other prompt until the check passes.

```
There is a bug in AI document generation that I need diagnosed before you change anything.

Symptoms. POST /api/ai-docs/{industry}/{type}/generate hangs for 35 to 60 seconds, then returns 503. It then SAVES a document whose body text is "Error: AI provider slow - please retry". The AI key itself works, because the AI concierge endpoint responds normally in about 10 seconds.

Do this in order and show me your findings at each step before moving to the next:

1. Trace the generate route end to end and tell me: what timeout values are set on the HTTP client, the server request handler, any reverse proxy, and the AI provider call itself. Give me the actual numbers and the file and line for each.
2. Tell me whether the generation call is synchronous inside the request cycle. If it is, that is the root cause and the fix is a job queue, not a longer timeout.
3. Tell me why a failed generation writes a document record at all. Find the code path that saves on failure.

Then fix it as follows:

- Make generation asynchronous. The POST returns 202 immediately with a job id and a document record in state "generating".
- The client polls or subscribes for the result. Show a real progress state, not a spinner with no end.
- On success the document moves to "ready". On failure it moves to "failed" with the reason stored in a separate error field, and the body stays empty.
- NEVER write provider error text into a document body. A failed document is a failed document, not a document containing an apology.
- A failed generation offers a retry that reuses the same job and does not create a second record.
- Add a server-side timeout on the provider call with one automatic retry, then fail cleanly.
- Log the provider latency per call so I can see what normal looks like.

Do not change the prompt content or the document templates. This is purely the delivery mechanism.
```

Check before continuing

- Generate a document in each of the five industries. All five reach "ready".
- No document anywhere contains the words "Error" or "please retry" in its body.
- Kill the AI key deliberately, generate again, and confirm it fails cleanly with an empty body and a visible reason.
- The request returns within two seconds even though generation takes longer.

Phase 1 · cheap, and changes the whole impression

## Look and feel

Roughly a week of work that moves the product from looking generated to looking built. Do these three in order, because each depends on the one before.

02

Install the design tokens

The foundation. Everything after this reads from it.

```
Replace the current colour system with the tokens below. Define them once as CSS custom properties on :root, extend the Tailwind theme to reference those variables, and do not hard-code any hex value in a component from now on.

Surfaces and text:
canvas #f7fafc, surface #ffffff, surface-sunken #f1f6fa, surface-hover #f5f9fd
border-subtle #e8eef4, border-strong #7d8ea3
ink #16202b, ink-secondary #47566b, ink-muted #5d6b80, ink-inverse #ffffff

Brand and accent:
brand #4338ca, brand-hover #3730a3, brand-bright #6366f1
brand-tint #eef2ff, brand-tint-strong #dbe4ff
accent #fbbf24, accent-tint #fef7e0

Status, each with a tint for pill and banner backgrounds:
success #047857 on #e7f8f0
warning #b45309 on #fef4e6
danger #cf2222 on #fdeeee
info #0369a1 on #e8f4fd

View-only state, used when a trial has expired:
locked-surface #f4f7fa, locked-ink #5d6b80, locked-border #d7e0e9

Industry accents, used ONLY for a 3px rail on an industry-scoped card, the industry badge, and that industry's series in a cross-industry chart:
trades #c2410c, hospitality #be185d, transport #0369a1, healthcare #047857, retail #3f6212

Chart series, in this order:
data-1 #0369a1, data-2 #ea580c, data-3 #7e22ce, data-4 #0d9488, data-5 #db2777, data-6 #15803d
data-grid #edf2f7, data-track #e8eef4

Spacing on a 4px base: 4, 8, 12, 16, 20, 24, 32, 48, 64.
Radius: 4 for pills and chips, 6 for buttons and inputs, 10 for cards and modals, 14 for pricing cards only, 999 for avatars only. Nothing in the app above 10.
Shadows, tinted cool rather than neutral black:
shadow-xs 0 1px 2px rgba(22,32,43,.04)
shadow-sm 0 2px 4px rgba(22,32,43,.06), 0 1px 2px rgba(22,32,43,.04)
shadow-md 0 10px 28px rgba(22,32,43,.10)
Motion: 80ms for hover and press, 140ms for dropdowns and toasts, 200ms for modals and rows, 320ms for side sheets. Easing cubic-bezier(.2,.8,.25,1) for anything entering.

Gradients, for marketing and empty-state grounds only, never behind text or on a button:
gradient-brand linear-gradient(135deg, #6366f1 0%, #4338ca 100%)
gradient-wash linear-gradient(180deg, #eef2ff 0%, #f7fafc 100%)

Three hard rules:
1. The amber accent #fbbf24 must NEVER carry text or an icon, and must never be the only signal of a state. It sits at 1.6:1 against white. Use it for active-state rails and highlight bars only, always alongside a tinted background and a bold label.
2. brand-bright #6366f1 is for illustration and large decorative shapes only. Never a button fill, never small text, never a chart series.
3. Body text stays dark. Do not lighten ink or ink-secondary to make the interface feel lighter. Lightness comes from the grounds, fills and chrome.

Apply the new tokens everywhere the old colours were used, including the backend dashboard. The canvas must be the cool near-white, cards must be pure white on top of it, and every table header must drop to surface-sunken rather than a grey band.
```

Check before continuing

- Grep the codebase for `#` followed by six hex characters inside component files. There should be none left outside the token definition.
- The dashboard background is visibly cooler and lighter, and cards read as lifted without heavy shadows.
- No amber text or amber icons anywhere.
- Open a retail account and confirm the olive card rail is clearly distinguishable from the indigo active nav item.

03

Typography and the sentence case sweep

The capitalisation fix is tedious and worth insisting on.

```
Set up three typefaces and then fix capitalisation across the entire application.

Faces, loaded from Google Fonts with real fallback stacks:
- Display: Bricolage Grotesque. Marketing headlines, page titles, pricing card plan names.
- Interface: Atkinson Hyperlegible Next, falling back to Atkinson Hyperlegible then system sans. Everything else in the app. It is drawn for low-vision legibility so capital I, lowercase l and numeral 1 are distinguishable, which matters because users read licence and reference numbers all day.
- Data: IBM Plex Mono with tabular figures. Metrics, dates, licence numbers, reference numbers, ABNs, currency, quantities.

Type scale:
page-title 26px/32 semibold, heading-1 20px/26 semibold, heading-2 16px/22 semibold,
body 15px/23 regular, body-small 13.5px/20 regular, label 13.5px/17 medium, caption 12px/16 regular,
metric-xl 36px/40 medium mono, metric 22px/28 medium mono, data 13px/20 regular mono.
Sidebar group headers are the one exception: 11px/14 semibold with 0.04em letter-spacing and small caps.

Now the sweep. Go through every page, component and string in the app and convert interface text to sentence case. This includes nav items, table column headers, field labels, buttons, page titles, status pills, section headings, modal titles, empty state text, toast messages and validation messages.

Examples of what to change:
"DOCUMENT LIBRARY" becomes "Documents"
"EXPIRY DATE" becomes "Expiry date"
"Worker First Name" becomes "First name"
"GENERATE SWMS" becomes "Generate SWMS"
"Credential Management" becomes "Credentials"
"EXPIRED" becomes "Expired"
"Site Work & Safety" becomes "Site work"

Rules: acronyms keep their capitals. Proper nouns keep theirs. Nothing else does. Remove CSS text-transform: uppercase everywhere except the sidebar group header. Do not change the casing of data the user has entered.

Also apply tabular figures to every column of numbers, dates or reference codes in every table, so columns align and can be scanned.

When you are done, give me a list of the files you changed and the count of strings changed in each.
```

Check before continuing

- Grep for `uppercase` in CSS. Only the sidebar group header should remain.
- Open a credential register: the date column aligns and scans vertically.
- No label reads as shouting anywhere in the app.

04

Lighter tables and the core components

Where most of a user's time actually goes.

```
Rebuild the shared table component and four supporting components against the tokens.

Table:
- Header row background surface-sunken, label 12px medium in ink-muted. It should read as a tint, not a grey band.
- A 1px border-subtle rule under every row. NO zebra striping, anywhere.
- Row height 36px on pointer devices, 44px on touch. 13px is the minimum text size; get density from tighter padding, never smaller text.
- Hover is a single surface-hover wash. Selection uses brand-tint-strong so it is clearly distinct from hover.
- Reference numbers, dates, licence numbers, quantities and currency render in the mono face with tabular figures. Names and free text stay in the sans face.
- Status is always the last column. Maximum six columns on desktop; anything more goes to a detail view or an expandable row.
- Default sort is by urgency, not alphabetically. A credential register opens sorted by expiry ascending.
- Active filters show as removable chips in the toolbar. Filters persist per user per table.
- Below 768px rows become cards: identity as the title, status pill top right, remaining fields as label and value pairs. Never horizontally scroll a compliance table on a phone.
- Real table semantics: th with scope, sortable headers as buttons carrying aria-sort, arrow key navigation between rows, row actions reachable by keyboard without hover.

StatusPill: colour plus a word plus a shape, never colour alone. Uses the status token on its matching tint. Sentence case.

StatTile: a label, one large mono number, and an optional trend. If there is no data the number is an em rule, never a zero and never a fabricated figure.

ComplianceScore: shows an em rule until at least three inputs exist in the account. Do not display a score on an empty account under any circumstances.

EmptyState: three distinct variants and they must not be confused.
 1. Nothing yet. Names what goes here and why it is worth doing, then the action. Example: "No credentials yet. Add a licence and SafeBase will alert you 90, 30 and 7 days before it lapses."
 2. Nothing, and that is good. Zero open incidents. Uses success-tint. Still offers an action.
 3. Nothing matches the filter. Says "No credentials match these filters", names the active filters and offers to clear them. Showing "Add your first credential" to someone with 200 records and a tight filter is the mistake to avoid.
Flat geometric icons only. No illustrated people.

Loading uses skeleton rows at the real row height so the layout does not jump.
```

Check before continuing

- A brand new account shows an em rule for its compliance score, not 75.
- Filter a register to zero results: the message is about filters, not about adding a first record.
- Tab through a table with the mouse untouched and reach every row action.

Phase 2 · structure

## Navigation and gating

Run 05 before 06. The sidebar must be rendered from the server's answer, not from a list in the frontend, or the industry leak comes straight back.

05

Capability registry and industry gating

Backend. One source of truth for what an account can do.

Known bug this fixes

A trades account currently shows a Food Safety nav item. The API correctly returns 403 feature_not_available, but the frontend does not know, so it renders the full module with failing data calls. Healthcare shows construction documents, so the leak runs both ways.

```
Build a single server-side capability registry that decides what an account can see and do, and make both the API and the navigation read from it.

The registry maps account industry plus plan tier plus account state to:
- which modules exist
- which document types can be generated
- which credential types are tracked
- which regulator pipelines run
- which nav items appear

Add GET /api/capabilities returning the resolved capability set for the current account and user, including the nav tree. The frontend renders its sidebar from this response. Delete any hard-coded nav array in the frontend.

The same registry must be the thing that produces 403 feature_not_available on a module endpoint. One source of truth, so the navigation and the API can never disagree. This is the actual fix for the trades account showing Food Safety.

Gated route behaviour: when a user reaches a route their account does not have, render a short capability page that says what the module does, which industries use it, and a link back. Do NOT render the module shell with failing data calls, which is what happens now and reads as broken software.

Industry is not a theme switch. Changing an account's industry changes which modules exist, which documents generate, which credentials are tracked and which pipelines run. Implement it as an account-level change with an explicit confirmation step that names what will change, not a dropdown that silently reassigns.

Also add progressive disclosure to the capability response. Each nav item carries a visibility rule:
- always: Overview, Inbox, Workers, Credentials, the industry modules, Incidents, Documents, Risk register, Actions, Reports, Settings
- on first use: Competency matrix at 5 or more workers, Sites at 2 or more sites, Inspections once a template is used, Plant and Substances once a first asset or chemical exists, Multi-site rollups at 3 sites
- opt in: partner portal, webhooks, API keys, automations, white-label branding, all listed under Settings then Capabilities with a one-line explanation each

Items hidden by progressive disclosure must still be reachable by direct URL and by search for a user whose account qualifies.
```

Check before continuing

- A trades account has no Food Safety item and no healthcare account shows a construction document type.
- Visiting a gated URL directly shows the capability page, not a broken module.
- A brand new account shows roughly 14 nav items, not 40-plus.

06

The application shell

Sidebar, header, command palette, footer.

```
Rebuild the application shell. Render the sidebar entirely from GET /api/capabilities.

Sidebar, 240px, collapsible to a 64px icon rail. Seven groups in this fixed order, each with a subheading, and nothing is ever added to the top level:
1. Today: Overview, Inbox
2. People: Workers, Credentials, Inductions
3. The industry group, named for the work and not the software:
   trades "Site work", hospitality "Food safety", transport "Fleet and fatigue", healthcare "Care quality", retail "Store operations"
4. Records: Incidents, Documents, Registers
5. Risk: Risk register, Actions
6. Insight: Reports, Analytics
7. Settings: Business, Team, Billing, Capabilities. Owner and safety manager only.

Sidebar behaviour: groups collapse and remember state per user. Active item gets a brand-tint background, a bold label and a 2px amber rail on its left edge. Hover is a light wash at 80ms with no horizontal movement. Count badges are right-aligned and appear only when the count is above zero AND actionable: four overdue credentials earns a badge, forty-eight documents does not.

Header, one row, 56px, six elements in this order and nothing else:
1. Logo and business name, returns to Overview
2. Business and industry badge. For a user with several business accounts this is the switcher, showing a compliance score beside each.
3. Search, which opens the command palette and shows the keyboard hint rather than hiding it
4. Trial or plan state: days remaining during a trial, a lock chip when view-only, nothing at all on a paid plan
5. Notifications bell with unread count. Opens a panel grouped under three subheadings: needs you, waiting on others, done. Each item carries its action inline so a credential can be acknowledged without leaving the panel.
6. Profile avatar with initials. Menu: name, email, role and business at the top, then My credentials, Profile and notifications, Accessibility, Switch business, Keyboard shortcuts, Help, and Sign out last, styled as the destructive item.

The header carries NO navigation. Two navigation systems means neither gets learned.

Breadcrumbs sit inside the page above the title, not in the header, and only below the second level. Every segment is a link except the last.

Command palette on Cmd/Ctrl+K. Searches workers, credentials, documents, incidents, risks, sites, vehicles and participants, plus actions by verb: "generate SWMS", "log incident", "add worker", "export audit pack". Results group under subheadings by type. Recent items show on an empty query. The first result is selected so Enter does the obvious thing. Scope is enforced on the server BEFORE anything is returned, including titles, counts and suggestions, because a count or a greyed title still discloses that a record exists.

In-app footer: a single 40px muted row with the account name and plan, a link to what changed this month, status and help. No marketing links, no social icons, no sitemap.

Page template, applied to every page: breadcrumb, page title, one primary action top right, and a mandatory one-sentence context line in body-small written for someone who has never seen the page. "Every licence and certificate your team holds, with alerts before they lapse" rather than "Manage licences". Then a controls row, then the content. One primary action per page; everything else is secondary or ghost.

Mobile: bottom tab bar with Today, Records, a centre report action, Inbox, Me. The centre action is always report: a hazard, an incident, a check-in.
```

Check before continuing

- Every page has a context sentence and exactly one primary action.
- Cmd+K finds a worker by name and "generate SWMS" as an action.
- Collapse a nav group, reload, and it is still collapsed.

Phase 3 · the money path

## Signup, entitlement and pricing

This is what lets you take money without a human in the loop. Run 07 and 08 together in sequence, because the lock depends on the plan being known.

07

Signup with plan selection

Replaces the six-step wizard, which should be deleted.

```
Replace the current signup and the six-step setup wizard with a five-step signup. Delete the full-screen wizard overlay entirely; it currently blocks every dashboard route before the user has seen anything.

Step 1, industry. One of five. This decides every module, document type, credential and regulator pipeline that follows, so it comes first.

Step 2, size. The primary unit count for that industry, plus number of sites:
- trades: workers on the tools, active sites, trade type. Then ask whether they engage subcontractors and roughly how many businesses.
- hospitality: venues, staff across all venues, licensed yes or no. If licensed, ask about gaming machines.
- transport: drivers, heavy vehicles, depots. Then fatigue scheme (standard hours, basic, advanced) and any accreditation held.
- healthcare: ASK SERVICE TYPE FIRST, then beds for residential or active participants for NDIS and home care. Then sites, clinical staff count, and registrations held. Asking a home care provider how many beds they have loses the sale in thirty seconds.
- retail: stores, staff across all stores. Then whether they sell food, alcohol, tobacco or vaping products, and whether anyone ever works alone.

Step 3, plan. Three cards with the recommended one marked, and a monthly or annual toggle. The buyer selects their plan here. Show the price computed for the size they entered in step 2, as a live line: "for your 86 beds, A$1,548 a month". NO credit card is taken at any point.

Step 4, account. Full name, work email, password, role.

Step 5, business. Business name and primary state. State decides which regulator, which legislation and which document variants apply, so it cannot be deferred.

Everything else is progressive, collected at the moment it is first needed with the reason attached. ABN is asked for when the first document is generated, because the document needs it. A site address is asked for when the first site is created. Do not ask for ABN, address, emergency contacts or WHS representative during signup.

Immediately after signup, generate one document relevant to that industry from the signup answers plus industry defaults, and have it ready within ninety seconds: trades gets a SWMS, hospitality a food safety program, transport a chain of responsibility plan, healthcare a quality standards self-assessment, retail a lone worker procedure.

Seed the account with that industry's defaults, each marked as a starting point: risk register processes and controls, credential types with their standard validity periods, document templates, Academy modules, and the regulator pipelines that apply. Include one sample document, one sample incident and one sample risk, all visibly labelled as samples, with a one-click action to clear them.

Add a dismissible progressive setup checklist docked bottom right with four steps and time estimates: add your first worker 30 seconds, upload a credential 1 minute, generate your first document 1 minute, invite your safety manager 30 seconds. It must never block a route.
```

Check before continuing

- Sign up as healthcare and confirm you are asked for service type before any bed or participant count.
- No blocking overlay appears on any dashboard route.
- A real document exists in the account within ninety seconds of finishing signup.

08

Entitlement states and the view-only lock

Must be enforced server side. A disabled button is a courtesy, not a control.

```
Implement account entitlement as a state machine, enforced on the server.

States: trial active, trial expiring, view only, paid active, payment failed.

Trial is 14 days with every feature in the chosen plan unlocked plus all add-ons, and no credit card. The header shows days remaining; that is the only place the trial is mentioned inside the product.

On day 15 without payment the account becomes VIEW ONLY. It does not lock, does not shrink to a smaller tier, and loses nothing.

Still works in view only:
- every screen, every module, every record created during the trial
- search and the command palette across all data
- filtering, sorting and drilling into any register or report
- viewing and downloading documents already generated
- full data export, at any time
- the compliance score and analytics, frozen at the last computed value with the date shown

Blocked in view only: creating, editing or deleting anything, generating a document, submitting to a regulator, inviting a user or adding a worker, running an inspection or induction, and receiving reminder or alert notifications.

How the lock must behave:
1. No route is blocked. Every page the user could reach on day 14 renders identically on day 15 with its real data. Nothing redirects to billing.
2. Controls become inert, not invisible. A disabled control keeps its position, its label and its data. The layout does not move. Use the locked tokens so labels stay readable; do not grey data into illegibility.
3. Every inert control explains itself once, with the same sentence everywhere: "Read only while your trial has ended. Choose a plan to edit." Shown on hover, focus and tap.
4. One dismissible banner, sticky per session, not per route.
5. Enforce on the server. Every write endpoint returns a specific status with a machine-readable reason, so the web app, the mobile app and the API all behave identically.
6. Reactivation is instant and total. Paying restores write access immediately with no re-onboarding and no data migration, and the account resumes mid-task.

Offline and queued writes. Entitlement is rechecked at SYNC, not at capture:
- a queued write arriving after expiry is rejected cleanly, never half applied
- a rejected write is never silently dropped: it stays on the device as a local draft with a visible state, the person is told what happened, and they are offered a permitted export of their own entry
- queued, syncing, delivered and acknowledged are four different states and the interface shows which one it is. Never show a sent receipt while offline.
- use idempotency keys so a worker tapping submit three times on a bad connection produces one record, not three

Clocks. Notifications stop during view only, because a product that cannot be acted on should not be sending obligations. The underlying dates keep running and nothing is deleted. On reactivation, show one summary of what moved while locked: credentials that lapsed, actions now overdue, clocks that advanced. Recalculate reminders against today rather than replaying three weeks of stale ones.

Retention: records kept in full for 12 months of view only at no charge. After 12 months of no activity, 30 days notice with a full export attached before the account is closed.
```

Check before continuing

- Force an account to view only and confirm every page still opens with its real data.
- Call a write endpoint directly with curl and confirm the server refuses it, not just the button.
- Reactivate and confirm write access returns with no re-onboarding.

09

Pricing cards and the quote engine

Per industry. A single generic pricing page across five industries loses all five.

```
Build the pricing pages and the requirements quote engine. All prices are in Australian dollars excluding GST, stated once and clearly at the top. Annual is ten months of the monthly rate.

Pricing model: every tier is a BASE price that includes a quantity, then a published rate per unit above it. Not a flat multiplication.

Trades, billed by workers and sites:
 Essential A$199 includes 10 workers and 1 site, then A$12 a worker
 Professional A$549 includes 40 workers and 5 sites, then A$9 a worker and A$59 a site
 Enterprise A$1,199 includes 120 workers and unlimited sites, then A$7 a worker
Retail, by stores: Essential A$169 includes 1 then A$149 each; Professional A$389 includes 2 then A$259 each; Enterprise A$1,290 includes 6 then A$199 each
Hospitality, by venues: Essential A$229 includes 1 then A$199 each; Professional A$479 includes 2 then A$369 each; Enterprise A$1,590 includes 6 then A$329 each
Transport, by active drivers: Essential A$279 includes 5 then A$39 each; Professional A$549 includes 12 then A$39 each; Enterprise A$1,299 includes 30 then A$32 each
Residential aged care, by in-service beds: Essential A$549 includes 40 then A$12 a bed; Professional A$899 includes 50 then A$18; Enterprise A$2,190 includes 100 then A$24
NDIS and home care, by active participants: Essential A$329 includes 15 then A$16 each; Professional A$749 includes 50 then A$12; Enterprise A$1,799 includes 150 then A$9.50
Allied health, by clinicians: Essential A$259 includes 10 then A$19 each; Professional A$579 includes 40 then A$15; Enterprise A$1,299 includes 100 then A$11

A fourth tier, Network, is never shown as a price. It covers a franchisor, association or consultancy running SafeBase across client businesses. From A$2,999 a month, quoted.

Pricing card structure, in this order, and no more than eight inclusions per card:
1. Plan name in the display face, plus one line saying who it is for in the customer's own words
2. The price in that industry's unit, large, in the mono face, with the unit spelled out beneath
3. A live computed line for the size the visitor entered: "for your 86 beds, A$1,548 a month". Show the arithmetic, base plus overage, not just the total.
4. One sentence naming the outcome, not the feature
5. Six to eight inclusions written as outcomes, grouped under two subheadings, with anything new above the previous tier marked
6. THE LIMIT: one line in muted text, no tick and no cross, plainly stated. Essential says it warns on a non-compliant assignment rather than blocking it and does not run regulator clocks. Professional says no board packs and no single sign on. Enterprise says one business, not a portfolio.
7. "Start 14 day trial" with "no credit card" in small text directly beneath
8. A link to the full comparison table

Rules: no wall of ticks, no crossed-out fake discounts, no countdown timers, no "most popular" badge until real customer data supports it. The second card is marked recommended, raised slightly, and is the only one with a coloured border and a shadow.

Build a quote panel as a PEER of the cards, not a footnote. Ten questions, under two minutes:
1 industry and sub type, 2 primary unit count, 3 sites and their states, 4 subcontractors or external providers and how many, 5 accreditation or registration held or needed, 6 mandatory regulator notification scheme, 7 whether anyone's job includes compliance, 8 what they use now (paper, spreadsheets, another platform, a consultant on retainer), 9 what made them look today (audit, incident, client requirement, renewal, planning ahead), 10 which modules they need in the first 90 days.

Output on one screen BEFORE asking for any contact details: a recommended tier with monthly and annual price, a scope statement naming the modules, document types, credentials tracked and regulator pipelines that will run, and a replacement estimate against what they said they pay now. Persist the answers, pre-fill signup from them, and carry them into the account so onboarding skips what was already asked.

Do not use fine or prosecution figures as the price anchor anywhere. Anchor on replacement cost against consultant retainers.
```

Check before continuing

- Enter 86 beds and confirm the card shows the base plus overage arithmetic, not just a total.
- Each card names one thing it does not do.
- Finish the quote and see a price and scope before being asked for an email.

Phase 4 · trust

## Confirmations and deletion

A compliance product holds records people are legally accountable for. Nothing destructive should be possible by accident or irreversible by surprise.

10

Saved, edited, deleted

Toasts, undo, record history and the three deletion levels.

```
Implement a consistent confirmation and deletion model across the whole app.

Four toast shapes, top right, each naming the record and stating what changed in specific terms:
1. Saved. 4 seconds, green left edge. Names the record and offers the next step inline. Never the word "Success" on its own.
   "Worker added. Dale Mwangi. Three credentials outstanding before site clearance." with an "Add credential" action.
2. Edited. 8 seconds, blue left edge, with undo. States old and new value when a single field changed.
   "Credential updated. White card expiry changed from 14/03/2027 to 02/04/2029." with "Undo".
3. Deleted or archived. 10 seconds, red left edge, with undo. Says where it went and whether it still counts.
   "Incident archived. INC-0241 moved to archive. It stays in reports and audit exports." with "Undo".
4. Saved with a gap. Amber left edge. The record saved but the thing it feeds is blocked. Names the field and what is blocked, with a path to fix it.
   "Saved. Site saved. The emergency assembly point is still needed before this site can be used." with "Fix now".

Toasts stack to a maximum of three, oldest dropping first, pause their timer on hover and focus, and are announced through an aria-live region. If an action has a visible result on the page, such as a row appearing in the list being viewed, animate the row in and do NOT also raise a toast.

A toast is a notification and can be missed, so anything consequential also leaves a visible trace:
- Long forms autosave and show "All changes saved, 10:42am" beside the title rather than a toast per field. An incident investigation must never be lost.
- Field-level validation on blur, with a tick on fields where correctness matters: ABN, licence number, expiry date.
- Every record carries its own history: who changed what, when, from what value to what value. In this product that history IS the record.

Deletion has three levels and the product should almost always use the first:
1. Archive, the default, for workers, sites, documents, incidents and risks. One click, undo in the toast. The record leaves the working view and stays in reports, exports and the audit trail. A worker who has left is ARCHIVED, never deleted, because their induction and incident history is evidence.
2. Delete with typed confirmation, for a record with dependents such as a site with workers assigned. A dialog naming exactly what else is affected with a count, requiring the record name to be typed. No undo, and the dialog says so beforehand.
3. Blocked, for anything inside a statutory retention period. Cannot be deleted by any user at any permission level. The dialog explains which retention period applies and when it ends. A notifiable incident record carries five years. Health monitoring records run to 30 years.

A destructive dialog never has a red filled default button. The primary position holds cancel. State the consequence in the customer's terms: "This removes 14 credential records and 3 induction records attached to Dale Mwangi. It cannot be undone."

Bulk actions on more than ten records always confirm with the count and a sample of three affected names.
```

Check before continuing

- Edit a credential expiry and confirm the toast names both the old and new date.
- Try to delete a worker with history and confirm it archives instead.
- Open any record and find its change history.

Phase 5 · depth, one industry at a time

## Data model and people

Do not run these five times at once. Take trades end to end, get it right, then repeat. Prompt 11 is the template; swap the industry section each time.

11

Data model and field dictionary

Shown for trades. Repeat per industry with that industry's fields.

```
Build the data model for business, site and worker, starting with trades and construction only. Do not touch the other four industries in this prompt.

Every field is one of three kinds, and the kind must be enforced in code:
- Required at creation: the record cannot save without it.
- Required before use: the record saves, but the thing it feeds is BLOCKED until filled, and the block names the field and says why.
- Progressive: asked at the moment it is first needed, with the reason attached.

Business level, all industries:
At creation: legal entity name, primary state or territory, industry and sub type, primary unit count.
Before first document: ABN, registered and postal address, officers and responsible persons (name, position, email, mobile), WHS representative, emergency contact and after hours number, logo.
Progressive: trading name, ACN, other states operated in, health and safety representatives, workers compensation insurer and policy number, public liability insurer with policy number and expiry tracked like any credential, brand colour.

Site level, required at creation: site name as the crew calls it, auto-generated editable site reference, full address with state and postcode, site type, status (planned, active, suspended, closed), and site manager as a real user rather than a text field.
Required before the site is operational: emergency assembly point and evacuation contact, first aid provision and trained first aiders at this site, site-specific hazards pre-populated from the industry library then confirmed or amended per site, operating hours and whether anyone works alone, geolocation set from the address and adjustable.
Trades-specific site fields: principal contractor or us, project value, project start and expected completion, builder or client contact, HIGH RISK CONSTRUCTION WORK CATEGORIES PRESENT as a multi-select against the 18 categories (19 in Victoria), asbestos register exists and asbestos present, site sign-on method (QR, kiosk, manual).

The project value field drives a jurisdiction-dependent threshold: at A$250,000 the construction project duties and WHS management plan obligation trigger, and at A$350,000 in Victoria. Apply the threshold for the SITE's state, not the business state.

The high risk construction work multi-select is the most important field in the trades model, because it determines which SWMS are required. Treat it accordingly.

Worker level, common: first name, last name, mobile, start date, employment type, role. Those six save the record. Everything else is progressive or required-before-use.
Trades-specific worker fields: trade and qualification, white card number and issue date, last date on site (a white card holder with more than two years out of the industry must redo it, so compute and flag this), high risk work licence classes with number and expiry PER CLASS, trade licence or registration with its state and expiry, electrical or plumbing licence class where relevant, asbestos awareness, working at heights, confined space and first aid currency, apprentice status with year and supervising tradesperson.

Multi-site behaviour:
- Multi-site is not a setting. It appears when a second location is created. From then on every record carries a location, every register filters by it, and every score reads by it.
- Rollups appear at three sites: side-by-side comparison by compliance domain, a heatmap of sites against domains, and drill-down into any single site.
- Site-scoped roles are attribute based, not role based, so a person can manage two sites out of nine.
- Policies, templates and controls are set at business level and inherited by every site, which can override with a RECORDED REASON. The reason is what an auditor asks for.
- Moving a worker between sites keeps every credential, induction and incident attached to the person, and records the move.
```

Check before continuing

- Save a worker with only name, mobile and start date, and confirm it saves as incomplete rather than erroring.
- Create a site without an assembly point, then try to use it, and confirm the block names the field.
- Set a Victorian site to A$300,000 and confirm the WHS management plan does not trigger, then A$360,000 and confirm it does.

12

Adding people and the six import routes

The difference between an account that gets used and one that goes quiet on day two.

```
Separate worker records from user accounts, then build the six ways people get into the system.

Three distinct things:
1. Worker record: a person in the compliance register. Holds credentials, inductions, training, incidents and signatures. Created by a manager. Does NOT need an email address. Counts toward the priced unit.
2. User account: a login with a policy group. Created by invitation to an email address. Can attach to an existing worker record or stand alone, as a head office user does. Does NOT add to the priced unit.
3. Worker access: a magic link or QR scan letting a worker with no login see their own credentials, sign a document and report a hazard. No password.

Clearance gate. A worker becomes "cleared" only when every required credential for their role is present, verified and unexpired, AND every required induction is complete. Until then, assigning them to a site shows a block with the reason and a one-tap path to fix it. Enforce the block AT THE DATA LAYER so it holds in the web app, on a phone and through the API.

Credentials have three states: unverified, verified, rejected. Verification is a named person confirming the document matches the record, and who verified it and when is stored.

Override: an owner or safety manager can override a clearance block. It requires a typed reason, is time-limited to that shift, notifies the officers, and writes a permanent record that survives deletion of the assignment. Overrides appear on their own report. NO other policy group can override.

The six import routes:
1. Single form. Four fields (first name, last name, mobile, start date), saves immediately.
2. Spreadsheet upload. Accepts CSV, XLSX and Google Sheets exports. Columns are MAPPED ON SCREEN rather than requiring a fixed template, because every business names its columns differently. Preview the first ten rows as they will land. List errors per row with the row number. Import the valid rows and hold the invalid ones for correction. Never reject a whole file for one bad cell.
3. Paste a table. Paste directly into a grid, with the same column detection and mapping. This is the route for the business whose staff list lives in an email thread.
4. Bulk invite by email. Paste addresses, pick a policy group and a site, send. Each person completes their own profile and uploads their own credentials.
5. Self registration by QR or link. A poster at the gate or a link in a group chat. The worker enters details, uploads credentials, completes the induction, and lands as pending verification. A manager approves in one tap.
6. Contractor self registration. The contracting BUSINESS is invited, not each person. They get a portal, add their own people, upload their own insurances and licences, and keep them current. Their expiries flow into the head contractor's dashboard without anyone chasing by email.

Rules for every route:
- Detect duplicates on name plus mobile, or name plus date of birth, and show a merge screen. Never silently skip and never auto-merge by name.
- Every import is a batch with a timestamp and an undo for 24 hours. A 200 row mistake must not need 200 deletions.
- Partial records are valid and flagged incomplete. The alternative is customers keeping a shadow spreadsheet.
- A folder of credential PDFs or photographs can be dropped in and matched to workers by filename, with unmatched files presented for manual assignment.
- Every import previews before it commits and says in one line what will happen: "38 workers will be added, 2 rows have errors, 1 looks like a duplicate of Dale Mwangi."
- Importing is NOT purchasing. A spreadsheet that briefly creates 300 workers must not change the plan or trigger a bill.
```

Check before continuing

- Import a messy spreadsheet with two bad rows and confirm the good rows land and the bad ones are listed by row number.
- Try to roster an uncleared worker and confirm the API refuses it, not just the button.
- Import 300 workers on an Essential plan and confirm nothing is billed automatically.

13

Policy groups and notification routing

Permissions, approvals and who gets told, as one thing.

```
Implement policy groups. A policy group bundles three things that are usually configured separately and then drift apart: what a person can see and do, where they sit in approval and escalation, and which notifications reach them on which channel.

Six base groups:
- Owner or officer: whole business, everything including billing and override. Every destructive action logged against them by name.
- Safety or quality manager: whole business. All compliance data, approvals, regulator submissions, verification, override, reporting. Not billing, not deleting the business, not changing industry.
- Site, venue, fleet or store manager: their assigned locations only. Manage workers and records there, approve inductions, close actions, verify credentials. Cannot see other locations, cannot override a clearance block, cannot submit to a regulator.
- Supervisor or team lead: their team within a location. Assign work, complete inspections, report and investigate incidents, deliver inductions. Cannot verify credentials and cannot approve their own closures.
- Worker: themselves only. See and update own credentials, complete inductions, sign documents, report a hazard, check in.
- External or read only: a defined scope, TIME LIMITED. View and export an evidence pack for the scope granted. Access expires on a date and cannot outlive it.

Access is role based with a LOCATION OVERLAY, so a person can hold the site manager group for three sites out of eleven. Add field-level restriction on top for personal information: date of birth, licence numbers, medical certificates, worker screening results and participant records are visible only to the groups that need them.

Separation of duties, enforced by default and not configurable off:
- The person who completes a corrective action cannot approve it.
- The person who closes an incident cannot approve the closure.
- The scheduler who allocates a run cannot clear a fatigue breach.
- The notifier who drafts a regulator submission cannot submit it.
For a one person business, say plainly in the interface that the owner is self-approving rather than pretending a control exists.

Notification routing, set per policy group, per event type, per channel, with these defaults:
- Worker or driver: push and SMS. NO email. Workforce email open rates do not support a compliance obligation.
- Supervisor or shift lead: in app, push, daily digest.
- Location manager: in app, email, push, daily digest at 7am.
- Safety or quality manager: in app, email, daily digest, and immediate for anything with a regulator clock.
- Owner or officer: weekly digest only, plus immediate SMS for a regulator clock, a compliance score fall of more than ten points in seven days, or a notifiable incident. An owner who gets everything reads nothing.

Escalation, five tiers: worker, supervisor, location manager, safety or quality manager, officer or board. Configurable intervals with defaults of 24 hours between tiers for credentials, four hours for incidents, and 30 minutes for a missed lone worker check-in. An unacknowledged notification escalates; an acknowledged one stops.

Two rules that prevent the usual failures:
1. Notifications are SCOPED TO LOCATION. A manager at one venue never receives alerts about another venue. This is the fastest way to train people to ignore alerts.
2. Every recipient can tune their own channels in Profile and notifications, but cannot switch off a legal obligation class. A quality manager can move regulator clock alerts from email to SMS. They cannot turn them off.

Show the effective permissions before inviting a person, and show a preview of the audience before publishing a policy.
```

Check before continuing

- Give a user site manager for two of five sites and confirm the other three are invisible, including in search.
- Complete a corrective action and confirm you cannot approve your own closure.
- Trigger an alert at one venue and confirm the other venue's manager is not notified.

Phase 6 · the parts people judge you on

## Forms, analytics and trust

Prompt 14 touches every form in the product, so run it after the data model exists. Prompt 15 must come before 16, because a dashboard builder on top of ad-hoc counts produces confident wrong numbers.

14

Autofill everything the system already knows

Applies to every form in every industry.

```
Add a resolution layer so no form ever asks for something the system can already work out. This applies to every form in the product.

A field resolves through this chain and stops at the first source with an answer:
1. The record's parent. An incident raised from a site inherits that site, its address, jurisdiction, manager and emergency contact.
2. The signed-in person. Reported by, their role, team, default site, and the current date and time in the SITE's timezone, not their phone's.
3. The subject of the record. Choose a worker and their employer, employment type, role, supervisor, site assignments and required credential set arrive with them.
4. Site defaults. Site manager, first aiders, assembly point, operating hours, regulator or council, site hazards.
5. Business defaults. Legal entity, ABN, insurer and policy, officers, WHS representative, logo.
6. Industry defaults. Credential validity periods, required document fields, standard controls, reporting pathways.
7. The person's last entry of this type. A supervisor doing the fourth pre-start of the morning gets the same depot and shift.

MANAGER AND SUPERVISOR are never free text. Derive them: a worker's supervisor comes from their team, a team's manager from its site, a site's manager is a real user on the site record. Show the resolved name with its source beneath it in muted text, for example "from Brunswick East site record". If the chain cannot resolve, say "No supervisor set for this worker" with a link to fix it. NEVER silently fall back to the account owner. On a transfer, the supervisor updates from the new site while every historical record keeps the supervisor who was responsible at the time.

How autofilled fields behave:
- Visibly marked, with the source note beneath the field. A filled field that looks identical to a typed one gets accepted without being read.
- Always editable. Editing clears the source note and records the change in the record's history.
- Only ever filled from a traceable record. No inference, no statistical default, no "most businesses pick this".
- People, sites, vehicles and assets come from typeahead against the register, never free text. Free text is how one worker becomes three records.

NEVER autofill any of these, under any circumstance: a signature; a verification that a document matches a record; a fitness for duty attestation; the time a person became aware of an incident; a witness account; a risk rating the regulations require a competent person to set; an approval. Each is a person asserting something personally, and pre-filling it manufactures evidence. Leave them empty.

Also implement inheritance with override. Policies, templates, controls, check schedules and reminder cadences are set at business level and inherited by every site. A site can override any of them, and the override records who and why. The site view shows inherited and overridden values differently. Changing a business-level value shows how many sites are affected and which have overridden it and will not change.

Form craft to apply everywhere: ask in the order a person thinks (what, where, who, when, how bad, what was done); one question per screen on mobile for anything over six fields with progress saved; conditional fields appear rather than greying out; validate on blur not on submit; autosave long forms with "All changes saved" and a time; the required set is the legal minimum and nothing more; show units and formats; camera first for photos on mobile and works offline.
```

Check before continuing

- Raise an incident from a site and confirm site, manager, jurisdiction and emergency contact arrive filled with visible source notes.
- Create a worker with no team at a site with no manager, and confirm the supervisor field names the gap rather than defaulting to the owner.
- Confirm no signature, verification or awareness-time field is ever pre-filled.

15

The measure library and drill-down

Backend. Build this before any dashboard builder.

Why this order matters

A dashboard builder on top of ad-hoc counts lets every user invent their own arithmetic, and the business then has three different incident rates. Define the measures centrally first.

```
Build a semantic layer: a central library of defined measures that all reporting reads from. Users will compose dashboards from these and will never write a calculation.

Each measure is a stored definition with: a name, a plain-English description, the formula, the numerator and denominator, the grain, the date basis it uses, the records included and excluded, an owner, and a version. Clicking a measure name anywhere in the product opens that definition.

Ship these core measures:
- Credential currency: credentials current and verified / credentials required, as at a date
- Clearance rate: workers cleared for assignment / workers assigned, as at a date
- Expiry exposure: credentials lapsing in the next 30, 60, 90 days by type and site, forward looking
- Incident frequency: incidents / exposure hours or headcount at a stated multiplier, by date of occurrence
- Time to close: median and 90th percentile days from raised to approved closure
- Overdue actions: actions past due / actions open
- Check completion: checks completed / checks scheduled, by date scheduled
- Exception rate: results outside tolerance / total taken
- Time to correction: minutes from an out of range result to a verified correction
- Notification timeliness: notifications submitted inside the statutory window / notifications due, dated from FIRST AWARENESS
- Training currency: mandatory modules current / modules required by role
- Compliance score: the weighted composite, with each component and its weight exposed

Industry measures on the same pattern: pre-start completion per scheduled vehicle shift and time from defect to verified release (transport); missed check-ins against expected and local induction completion against assigned casuals (retail); supervisor cover per shift (hospitality); time from provider awareness to assessor review (healthcare).

Every measure must be sliceable by the SAME dimension list everywhere: site, venue, store, depot, facility, region, state, user-defined site groups, team, role, employment type, supervisor, employer, incident type, severity, status, cause category, credential type, document type, event, and time at day, week, month, quarter, Australian financial year (starting 1 July), calendar year, shift and day of week.

Time comparison is part of the query layer, not a separate report:
- Period: this week, month, quarter, FYTD from 1 July, calendar YTD, last 30/90/365 days, custom, all time
- Compare to: previous period, same period last year, same period two years ago, a named baseline, or a target
- Multi year: up to five years, overlaid by period position so financial years align, or as separate series
- Display: absolute, change, percentage change, or indexed to 100 at period start
- Flag a part period as partial, and flag when a comparison period has materially less data

DRILL DOWN is mandatory on every number in the product. Four levels: the number, then a breakdown by the most useful dimension for that measure, then the filtered list of actual records in a normal sortable exportable table, then the record itself. The breadcrumb carries the filters so a user can step back one level, and the full path lives in the URL so it can be sent to someone and arrive showing the same thing.

Enforce scope at query time on the server, inside the measure layer, using the viewer's policy group and location overlay. Never filter results in the browser.

Pre-aggregate nightly for anything expensive and stamp every result with its computation time, so the interface can state whether a figure is live or from the nightly build.
```

Check before continuing

- Click any number on the overview and reach the underlying records in at most three steps.
- Copy a drilled-down URL, open it as a different user with narrower scope, and confirm it shows their scope rather than yours.
- Compare this financial year to last and confirm the periods align on 1 July, not 1 January.

16

Dashboards users build themselves

Reads entirely from the measure library in prompt 15.

```
Build a dashboard builder on top of the measure library. No SQL window, no query language, no custom calculated columns.

Canvas: a 12 column grid. Widgets are dragged in, resized by handle, snapped to the grid, and reflow to one column on mobile in placement order.

Widget types: KPI tile with trend and sparkline; line and area; bar and column, grouped and stacked; heatmap across two dimensions; table with conditional colour; leaderboard; distribution; gauge against a target; and a text panel for commentary.

Building a widget is four choices and a visual: pick a measure, pick a breakdown dimension, pick a period, pick a comparison, choose the chart type. Show a live preview while they choose.

Dashboard filter bar at the top applies to every widget at once: site or site group, team, period, and any dimension present on the board. Cross filtering: clicking a segment in one widget filters the rest of the dashboard, shows a chip naming what was applied, and offers a one click clear.

Templates: ship a prebuilt dashboard for every industry and every role, which a user copies and edits. Never present an empty canvas as the starting point.

SHARING SHARES THE DEFINITION, NEVER THE DATA. A dashboard is a saved definition. When another user opens it, every widget recomputes inside THAT user's scope. Totals legitimately differ between viewers. Do not cache a creator's results and serve them to a viewer; that turns a reporting feature into a privacy breach.

Scheduling: any dashboard or widget goes out daily, weekly, monthly or at quarter end, as a PDF or a link, to named people or a policy group. The output carries the scope, the period and the computation time.

Export: any widget to CSV or XLSX with its filters applied; a whole dashboard to PDF carrying the customer logo, period, scope and computation time.

Honesty rules, enforced in the widget components rather than left to the author:
- Always show the denominator. "82% of checks completed" renders with "of 340 scheduled".
- Always show when the figure was computed and whether it is live or nightly.
- Below a minimum sample, the widget says the sample is too small instead of drawing a rate.
- Suppress any breakdown cohort under five, labelled as suppressed, never rounded.
- A fact and a forecast never share a visual treatment; a forecast shows horizon and uncertainty.
- Missing data renders as no data, never as zero and never as a full score.

Chart craft: direct labels on series rather than a colour legend where there is room; the six series palette in order; a faint grid behind the data; bars start at zero and a truncated line axis is marked; tabular figures; a data table alternative behind every chart for screen readers; series draw in once on load and never on refresh.
```

Check before continuing

- Build a dashboard as the safety manager, share it with a single-site manager, and confirm their totals are their own.
- Confirm every percentage on screen shows its denominator.
- Filter to a group of three people and confirm the breakdown is suppressed rather than displayed.

17

Events and anonymous reporting

Two features, one prompt, because both change how the incident register behaves.

```
Build two related capabilities on the incident register.

PART 1: EVENTS. An event groups related records. One storm, one outbreak, one power failure produces several incidents that are obviously connected, and counting them as unrelated misleads whoever reads the register.

Event object: auto reference plus a human name ("Cool room failure, Kingston, 14 to 16 March"); event type (weather, equipment or plant failure, outbreak or illness, utility failure, security, external or third party, process failure, other); start and end; location scope which may be one site, several named sites, a site group such as a region, or the whole business; an owner who is a real user; one narrative written once; and a status.

Attachable: incidents, hazards, near misses, corrective actions, inspections, defects, environmental exceptions, missed check-ins, documents, costs and days lost. A record belongs to AT MOST ONE event, because allowing many makes every count ambiguous. Where something spans two, attach to the primary and cross reference the other.

Creating: tick several records in any register and group them; or create from one record; or open an event ahead of time and attach records as they arrive. Also SUGGEST groupings where records cluster in time, location and type, presented for a person to accept or dismiss. Never group automatically.

Event gives: one investigation with contributing factors and root cause analysed once and visible on every attached record; totals for days lost, cost, people affected, sites affected and time to resolution; and analytics that can count incidents, events, or both.

CRITICAL: grouping NEVER changes an individual obligation. Each attached incident is still assessed on its own for notifiability and still carries its own regulator clock from its own first awareness. Attaching does not pause a countdown, merge notifications, or create one combined report, and the interface must never suggest it does. If three of fourteen incidents are notifiable, three notifications go.

PART 2: ANONYMOUS REPORTING, available on EVERY report type, not just bullying. Restricting it to bullying tells a worker which box to tick to signal what it is about.

Three levels chosen by the reporter at the start of the form, each explained in one line: Named (default); Confidential (identity stored but restricted to a named reviewer group, reporter contactable); Anonymous (no identity captured at all).

Anonymous must be real, not a flag:
- Write NO user id, session token, IP address, device fingerprint or push token on the report. Not stored and hidden. Not stored.
- Store anonymous reports in their own collection with NO foreign key to a person, so no query, export, backup or future feature can reconnect them.
- Coarsen the timestamp to day and shift, because an exact time on a small roster identifies the reporter.
- Warn before submission that details in the free text may identify them, and invite them to re-read it. Do not attempt automated redaction.
- Strip EXIF metadata from every attachment.
- No read receipts and no reporter-specific notifications.

Two-way contact without identity: on submission issue a one time claim code, shown once and never emailed. Entering it at a public URL lets the reporter read responses, answer questions and add information. The code is the only link, only they hold it, and it cannot be reversed. If lost, the thread closes permanently, and say so before they leave the page.

Handling: route to a restricted reviewer group, never the general queue. If a report names someone in that group, route to the alternate and never notify the named person. Log every open, read and export with who and when, visible to officers. Exclude anonymous reports from manager-level views entirely, including counts, because "your team has one anonymous report" is enough to start a hunt. In analytics they count in totals but are suppressed in any breakdown under five.

State on the form BEFORE submission that a reportable incident must still be notified to the regulator with the detail that regulator requires, and that anonymity protects the reporter's identity inside the business rather than withholding facts from an authority entitled to them.
```

Check before continuing

- Submit an anonymous report, then query the database directly and confirm there is no stored path back to the account.
- Use the claim code to add information, and confirm the reviewer can reply without learning who it is.
- Group three incidents into an event and confirm each still shows its own regulator clock running independently.

After this pack

## What comes next

Repeat prompt 11 for hospitality, transport, healthcare and retail, one at a time, using that industry's field dictionary from section 05 of the specification. Then the differentiators that carry the premium: contractor portal depth, regulator pipelines with live clocks, the Inbox, and for transport the HVA safety management system mapped to the Safety Management System Standard 2026. AI predictions, custom analytics, board packs and white label come last, because none of them is a reason anyone buys on day one.

Seventeen prompts, in order. Checkpoint between each one and run its check before moving on. The launch specification is the reference to verify against; these are the instructions.