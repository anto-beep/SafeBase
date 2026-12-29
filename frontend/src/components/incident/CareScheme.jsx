import { useEffect, useState } from "react";
import { FirstAid, Heartbeat, HardHat } from "@phosphor-icons/react";
import api from "@/lib/api";
import { DateTimeInput } from "@/components/DateTimeInput";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const CARE_INDUSTRIES = ["healthcare", "agedcare", "aged_care", "ndis", "allied"];

const SCHEMES = [
  { v: "whs", label: "Workplace Incident", desc: "An injury, hazard or near miss affecting staff or visitors (WHS).", icon: HardHat },
  { v: "sirs", label: "SIRS Incident", desc: "Serious incident involving an aged care resident or client.", icon: Heartbeat },
  { v: "ndis", label: "NDIS Reportable Incident", desc: "Reportable incident involving an NDIS participant.", icon: FirstAid },
];
const SIRS_TYPES = [["unreasonable_use_of_force", "Unreasonable use of force"], ["unlawful_sexual_contact", "Unlawful sexual contact or inappropriate sexual conduct"],
  ["psychological_abuse", "Psychological or emotional abuse"], ["unexpected_death", "Unexpected death"], ["theft_financial_coercion", "Stealing or financial coercion by a staff member"],
  ["neglect_with_serious_harm", "Neglect"], ["inappropriate_restraint", "Inappropriate use of restrictive practices"], ["unexplained_absence", "Unexplained absence from care"]];
const NDIS_TYPES = [["death", "Death of a participant"], ["serious_injury", "Serious injury of a participant"], ["abuse_neglect", "Abuse or neglect of a participant"],
  ["unlawful_sexual_contact", "Unlawful sexual or physical contact with, or assault of, a participant"], ["sexual_misconduct", "Sexual misconduct towards a participant"],
  ["unauthorised_restraint", "Unauthorised use of a restrictive practice"]];

export const schemeGaps = (sub) => {
  const blank = (v) => !String(v ?? "").trim();
  if (sub.report_scheme === "sirs") return [[blank(sub.sirs_category), "SIRS incident type"], [blank(sub.sirs_priority), "SIRS priority"], [blank(sub.became_aware_at), "When you became aware"]].filter(([c]) => c).map(([, l]) => l);
  if (sub.report_scheme === "ndis") return [[blank(sub.ndis_category), "NDIS reportable incident type"], [blank(sub.became_aware_at), "When you became aware"]].filter(([c]) => c).map(([, l]) => l);
  return [];
};

const sel = "mt-2 h-11 w-full px-3 rounded-md border border-border-strong bg-surface text-[15px]";

function Choice({ on, onClick, children, testid }) {
  return <button type="button" onClick={onClick} aria-pressed={on} data-testid={testid}
    className={`text-left rounded-xl border-2 p-4 transition-colors ${on ? "border-brand bg-brand-50" : "border-border-subtle hover:border-brand-300"}`}>{children}</button>;
}

