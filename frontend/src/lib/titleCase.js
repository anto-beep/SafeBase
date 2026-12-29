const SMALL = new Set(["a", "an", "and", "as", "at", "but", "by", "for", "from", "in", "into", "nor", "of", "on", "or", "per", "the", "to", "via", "vs", "with"]);
const INDUSTRY_NAMES = {
  "trades and construction": "Trades and Construction",
  "trades & construction": "Trades and Construction",
  hospitality: "Hospitality",
  "transport and logistics": "Transport and Logistics",
  "transport & logistics": "Transport and Logistics",
  "healthcare and aged care": "Healthcare and Aged Care",
  "healthcare & aged care": "Healthcare and Aged Care",
  retail: "Retail",
  "residential aged care": "Residential Aged Care",
  "aged care": "Aged Care",
  "ndis and home care": "NDIS and Home Care",
  "allied health": "Allied Health",
};

// App headings and labels: Title Case with small words kept lower case.
export function titleCase(text) {
  if (typeof text !== "string") return text;
  const known = INDUSTRY_NAMES[text.trim().toLowerCase()];
  if (known) return known;
  const parts = text.split(/(\s+)/);
  return parts.map((w, i) => {
    if (/^\s+$/.test(w) || !w) return w;
    if (/[A-Z].*[A-Z]/.test(w) || w.includes("@")) return w;
    if (/\d/.test(w)) return w.replace(/-([a-z])/g, (_, c) => `-${c.toUpperCase()}`);
    // A small word straight after a colon or dash starts a new phrase: "Standard 1: The Person".
    const afterBreak = i >= 2 && /[:\u2013\u2014-]$/.test(parts[i - 2]);
    if (i > 0 && !afterBreak && SMALL.has(w.toLowerCase())) return w.toLowerCase();
    return w.replace(/^([("'“]?)([a-z])/, (_, p, c) => p + c.toUpperCase()).replace(/-([a-z])/g, (_, c) => `-${c.toUpperCase()}`);
  }).join("");
}

// Public website: sentence case as written in source; only industry names are capitalised.
export function siteCase(text) {
  if (typeof text !== "string") return text;
  return INDUSTRY_NAMES[text.trim().toLowerCase()] || text;
}
