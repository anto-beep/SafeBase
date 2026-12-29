import { LADDER } from "@/lib/pricing";
// Card content per tier. Max eight inclusions, two subheadings, one honest limit.
export const TIER_COPY = {
  essential: {
    who: "For a single business getting its records in order",
    outcome: "Keep day-to-day safety records in order.",
    groups: [
      ["Records", ["Industry document generation", `Credential tracking with ${LADDER.text} day alerts`, "Incident and hazard register"]],
      ["Daily work", ["Risk register loaded for your industry", "Mobile app for workers", "API access"]],
    ],
    limit: "Warns about a missing or expired credential rather than blocking the assignment. Includes the initial notifiable-incident check, without regulator workflows or live countdowns.",
  },
  professional: {
    who: "For operators running several sites, venues or crews",
    outcome: "Control assignments and stay on top of reporting.",
    groups: [
      ["Everything in Essential, plus", ["Assignment blocking on lapsed credentials", "Regulator pipelines with live clocks", "Contractor self registration portal"]],
      ["Governance", ["Separation of duties on sign off", "Saved reports as dashboard widgets", "Multi site rollups"]],
    ],
    newKeys: ["Assignment blocking on lapsed credentials", "Regulator pipelines with live clocks", "Contractor self registration portal", "Separation of duties on sign off"],
    limit: "No board packs, custom dashboards or audit log export.",
  },
  enterprise: {
    who: "For larger operators with a board and a safety team",
    outcome: "Give leaders a business-wide view. Worker quantities and other industry pricing units still apply.",
    groups: [
      ["Everything in Professional, plus", ["Board packs", "Custom dashboards and measures", "Audit log export"]],
      ["Control", ["Unlimited construction sites", "Priority support"]],
    ],
    newKeys: ["Board packs", "Custom dashboards and measures"],
    limit: "One business, with every location on one plan.",
  },
};
