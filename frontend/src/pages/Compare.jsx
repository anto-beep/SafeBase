import { Link } from "react-router-dom";
import ContentPage from "@/components/site/ContentPage";

const OTHERS = [
  ["Mitti, formerly SafetyCulture", [
    "Genuinely the best inspection and checklist app in the market. Australian, fast to roll out, a huge template library and a free tier.",
    "Buy it instead of us if your work is mostly inspections, audits and checklists, especially across a big network of stores or sites.",
    "We are the better choice when what you need is your specific Australian regulatory obligations, industry by industry: SWMS, credentials, regulator clocks and evidence packs, rather than checklists you build yourself.",
  ]],
  ["HSI Donesafe", [
    "A deep, highly configurable enterprise platform with a long track record and a professional services team to set it up for you.",
    "Buy it instead of us if you have a safety team, a budget for implementation and requirements across many modules that need tailoring.",
    "We are the better choice when you want the system working today rather than after a six-week implementation, and you would rather not pay for configuration.",
  ]],
  ["myosh", [
    "A broad, mature platform with a large module set and twenty years of refinement.",
    "Buy it instead of us if you need its breadth and have the people to configure and run it.",
    "We are the better choice for a small or mid-sized business that wants the industry obligations loaded on day one, with nobody to configure anything.",
  ]],
  ["Safety Champion", [
    "Australian owned, simple to use, and it has a genuine free tier.",
    "Buy it instead of us if you want something free to start with and your obligations are general rather than industry specific.",
    "We are the better choice when your industry has its own registers, clocks and evidence to produce, and you want those already set up.",
  ]],
  ["ecoPortal", [
    "Strong reporting, flexible forms and well-designed dashboards, aimed at larger organisations.",
    "Buy it instead of us if you are an enterprise with a dedicated safety function and want to design your own workflows.",
    "We are the better choice when you want opinionated industry defaults and published prices rather than a configuration project.",
  ]],
  ["HazardCo", [
    "Cheaper for a sole trader, and it includes phone access to a safety adviser, which we do not.",
    "Buy it instead of us if you are a sole trader who mostly wants advice on the phone.",
    "We are the better choice when you run a crew and need tickets, SWMS and subcontractor proof working together.",
  ]],
  ["Spreadsheets and a shared drive", [
    "The real incumbent. Free, familiar and flexible.",
    "Keep them if nobody has ever asked you for proof at short notice and you could produce it within two minutes if they did.",
    "We are the better choice the first time a builder, a council officer, an auditor or an insurer asks for a pack, and the person who kept the spreadsheet is on leave.",
  ]],
];

export default function Compare() {
  return (
    <ContentPage testid="compare-page" eyebrow="How SafeBase compares" title="How we compare, including where we lose."
      lede="Every comparison page on the internet is written by the company that wins it. This one names where the others are better, because you are going to find out anyway and it is cheaper for both of us if you find out now."
      blocks={[
        ...OTHERS.map(([title, text]) => ({ title, text })),
        { title: "What none of them do", text: ["None of them record presence separately from clearance, so a blocked worker can vanish from the evacuation list. None let a worker with no email sign in on a site device with their own PIN, carry a portable passport between employers, or work offline and sync later. None show how each credential was verified, and none hold location features off until the statutory surveillance notice has run. SafeBase does all five.", "Every platform in that list is configured for you, by someone, over weeks, usually for a fee. Their customers say so in their own reviews, where waiting on the vendor to change a register is the most common complaint in the category. We built SafeBase so that there is nothing to wait for. If that turns out not to be true for you, the trial will show it inside an hour and you will have lost an hour."] },
      ]}
      aside={<div className="sticky top-24 rounded-xl bg-brand-900 text-ink-inverse p-6"><p className="font-semibold text-[17px]">Test the claim</p><p className="mt-2 text-[15px] text-brand-100">Fourteen days, every feature, no credit card.</p><Link to="/register" className="mt-4 inline-flex items-center h-11 px-5 rounded-md bg-surface text-brand-800 text-[15px] font-semibold" data-testid="compare-start-trial">Start 14 day trial</Link></div>} />
  );
}
