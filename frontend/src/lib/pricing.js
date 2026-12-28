// Single pricing model. Every card, badge and crossover line reads from here.
// A$ excluding GST. Annual is ten times monthly.
const plans = (rows) => ["essential", "professional", "enterprise"].map((key, i) => ({ key, name: key[0].toUpperCase() + key.slice(1), base: rows[i][0], incl: rows[i][1], rate: rows[i][2] }));

const seg = (label, unit, units, article, rows, extra = {}) => {
  const tiers = plans(rows);
  return { label, unit, units, article, tiers, minTier: "essential", cap: tiers[2].incl * 10, ...extra };
};

export const SEGMENTS = {
  trades: seg("Trades and Construction", "worker", "workers", "a", [[199, 10, 12], [549, 40, 9], [1199, 120, 7]], { secondary: { unit: "site", units: "sites" } }),
  retail: seg("Retail", "store", "stores", "a", [[169, 1, 299], [389, 2, 259], [1290, 6, 199]], { singleLocation: true }),
  hospitality: seg("Hospitality", "venue", "venues", "a", [[229, 1, 449], [479, 2, 369], [1590, 6, 329]], { singleLocation: true }),
  transport: seg("Transport and Logistics", "active driver", "active drivers", "an", [[279, 5, 39], [549, 12, 36], [1299, 30, 32]]),
  aged_care: seg("Residential Aged Care", "in-service bed", "in-service beds", "an", [[549, 40, 39], [899, 50, 29], [2190, 100, 24]]),
  ndis: seg("NDIS and Home Care", "active participant", "active participants", "an", [[329, 15, 16], [749, 50, 12], [1799, 150, 9.5]]),
  allied: seg("Allied Health", "clinician", "clinicians", "a", [[259, 10, 19], [579, 40, 15], [1299, 100, 11]]),
};
// Trades sites: Essential one site only, Professional five then A$59 each, Enterprise unlimited.
Object.assign(SEGMENTS.trades.tiers[0], { inclSites: 1, siteRate: null });
Object.assign(SEGMENTS.trades.tiers[1], { inclSites: 5, siteRate: 59 });
Object.assign(SEGMENTS.trades.tiers[2], { inclSites: Infinity, siteRate: 0 });

export const TIER_ORDER = ["essential", "professional", "enterprise"];
// The credential alert ladder lives in the catalogue; this copy matches it until /api/catalogue loads.
export const LADDER = { days: [180, 90, 30, 14, 3], text: "180, 90, 30, 14 and 3" };
export const isSingleLocation = (s, t) => s.singleLocation && t.key === "essential";
export const nextTierPointer = (s) => `More than one location? Professional from ${money(s.tiers[1].base)}`;

// The live catalogue (GET /api/catalogue) overwrites the figures above, so a rate change never needs a code change.
export async function loadCatalogue(baseUrl) {
  try {
    const r = await fetch(`${baseUrl}/api/catalogue`);
    const c = await r.json();
    if (c.credential_ladder) Object.assign(LADDER, { days: c.credential_ladder, text: c.credential_ladder_text });
    Object.entries(c.segments || {}).forEach(([k, v]) => {
      const s = SEGMENTS[k];
      if (!s) return;
      s.tiers.forEach((t) => { const x = v.tiers[t.key]; if (x) Object.assign(t, { base: x.base_cents / 100, incl: x.included, rate: x.rate_cents / 100 }); });
      s.catalogueVersion = c.version;
      s.singleLocation = (c.single_location_segments || []).includes(k);
      s.crossovers = v.crossovers;
    });
  } catch (e) { /* keep the bundled figures, which match the current catalogue version */ }
}
// Industry pages never type a price: {segment.tier.field} tokens read the live catalogue. tier e|p|x, field base|incl|rate.
export const fillPrices = (text) => String(text || "").replace(/\{(\w+)\.([epx])\.(base|incl|rate)\}/g, (m, seg, t, f) => {
  const tier = SEGMENTS[seg]?.tiers[{ e: 0, p: 1, x: 2 }[t]];
  if (!tier) return m;
  return f === "incl" ? String(tier.incl) : money(f === "base" ? tier.base : tier.rate);
});
export const INDUSTRY_SEGMENT = { trades: "trades", hospitality: "hospitality", transport: "transport", healthcare: "aged_care", retail: "retail" };
export const SCAN_CEILING = 10000;

