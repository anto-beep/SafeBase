// Marketing copy, verbatim from the SafeBase launch specification (section 22).
export const INDUSTRY_NAV = [
  { slug: "trades", name: "Trades and Construction" },
  { slug: "hospitality", name: "Hospitality" },
  { slug: "transport", name: "Transport and Logistics" },
  { slug: "healthcare", name: "Healthcare and Aged Care" },
  { slug: "retail", name: "Retail" },
];

export const PLATFORM_NAV = [
  { group: "Daily work", items: [
    { label: "Documents and SWMS", to: "/platform#documents" },
    { label: "Credentials and expiry", to: "/platform#credentials" },
    { label: "Incidents and regulators", to: "/platform#incidents" },
    { label: "Risk register", to: "/platform#risk" },
    { label: "Inspections", to: "/platform#inspections" },
  ] },
  { group: "Governance", items: [
    { label: "Analytics", to: "/platform#analytics" },
    { label: "Regulator pipelines", to: "/platform#regulators" },
    { label: "Academy", to: "/products/academy" },
    { label: "API and webhooks", to: "/integrations" },
  ] },
];

export const HOME = {
  eyebrow: "WHS and compliance software, built in Australia",
  h1: "Be ready before they ask.",
  lede: "Someone will ask you to produce evidence. A builder before the next job. A council officer at the back door. An assessor, an insurer, a head contractor. SafeBase keeps that evidence current and finds the gaps while you still have time to close them.",
  reassurance: "No credit card. Set up in under two minutes. Your data stays in Australia.",
  chooserTitle: "Start with your industry",
  chooserLede: "What you have to prove is different in each one, so SafeBase is different in each one.",
  chooser: [
    { slug: "trades", name: "Trades and Construction", line: "Tickets, SWMS and site inductions. Know who can start tomorrow." },
    { slug: "hospitality", name: "Hospitality", line: "Temperatures, allergens and supervisor cover. Be ready for the council." },
    { slug: "transport", name: "Transport and Logistics", line: "Fatigue, defects and chain of responsibility. Accredit under HVA." },
    { slug: "healthcare", name: "Healthcare and Aged Care", line: "Registrations, screening and reportable incidents. Never miss a clock." },
    { slug: "retail", name: "Retail", line: "Casual inductions, lone workers and customer incidents. Cover every closing shift." },
  ],
  momentsTitle: "The moment it matters is never convenient",
  moments: [
    { when: "6:40pm, Thursday.", text: "The builder wants proof your crew is cleared for tomorrow. Two of them are not, and you find out now rather than at the gate.", record: "clearance" },
    { when: "Monday, mid service.", text: "The cool room ran at 8 degrees overnight. The reading, the discard, the corrective action and who signed it are one record, not four conversations.", record: "temperature" },
    { when: "11pm, night shift.", text: "A carer reports an incident. The clock started when she became aware of it, not when you read the email in the morning. SafeBase knows the difference.", record: "clock" },
  ],
  fourTitle: "Four things, done properly",
  four: [
    { title: "It writes the documents.", text: "SWMS, food safety programs, chain of responsibility plans, quality self assessments, lone worker procedures. Generated for your business, your state and your site, then yours to edit and sign. Not a template pack you fill in yourself.", record: "document" },
    { title: "It watches every expiry.", text: "Every licence, ticket, registration, certificate and insurance your people and your business hold. Alerts at 180, 90, 30, 14 and 3 days, to the person who can actually renew it. The long end exists because registrations and screening checks on multi-year cycles cannot be renewed inside a month.", record: "expiry" },
    { title: "It stops the job before it starts, on Professional.", text: "Roster someone whose ticket lapsed and SafeBase refuses the assignment when you make it, on Professional and Enterprise. Essential warns you instead. Most systems tell you afterwards, in a report nobody opens.", record: "block" },
    { title: "It runs the regulator clocks.", text: "A reportable incident starts a countdown against the real statutory deadline, with the draft started and the right person assigned. The clock runs from first awareness, which is the legal test and the part providers get wrong.", record: "clock" },
  ],
  payingTitle: "What you are actually paying for",
  payingLede: "There is cheaper software in this market. Here is what it does not do.",
  paying: [
    { title: "It arrives configured.", text: "Your risk register, credential types, document templates and regulator pipelines are loaded for your industry on day one. A form builder makes you construct all of that yourself, which is the work you were trying to avoid." },
    { title: "Your subcontractors maintain themselves.", text: "Invite the business, not the person. They add their own people, upload their own insurances and keep them current. Their expiries appear on your dashboard without you sending a single chasing email." },
    { title: "Nobody approves their own work.", text: "The person who closes a corrective action cannot sign it off. The scheduler who allocates a run cannot clear a fatigue breach. Separation is on by default, because that is the first thing an auditor tests." },
    { title: "The API is on every plan.", text: "Including the cheapest one. Growing should not cost you your integrations." },
  ],
  limitTitle: "What SafeBase does not do",
  limit: "It does not give you legal advice, and it does not replace your regulator or your own adviser. Our Academy modules build awareness and are not nationally recognised training. We do not hold an approved electronic work diary, so in transport we work alongside the diary you already run rather than replacing it. If any of that is a problem for you, better to know now than in month three.",
  pricingTitle: "Priced the way your industry already budgets",
  pricingLede: "Per site, per venue, per store, per driver, per bed, per participant. A base that includes a quantity, then a published rate above it, so you can work out your own bill before you talk to anyone.",
  closeTitle: "Try it on a real job",
  close: "Fourteen days, every feature, no credit card. Bring one real thing: your next subcontractor, one shift of fridge readings, one vehicle defect, one de-identified case. If it does not hold up against the real thing, it will not hold up in an audit.",
  closeNote: "When the trial ends your account stays open and readable. Nothing is deleted and you can export everything at any time.",
  founding: "Founding customers: twenty five Australian businesses, five per industry, at half price for twenty four months in exchange for a written case study.",
};