// Care industries: choose the reporting scheme and capture what that scheme needs.
export default function CareScheme({ sub, patch }) {
  const [assets, setAssets] = useState({ assets: [], types: [] });
  useEffect(() => { api.get("/assets").then((r) => setAssets(r.data)).catch(() => {}); }, []);
  const s = sub.report_scheme || "whs";
  return (
    <section className="space-y-5 rounded-2xl border border-border-subtle bg-surface p-5 md:p-6" data-testid="care-scheme">
      <div><h2 className="font-display text-2xl font-semibold">What Are You Reporting? <span className="req-tag">Required</span></h2>
        <p className="text-[15px] text-ink-secondary mt-1">Your report goes to your Team Leader and the incident reviewers for your site, such as the Registered Nurse on shift.</p></div>
      <div className="grid md:grid-cols-3 gap-3">
        {SCHEMES.map(({ v, label, desc, icon: Icon }) => (
          <Choice key={v} on={s === v} onClick={() => patch("report_scheme", v)} testid={`scheme-${v}`}>
            <Icon size={26} weight="duotone" className="text-brand-700" aria-hidden="true" />
            <span className="block mt-2 font-semibold text-[16px]">{label}</span><span className="block text-[14px] text-ink-secondary">{desc}</span>
          </Choice>
        ))}
      </div>
      {s === "sirs" && (
        <div className="grid md:grid-cols-2 gap-4" data-testid="sirs-fields">
          <div className="md:col-span-2"><Label className="text-[15px] font-semibold">SIRS Incident Type <span className="req-tag">Required</span></Label>
            <select className={sel} value={sub.sirs_category || ""} onChange={(e) => patch("sirs_category", e.target.value)} data-testid="f-sirs-category"><option value="">Choose the incident type</option>{SIRS_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <div className="md:col-span-2"><Label className="text-[15px] font-semibold">Priority <span className="req-tag">Required</span></Label>
            <div className="grid md:grid-cols-2 gap-3 mt-2">
              <Choice on={sub.sirs_priority === "1"} onClick={() => patch("sirs_priority", "1")} testid="f-sirs-p1"><span className="block font-semibold">Priority 1 · report within 24 hours</span><span className="block text-[14px] text-ink-secondary">It caused, or could have caused, harm needing medical or psychological treatment, there are grounds to call police, it is unlawful sexual contact or an unexpected death.</span></Choice>
              <Choice on={sub.sirs_priority === "2"} onClick={() => patch("sirs_priority", "2")} testid="f-sirs-p2"><span className="block font-semibold">Priority 2 · report within 30 days</span><span className="block text-[14px] text-ink-secondary">Any other reportable incident that does not meet Priority 1.</span></Choice>
            </div></div>
          <div><Label className="text-[15px] font-semibold">Resident or Client Initials</Label><Input className="mt-2 h-11" value={sub.consumer_initials || ""} onChange={(e) => patch("consumer_initials", e.target.value)} data-testid="f-consumer-initials" /></div>
          <div><Label className="text-[15px] font-semibold">When You Became Aware <span className="req-tag">Required</span></Label><div className="mt-2"><DateTimeInput value={sub.became_aware_at || ""} onChange={(e) => patch("became_aware_at", e.target.value)} data-testid="f-became-aware" /></div>
            <p className="text-[13px] text-ink-secondary mt-1">The reporting clock starts from this time.</p></div>
        </div>
      )}
      {s === "ndis" && (
        <div className="grid md:grid-cols-2 gap-4" data-testid="ndis-fields">
          <div className="md:col-span-2"><Label className="text-[15px] font-semibold">Reportable Incident Type <span className="req-tag">Required</span></Label>
            <select className={sel} value={sub.ndis_category || ""} onChange={(e) => patch("ndis_category", e.target.value)} data-testid="f-ndis-category"><option value="">Choose the incident type</option>{NDIS_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <div><Label className="text-[15px] font-semibold">Participant Initials</Label><Input className="mt-2 h-11" value={sub.participant_initials || ""} onChange={(e) => patch("participant_initials", e.target.value)} data-testid="f-participant-initials" /></div>
          <div><Label className="text-[15px] font-semibold">When You Became Aware <span className="req-tag">Required</span></Label><div className="mt-2"><DateTimeInput value={sub.became_aware_at || ""} onChange={(e) => patch("became_aware_at", e.target.value)} data-testid="f-became-aware" /></div>
            <p className="text-[13px] text-ink-secondary mt-1">Notify the NDIS Commission within 24 hours, with a final report within 5 business days.</p></div>
        </div>
      )}
      <div><Label className="text-[15px] font-semibold">Equipment Involved</Label>
        <select className={sel} value={sub.equipment || ""} onChange={(e) => patch("equipment", e.target.value)} data-testid="f-equipment">
          <option value="">No equipment involved</option>
          {assets.assets.length > 0 && <optgroup label="Your equipment">{assets.assets.map((a) => <option key={a.asset_id} value={`${a.name} (${a.asset_number})`}>{a.name} · {a.asset_type}</option>)}</optgroup>}
          <optgroup label="Equipment type">{assets.types.map((t) => <option key={t} value={t}>{t}</option>)}</optgroup>
        </select></div>
    </section>
  );
}