export const money = (n) => `A$${Number(n).toLocaleString("en-AU", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const unitWord = (s, n) => (n === 1 ? s.unit : s.units);
export const clampQty = (v) => Math.max(1, parseInt(v || "1", 10) || 1);

export function includesLine(s, t) {
  if (isSingleLocation(s, t)) return `one ${s.unit} only`;
  const per = `${money(t.rate)} ${s.article} ${s.unit}`;
  if (!s.secondary) return `includes ${t.incl} ${unitWord(s, t.incl)}, then ${per}`;
  const sites = Number.isFinite(t.inclSites) ? `${t.inclSites} ${t.inclSites === 1 ? "site" : "sites"}` : "unlimited sites";
  return `includes ${t.incl} ${unitWord(s, t.incl)} and ${sites}, then ${per}${t.siteRate ? ` and ${money(t.siteRate)} a site` : ""}`;
}

export function priceFor(segmentKey, tierKey, qty, sites = 1) {
  const s = SEGMENTS[segmentKey];
  const t = s.tiers.find((x) => x.key === tierKey);
  if (isSingleLocation(s, t) && qty > 1) return { eligible: false, singleLocation: true, monthly: null, annual: null, arithmetic: "" };
  const extra = Math.max(0, (qty || 0) - t.incl);
  let monthly = t.base + extra * t.rate;
  const parts = [`${money(t.base)} base`];
  if (extra) parts.push(`${extra} extra ${unitWord(s, extra)} at ${money(t.rate)}`);
  let siteBlocked = false;
  if (s.secondary && Number.isFinite(t.inclSites)) {
    const extraSites = Math.max(0, (sites || 1) - t.inclSites);
    if (extraSites && !t.siteRate) siteBlocked = true;
    else if (extraSites) { monthly += extraSites * t.siteRate; parts.push(`${extraSites} extra ${extraSites === 1 ? "site" : "sites"} at ${money(t.siteRate)}`); }
  }
  if (siteBlocked) return { eligible: false, siteBlocked: true, monthly: null, annual: null, arithmetic: "" };
  return { eligible: true, siteBlocked: false, monthly, annual: monthly * 10, arithmetic: parts.join(" plus ") };
}

export function bestValue(segmentKey, qty, sites = 1) {
  const s = SEGMENTS[segmentKey];
  const min = TIER_ORDER.indexOf(s.minTier);
  let best = null;
  s.tiers.forEach((t, i) => {
    if (i < min) return;
    const p = priceFor(segmentKey, t.key, qty, sites);
    if (p.eligible && (!best || p.monthly < best.monthly)) best = { key: t.key, monthly: p.monthly };
  });
  return best?.key || null;
}

const tierName = (s, k) => s.tiers.find((t) => t.key === k).name;

// One short line per card, derived from the same price function as the cards.
export function crossoverLine(segmentKey, tierKey, qty, sites, annual) {
  const s = SEGMENTS[segmentKey];
  const top = Math.min(SCAN_CEILING, s.cap);
  const badged = bestValue(segmentKey, qty, sites);
  const mine = priceFor(segmentKey, tierKey, qty, sites);
  if (!mine.eligible) return `This plan does not cover ${sites} sites`;
  if (tierKey === badged) {
    for (let q = qty + 1; q <= top; q += 1) if (bestValue(segmentKey, q, sites) !== tierKey) return `Best value up to ${q - 1} ${unitWord(s, q - 1)}`;
    return "Best value at any size on this page";
  }
  const minIdx = TIER_ORDER.indexOf(s.minTier);
  if (TIER_ORDER.indexOf(tierKey) >= minIdx) {
    for (let q = qty + 1; q <= top; q += 1) {
      if (bestValue(segmentKey, q, sites) === tierKey) return `Cheaper than ${tierName(s, bestValue(segmentKey, q - 1, sites))} from ${q} ${unitWord(s, q)}`;
    }
  }
  const period = annual ? "a year" : "a month";
  const mult = annual ? 10 : 1;
  const at = `at ${qty} ${unitWord(s, qty)}`;
  const myIdx = TIER_ORDER.indexOf(tierKey);
  const cheaperHigher = s.tiers
    .filter((t, i) => i > myIdx)
    .map((t) => ({ t, p: priceFor(segmentKey, t.key, qty, sites) }))
    .filter((x) => x.p.eligible && x.p.monthly < mine.monthly)
    .sort((a, b) => a.p.monthly - b.p.monthly)[0];
  if (cheaperHigher) return `Costs ${money((mine.monthly - cheaperHigher.p.monthly) * mult)} ${period} more than ${cheaperHigher.t.name} ${at}, with fewer features`;
  if (!badged) return "";
  const diff = mine.monthly - priceFor(segmentKey, badged, qty, sites).monthly;
  if (diff < 0) return `Costs ${money(-diff * mult)} ${period} less than ${tierName(s, badged)} ${at}, but does not run the regulator clocks this industry needs`;
  return `Costs ${money(diff * mult)} ${period} more than ${tierName(s, badged)} ${at}`;
}

// Kept for the quote panel: needs override price where a feature is required.
export function recommendTier(segmentKey, qty, sites, needs = {}) {
  if (needs.portfolio || qty > SEGMENTS[segmentKey].cap) return "network";
  if (needs.boardPacks || needs.sso) return "enterprise";
  const best = bestValue(segmentKey, qty, sites);
  if ((needs.blocking || needs.regulatorClocks) && best === "essential") return "professional";
  return best || "enterprise";
}
