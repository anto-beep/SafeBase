# SafeBase public site content review and gap list

Dec 29, 2026 · @Antony Chiware · Eleven pages read in Chrome, 29 December 2026

## The headline finding

Your instinct is right. The site describes a smaller product than the one the build brief specifies, and it describes it unevenly across the five industries.

The writing itself is good. The positioning is right, the honest limits are a real asset, and the dated regulatory claims are better than anything else in this market. The problem is coverage, not quality.

Three things are true at once.

**The platform page names eight capabilities.** The build brief specifies roughly twenty. The things a buyer in this category asks about, and that competitors lead with, are absent: contractor and subcontractor management, site attendance, plant and equipment, chemicals and safety data sheets, training and competency, emergency and evacuation, consultation and HSR, injury management and return to work, and psychosocial risk. Several of those are mentioned in passing on one industry page and have no home of their own.

**The worker is invisible.** The entire worker mobile experience, which is the subject of the whole build brief, appears on the site as one bullet reading “Mobile app for workers” and one line about QR site inductions on the trades page. The things no competitor has, the worker who never logs in, the site device with a per-person PIN, the portable passport, presence recorded separately from authorisation, and the surveillance notice gate, appear nowhere at all.

**The five industries are not treated equally.** Trades, hospitality, transport and healthcare each have a strong, specific page. Retail is thinner. The resources library has twelve articles and every one of them is trades and construction. A hospitality operator who follows the content trail finds nothing written for them.

There is also one urgent defect that is not a content gap, covered next.

## Urgent: three industry pages quote a different price from the pricing page

This is not a content gap. It is the same site quoting two different prices for the same plan, and it needs fixing before anything else on this list.

The pricing page reads the live catalogue, which is what was decided on 28 December. The industry pages hardcode their prices and did not get swept when the rates were corrected. Three of the five are now stale.

| Segment | Industry page says | Pricing page says | Gap |
| --- | --- | --- | --- |
| Hospitality | A$229 for one venue, then **A$199 a venue** | A$229, 1 venue, then **A$449 a venue** | 2.3 times |
| Retail | A$169 for one store, then **A$149 a store** | A$169, 1 store, then **A$299 a store** | 2 times |
| Aged care | A$549 including 40 beds, then **A$12 a bed** | A$549, 40 beds, then **A$39 a bed** | 3.3 times |
| Trades | A$199, 10 workers and 1 site, then A$12 a worker | Same | Correct |
| Transport | A$279 including 5 drivers, then A$39 a driver | Same | Correct |

The two correct ones are the two segments whose rates were never changed. Every segment that was corrected on 28 December is now wrong on its industry page. That is the exact failure the decision anticipated when it said a manual template sweep each time would leave the site contradicting the invoice.

A hospitality operator with four venues reads A$229 plus three at A$199 and works out A$826. The pricing page quotes A$1,576 for the same thing, and Professional at A$1,217. They are being shown a number that is less than half the real one, by the page designed to make them confident enough to click through.

There are second-order errors in the same blocks. The retail page says Professional “adds lone worker escalation, roster compliance and the shared induction” and that Enterprise “adds the head office console at A$199 a store”, which happens to match the corrected Enterprise rate while the Essential rate above it does not. The healthcare page says “NDIS and home care from A$329 for 15 active participants”, which needs checking against the catalogue in the same pass.

### The fix

Every price, included quantity, per-unit rate and tier name on an industry page reads from the live catalogue, exactly as the pricing page already does. No figure is typed into an industry page template. This is the same release gate that already applies to the pricing page, extended to cover every public surface, and it is already written into the build brief as gate 22’s sibling requirement. Until it is done, every rate change needs a manual five-page sweep that will keep being missed.

## Page by page

