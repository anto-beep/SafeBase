import { LADDER } from "@/lib/pricing";
// Card content per tier. Max eight inclusions, two subheadings, one honest limit.
export const TIER_COPY = {
  essential: {
    who: "For a single business getting its records in order",
    outcome: "Every credential, document and incident in one place, with alerts before anything lapses.",
    groups: [
      ["Records", ["Industry document generation", `Credential tracking with ${LADDER.text} day alerts`, "Incident and hazard register"]],
      ["Daily work", ["Risk register loaded for your industry", "Mobile app for workers", "API access"]],
    ],
    limit: "Warns on a non compliant assignment rather than blocking it, and does not run regulator clocks.",
  },
  professional: {
    who: "For operators running several sites, venues or crews",
    outcome: "Stops the wrong person starting and keeps every regulator deadline in front of the right person.",
    groups: [
      ["Everything in Essential, plus", ["Assignment blocking on lapsed credentials", "Regulator pipelines with live clocks", "Contractor self registration portal"]],
      ["Governance", ["Separation of duties on sign off", "Saved reports as dashboard widgets", "Multi site rollups"]],
    ],
    newKeys: ["Assignment blocking on lapsed credentials", "Regulator pipelines with live clocks", "Contractor self registration portal", "Separation of duties on sign off"],
    limit: "No board packs and no single sign on.",
  },
  enterprise: {
    who: "For larger operators with a board and a safety team",
    outcome: "Board ready reporting and controlled access for a safety team that answers to directors.",
    groups: [
      ["Everything in Professional, plus", ["Board packs", "Single sign on", "Custom dashboards and measures"]],
      ["Control", ["Unlimited sites", "Priority support", "Audit log export"]],
    ],
    newKeys: ["Board packs", "Single sign on", "Custom dashboards and measures"],
    limit: "One business, with every location on one plan.",
  },
};