const IMG = "https://static.prod-images.emergentagent.com/jobs/659c908f-1335-49c4-b758-9667bc1b32d0/images/";
export const PHOTOS = {
  trades: { src: `${IMG}89a0a49765757201a644d6849af1dc80c1e3231a45273a2e7ecbf20da1aaea58.jpeg`, alt: "A carpenter measuring timber on sawhorses beside a house frame on a suburban building site" },
  hospitality: { src: `${IMG}b498301fbf7e4211f43eea8dec65d9896f1f7fa271b2a5c17a7719f2ea886c5c.jpeg`, alt: "Chefs plating food in a commercial kitchen during service, with the cool room door behind them" },
  transport: { src: `${IMG}ac7ecd6ae26084eaa8994701b788b5636b251663bab38acec29ab1c2b3065599.jpeg`, alt: "A driver doing a walk around pre start check on a prime mover in a depot yard at dawn" },
  healthcare: { src: `${IMG}050e17135a985e334e29688a3006936e7b82db93a2de95b718b84d9db5913d25.jpeg`, alt: "A carer walking with a resident using a walker down an aged care corridor in the evening" },
  retail: { src: `${IMG}5061c5bd428f6ba63dff3114954f59767980cbdf85c5aea6837333f645324ef0.jpeg`, alt: "One staff member closing the registers in a grocery store at night" },
};

export const PROOF = [
  { icon: "BellRinging", tone: "#fbbf24", big: "180 to 3", unit: "day alerts", title: "No Expired Tickets on Site", label: "Warnings at 180, 90, 30, 14 and 3 days, because registrations and screening checks on multi-year cycles cannot be renewed inside a month. On Professional an expired worker is blocked from the roster.", cta: "See Credentials", to: "/platform" },
  { icon: "Gift", tone: "#34d399", big: "14", unit: "days free", title: "Every Feature, No Card", label: "Try the full platform with your own records. If you leave, your records stay readable and exportable.", cta: "Start 14 Day Free Trial", to: "/register" },
  { icon: "Calculator", tone: "#60a5fa", big: "2", unit: "minutes", title: "Your Price, Before Any Call", label: "Build your own quote from published prices for your industry and team size. No sales email first.", cta: "Build a Quote", to: "/pricing" },
  { icon: "ShieldCheck", tone: "#f472b6", big: "AU", unit: "hosted", title: "Your Data Stays in Australia", label: "Records are stored onshore, with a full export available at any time on every plan.", cta: "How We Protect Data", to: "/security" },
];