| Page | What it does well | What is missing or wrong |
| --- | --- | --- |
| **Home** | Leads on arriving configured rather than on AI, which is the right wedge. Claim beside proof throughout. Honest limits in a section of their own. Dated regulatory claims | Hero claims SafeBase “stops uncleared workers starting” when blocking starts at Professional. The 90·30·7 ladder. No worker story. Psychosocial raised and never answered. Four Things names only documents, expiry, blocking and clocks, which undersells the product |
| **Pricing** | Reads the live catalogue. Crossovers compute correctly. Dominated plans are warned against. Seven segments. Quote engine before contact details | Essential still advertises a per-unit rate in retail and hospitality. The twelve-platforms claim is unsourced. Trial links carry raw query parameters. Sentence case breaches |
| **Platform** | Strong on the five-document-object model, immutability and amendments, which is a genuine architectural differentiator stated plainly | Eight capabilities where the brief specifies about twenty. See section 4 |
| **Trades and construction** | The strongest page on the site. Nine specific capabilities, four dated regulatory changes, named thresholds including the A$250,000 and A$350,000 project values, an honest Essential limit | Does not mention the worker app, site sign-in, or the subcontractor portal beyond one line. No psychosocial capability despite naming the obligation |
| **Hospitality** | Excellent. Temperature records that produce a corrective action, allergen matrix with prescribed names, food safety supervisor five-year expiry, council pack, Standard 3.2.2A named with the category one distinction | Stale price. RSA is one line inside a shared heading with the incident register. No customer aggression capability despite naming it as the real exposure. Nothing on young or casual worker induction, which is the sector’s defining workforce fact |
| **Transport** | Excellent and correctly positioned on HVA rather than the diary. Names the 1 August 2026 scheme change, General Safety Accreditation, PSOE, chain of responsibility, fatigue blocking before load confirmation. The honest limit on the work diary is the best paragraph on the site | Nothing on load restraint, mass and dimension, or the vehicle as a workplace. No driver fitness for duty beyond fatigue |
| **Healthcare and aged care** | Strong. The clock starting when the staff member knew is the right hook. Registration category mapping, restrictive practices, Support at Home, subcontracted care responsibility | Stale price. Worker screening is half a heading shared with registrations, when it is the hard gate in this sector. No lone visit or occupational violence capability. NDIS is answered in an FAQ rather than given room |
| **Retail** | Good on lone close and the 9:15pm check-in hook. Network view for head office. Honest limit that lone worker escalation is not a monitored service | Stale price. The thinnest of the five. Customer aggression is named as the first regulatory change and the capability list gives it one line as “Customer incidents”. No manual handling, no ladders, no cash handling despite these being named in the brief’s retail pack |
| **Live in a day** | A minute-by-minute first hour, with a per-industry version. Unusual and persuasive | Ends at minute twenty-six. Nothing about what the worker does, which is where the hour actually gets spent on a real site |
| **Compare** | Names six competitors and where SafeBase loses. Almost nobody does this. Keep it | Written before the worker app was specified, so “the one thing none of them do” does not yet include the things that will actually be unique |
| **Security** | Thorough: residency, access, our access, AI, retention, encryption, backup, after you cancel, subprocessors, breach notification, training models on your data, and what we have not got | The residency claim needs verifying against where the application, backups, logs and AI inference actually run. Nothing yet on workplace surveillance, location data or the notice obligation, which is where this page will need to go once geofencing exists |
| **Resources** | Twelve well-chosen articles with specific, searchable titles | Every one is trades and construction. See section 7 |

## What the platform page leaves out

The platform page has eight sections: documents and SWMS, credentials and expiry, incidents and regulators, risk register, inspections and checks, analytics, regulator pipelines, and API and webhooks.

Here is the same page measured against the capability set in the build brief. The right column is what a buyer comparing SafeBase against a Tier 2 product will ask about, and a missing one loses the deal.

| Capability | On the platform page | Where it appears instead |
| --- | --- | --- |
| Documents and SWMS | Yes |  |
| Credentials and expiry | Yes |  |
| Incidents and regulators | Yes |  |
| Risk register | Yes |  |
| Inspections and checks | Yes |  |
| Analytics | Yes |  |
| Regulator pipelines | Yes |  |
| API and webhooks | Yes |  |
| **Assignment and clearance blocking** | No | The home hero and the Professional feature list. This is the product’s central mechanic and it has no section |
| **Contractor and subcontractor management** | No | One line on the trades page and a Professional feature bullet |
| **Site attendance and sign-in** | No | One line on the trades page |
| **Worker mobile app** | No | One feature bullet on the pricing page |
| **Plant, equipment and pre-starts** | No | Trades page and transport page only |
| **Chemicals and safety data sheets** | No | Nowhere. Named in the brief’s hospitality pack |
| **Training, competency and the Academy** | No | A footer link under Platform |
| **Emergency, evacuation and roll-call** | No | Nowhere |
| **Consultation and HSR workflows** | No | Nowhere |
| **Injury management and return to work** | No | Nowhere |
| **Psychosocial risk** | No | Named as an obligation on every industry page, answered on none |
| **Notifications and escalation** | No | Nowhere |
| **Officer due diligence reporting** | No | Nowhere. Board packs appear as an Enterprise bullet |

Four of those gaps matter more than the rest.

**Assignment and clearance blocking has no section**, even though it is the mechanic the hero leads with and the thing the product is actually organised around. It is currently described only as a plan feature, which makes it read like an add-on rather than the core.

**Psychosocial is raised and never answered**, on the home page and on all five industry pages. The research calls it the strongest regulatory wedge in the market, and the reason incumbents serve it thinly is that it needs survey instruments and consultation records rather than another register. Right now the site tells a buyer the obligation is enforceable and then offers them nothing, which is worse than not raising it.

**Contractor management is a category incumbents build whole products around.** Rapid Global, LinkSafe, Avetta and Pegasus exist for this. SafeBase has the better model, the subcontractor business maintaining itself, and gives it one line.

**Emergency and evacuation is missing entirely**, which is the one capability that follows directly from knowing who is on site. It is also the easiest to demonstrate.

## The missing worker story

Every page on the site is written for the person who buys. Nothing is written for the person who uses it, and in this category that is a much larger group: a fifty-worker builder has one buyer and fifty users.

The whole worker experience currently appears as:

- “Mobile app for workers”, one bullet in the Essential feature list
- “Site inductions by QR”, one capability on the trades page
- “Signatures, 5 of 6 workers signed on phone” inside a product screenshot
- “Pre starts, open and close checks, store walks and site inspections on the phone in your pocket”, one line on the platform page

That is the entire surface. Meanwhile the build brief specifies a Today screen, a work list, a workplace record, four sign-in methods, a portable passport, an offline cache, and a notification engine.

### Why this matters commercially, not just for completeness

The buyer’s real fear in this category is not that the software is bad. It is that their crew will not use it, the records will be half-complete, and they will have paid for a system that makes them look worse in an audit than the folder did. Every competitor review quoted in the research says some version of this. The product that answers it wins.

SafeBase has four answers no competitor has, and none of them is on the site.

**A worker does not need an account.** Most WHS products assume a login per person. SafeBase separates the worker record from the user account, so a worker with no email still has a complete record, and still signs in on a site device with their own PIN rather than a shared code. For a builder with twelve casuals and three subbies, that is the difference between adoption and a spreadsheet.

**A worker fills it in once and it follows them.** The passport sits on the person, not the employer. A sparkie who works for three builders uploads their licence once.

**It works with no signal.** Basements, tunnels, regional depots and client homes. The record is captured and validated when the phone finds a network, and the worker is never blocked by the lift lobby.

**Presence is recorded even when the worker is not cleared.** This is the one that matters most and is hardest to explain in a sentence, so it deserves the room: if someone is on site, they are on the evacuation list, whether or not their ticket is current. Competitors conflate being present with being allowed to work, which means a blocked worker can be invisible in a fire.

### What to build on the site

A worker page, under Platform, written in the worker’s language rather than the buyer’s. What it looks like on a Friday on site, the four ways you sign in, what happens when you are not cleared, and what happens with no reception. One screen per industry, because a carer’s Today screen and a carpenter’s are not the same screen.

This cannot ship before the app does. Put it in the plan now so it is not an afterthought when Phase 2 lands.

## Industry pages against the industry packs

The build brief specifies what each industry pack contains. This is each page measured against its own pack, so the list is what to add rather than a general wish list.

### Trades and construction

The page covers nine capabilities and is the best on the site. Missing against the pack: register-verified white card and high risk work licence checks shown at the moment of assignment, which is the differentiator nobody else has; SWMS change impact preview and in-shift re-acknowledgement; the subcontractor supervisor role with team-scoped sign-in; permit to work with approval gating. Psychosocial is named as a 2026 change and has no capability beside it.

### Hospitality

Strong on food safety and thin on work safety, which is the wrong balance for a WHS product. Missing against the pack: the chemical register seeded with cleaning chemicals and beer line glycol, with safety data sheets; burns, cuts and slips quick-capture forms, which are the actual injuries; young and casual worker settings with a sub-ten-minute phone induction, which is the defining fact of the workforce; lone close check-in driven by trading hours; and a customer aggression workflow. The page names customer aggression as the real psychosocial exposure and then offers nothing for it.

RSA currently shares a heading with the incident register. In a licensed venue, RSA currency by state is a gate on who can work a shift, which is the same mechanic as a white card on a site. It deserves its own capability.

### Transport and logistics

The best-positioned page on the site. The HVA-over-diary call is right and the honest limit paragraph is the strongest writing you have. Missing against the pack: load restraint and mass and dimension; the vehicle as a workplace with its own pre-start and sign-on, which is the structural idea that makes the transport pack work; fitness for duty at shift start; and the evidence pack per chain of responsibility party, which is the paperwork operators actually fear.

### Healthcare, aged care, community care and disability

Strong on the reporting clock and standards mapping. Missing against the pack: worker screening as a hard gate in its own right rather than half a heading shared with registrations, including the clearance status, expiry and re-check task driven by the portal’s status emails; need-to-know acknowledgement that blocks the start of a visit, which the research found no vendor documents and is a real gap to own; lone visit check-in with escalation; location change at sign-out, which is a specific repeated complaint in Australian care app reviews; and occupational violence reporting.

NDIS and home care is a separately priced segment and is answered in an FAQ. Given disability support is a different regulator, a different screening regime and a different workforce from residential aged care, it is worth its own page rather than a line.

### Retail

The thinnest page against the richest pack. The page leads correctly on lone close, then lists customer incidents as one line among six. Against the pack, retail should lead on occupational violence and aggression: one-tap report, automatic post-incident support task, and pattern detection by store, day and time. The SDA’s 2025 reporting found 88 per cent of surveyed workers had experienced verbal abuse in the past twelve months and 25 per cent physical violence. That is the dominant hazard in the sector and the page treats it as one of six.

Also missing: manual handling and ladder registers per store; cash handling procedure acknowledgement; evidence packs supporting barring orders or workplace protection orders where a state has them; and store closure as a workflow, which is the most common shrink event in the segment and a billing event as well as a safety one.

## The resources library covers one industry out of five

All twelve articles are trades and construction: silica registration and the twenty-eight day clock, section 26A, psychosocial hazards on a construction site, hearing tests, high risk construction work, SWMS for electrical work, what happens during a WorkSafe inspection, white card renewal, how to write a SWMS for plumbing work, the subcontractor compliance checklist, and working at heights.

They are good articles with specific, searchable titles. The problem is that a venue manager, a transport operator, a care provider or a retail area manager who follows the content trail finds a library that is visibly not for them, on a site that has just told them SafeBase is different in each industry.

This also costs you the thing the articles are for. Those titles are search entry points. Four fifths of the addressable market has no entry point.

The shape of the fix is one anchor article per industry, matched to the regulatory change each page already names, so the research is already done.

| Industry | First articles, from obligations already named on the site |
| --- | --- |
| Hospitality | Standard 3.2.2A and whether your council has put you in category one. The three food safety management tools. Allergen naming after the February 2026 transition. What an environmental health officer asks for |
| Transport | What changed on 1 August 2026 and what it asks of you. General Safety Accreditation and the Safety Management System Standard 2026. What PSOE means for an audit. Chain of responsibility for a small operator |
| Healthcare and aged care | When the reportable incident clock actually starts. Which Quality Standards apply to your registration category. Worker screening renewal and the five-year cycle. Support at Home obligations |
| Retail | Customer aggression as a regulated psychosocial hazard. Remote and isolated work duties for a closing shift. Workplace protection orders by state |

Four articles each takes the library from twelve to twenty-eight and gives every industry page somewhere to send a reader. Keep the dated-check line on every one, since that is what makes them credible.

## Claims to fix, remove or source

| Claim | Where | Problem | Action |
| --- | --- | --- | --- |
| Per-unit rates on three industry pages | Hospitality, retail, healthcare | Contradicts the pricing page by 2 to 3.3 times | Read from the catalogue. Urgent |
| “Stops uncleared workers starting” | Home hero | Unqualified, but blocking starts at Professional. Essential warns | Qualify it in the hero, or move the claim to where the limit is stated |
| “It stops the job before it starts” | Home, Four Things | Same overclaim | Same fix |
| “90·30·7 day alerts” | Home promise block, Essential feature list in all seven segments | Narrower than the product requirement of 180, 90, 30, 14 and 3 | Already Phase 0 and release gate 21 in the build brief |
| “Of twelve Australian WHS platforms in a recent comparison, four publish a price” | Pricing page intro | No dated, linkable source | Source it or remove it. The claim-beside-proof rule is the site’s whole method |
| Essential per-unit rate in retail and hospitality | Pricing page | Quotes a dominated plan: A$1,066 at four stores against A$907 | Already Phase 0 and release gate 22 |
| Trial links carrying raw query parameters | Every trial call to action | Plan and quantity editable in the URL, annual selection lost | Server-validated quote ID |
| “Your data stays in Australia”, “Records are stored onshore” | Home, security page, pricing FAQ | Published residency claim | Verify where the application, backups, logs and AI inference actually run. Live now |
| Sentence case | Every page | Breached systematically, not occasionally | One pass, every page |

One pattern is worth naming. Every one of these except sentence case is a claim that is true of the product being built and not yet true of the product as it ships, or true on one page and not another. The site is running slightly ahead of the build in some places and behind it in others. A single rule fixes most of it: no number and no capability claim is typed into a page, all of it reads from the catalogue and the capability set.

## What to add, ranked

First three are corrections to live claims. The rest are content, and they should follow the build rather than run ahead of it.

**1. Make every industry page read prices from the catalogue.** Today. The site currently quotes two different prices for the same plan.

**2. Qualify the hero claim.** Either say what Essential does, or move “stops uncleared workers starting” to where the Professional limit is already stated. The honest-limits habit is the site’s best asset and the hero is the one place it slips.

**3. Fix the alert ladder, the Essential per-unit rate in retail and hospitality, the unsourced twelve-platforms claim, the trial link parameters, and sentence case.** Already specified in the build brief.

**4. Add the five missing capability sections to the platform page**, in this order: assignment and clearance blocking, contractor and subcontractor management, site attendance and sign-in, plant and equipment, emergency and evacuation. The first is the product’s central mechanic and currently has no home.

**5. Answer psychosocial, or stop raising it.** It appears as an enforceable obligation on six pages with no capability beside it. If the capability is coming, give it a platform section and a line on each industry page. If it is not coming this year, take the obligation out of the what-changed blocks, because raising a problem you do not solve sends the reader to someone who does.

**6. Bring the retail page up to the level of the other four**, led by occupational violence and aggression rather than one line about customer incidents.

**7. Add four resources articles per industry**, from the obligations each page already names.

**8. Give RSA, worker screening and the vehicle-as-workplace their own capabilities** on hospitality, healthcare and transport. Each is a gate on who can work, which is the same mechanic the trades page already sells well.

**9. Split NDIS and home care from residential aged care.** Separate regulator, separate screening regime, separate workforce, and already a separately priced segment.

**10. Build the worker page.** After Phase 2 ships, not before. Section 5 has the shape.

**11. Revisit the compare page** once the worker app exists, because “the one thing none of them do” will have a better answer than it has now.

## What to leave exactly as it is

Worth stating, because a long gap list can read as an instruction to rewrite the site. It is not. Most of what is there is better than the market and should survive every change above.

**The honest limits.** “What SafeBase Does Not Do” on the home page, and the per-page limit on each industry page. The transport one, that SafeBase holds no approved work diary and anyone claiming to replace yours without naming their NHVR approval is worth a second question, is the strongest paragraph on the site. It sells by being the only page in the category that tells the truth about something inconvenient.

**The dated regulatory claims.** Every obligation block carries the date it was last checked against named regulator material. Keep the dates and keep checking them, because an undated claim about the law is worth very little and the site says so itself.

**The compare page.** Naming six competitors and where you lose is rare and it buys trust that no feature table buys.

**The claim-beside-proof method.** Real product screens next to each claim, no stock hi-vis photography, no shields, no handshakes. This is the differentiator identified back in the design work and it is hard for a competitor to copy because it requires the product to actually exist.

**The live-in-an-hour positioning.** Correct for this market, testable, and the one claim nobody credible in Australia is making.

**The published pricing with a quote engine before contact details.** Four of twelve competitors publish a price, if the claim holds up. The approach is right whether or not the sentence survives.

**The specificity of the industry pages that are good.** The A$250,000 and A$350,000 project thresholds, Standard 3.2.2A with the category one distinction, the 1 August 2026 scheme change, the clock starting when the staff member knew. That level of detail is what makes a reader believe the product knows their world. Every gap in this document should be filled to that standard or not filled at all.
