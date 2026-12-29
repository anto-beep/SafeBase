/**
 * HealthcareCareQuality, main healthcare operations page.
 * Clinical white + teal + soft green.
 * Tabs: AHPRA, Worker Screening, SIRS, NDIS, ACQSC evidence, Care minutes.
 */
import { useEffect, useState } from "react";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { PremiumTabsList, SummaryTile, panel } from "../_shared/PremiumTabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import api from "@/lib/api";
import { fmtDate } from "@/lib/notify";
import { toast } from "sonner";
import { Clock, FirstAid, IdentificationBadge, ShieldCheck, Stethoscope, UsersThree } from "@phosphor-icons/react";

const TABS = [
  ["ahpra", "AHPRA", "Clinician registrations", Stethoscope],
  ["screening", "Worker Screening", "Clearances and expiry", IdentificationBadge],
  ["sirs", "SIRS", "Serious incident clocks", FirstAid],
  ["ndis", "NDIS", "Reportable incidents", UsersThree],
  ["acqsc", "ACQSC 8", "Standards evidence", ShieldCheck],
  ["care-min", "Care Minutes", "Daily care time", Clock],
];
import { IndustryListTab, StatChip, pill } from "../_shared/IndustryListTab";

const BG = "var(--surface-sunken)";
const TEAL = "var(--brand)";
const GREEN = "var(--success)";
const AMBER = "var(--accent-amber)";
const RED = "var(--danger)";

function expiryCell(r) {
  if (r._expired) return pill("EXPIRED", RED);
  if (r._expiring_soon) return pill(`${r._days_to_expiry}d`, AMBER);
  if (typeof r._days_to_expiry === "number") return pill(`${r._days_to_expiry}d`, GREEN);
  return "—";
}

function CareSummary() {
  const [d, setD] = useState({});
  useEffect(() => {
    const get = (u) => api.get(u).then((r) => r.data).catch(() => null);
    Promise.all(["/healthcare/ahpra-register", "/healthcare/worker-screening", "/healthcare/sirs-incidents", "/healthcare/ndis-reportable", "/healthcare/acqsc-evidence"].map(get))
      .then(([ah, sc, si, nd, ev]) => {
        const expired = (x) => x ? x.rows.filter((r) => r._expired).length : null;
        const open = (x) => x ? x.rows.filter((r) => r.status !== "submitted").length : 0;
        setD({
          expired: ah || sc ? (expired(ah) || 0) + (expired(sc) || 0) : null,
          clocks: si || nd ? open(si) + open(nd) : null,
          missing: ev ? Object.values(ev.coverage || {}).filter((n) => !n).length : null,
        });
      });
  }, []);
  return (
    <div className="grid sm:grid-cols-3 gap-4 mb-6" data-testid="hc-summary">
      <SummaryTile label="Expired Registrations and Clearances" value={d.expired} note="AHPRA and worker screening" tone={d.expired ? RED : GREEN} testid="hc-summary-expired" />
      <SummaryTile label="Open Reporting Clocks" value={d.clocks} note="SIRS and NDIS not yet submitted" tone={d.clocks ? AMBER : GREEN} testid="hc-summary-clocks" />
      <SummaryTile label="Standards Missing Evidence" value={d.missing} note="Of the 8 Quality Standards" tone={d.missing ? AMBER : GREEN} testid="hc-summary-missing" />
    </div>
  );
}

export default function HealthcareCareQuality() {
  return (
    <div className="min-h-screen p-4 md:p-8" style={{ background: BG }} data-testid="hc-care-quality-page">
      <CareSummary />
      <Tabs defaultValue="ahpra" className="w-full">
        <PremiumTabsList tabs={TABS} prefix="hc" />

        <div className={`mt-6 ${panel}`}>
          <TabsContent value="ahpra">
            <IndustryListTab
              title="AHPRA registrations"
              endpoint="/healthcare/ahpra-register"
              testPrefix="hc-ahpra"
              accent={TEAL}
              columns={[
                { key: "worker_name", label: "Clinician" },
                { key: "profession", label: "Profession" },
                { key: "registration_number", label: "Reg #" },
                { key: "expires_at", label: "Expires", render: r => r.expires_at ? fmtDate(r.expires_at) : "—" },
                { key: "_status", label: "Status", render: expiryCell },
              ]}
              formFields={[
                { key: "worker_name", label: "Clinician name", required: true },
                { key: "profession", label: "Profession", type: "select", options: ["RN", "EN", "Medical", "Physiotherapist", "Occupational Therapist", "Psychologist", "Dental", "Pharmacist", "Allied Health"], required: true },
                { key: "registration_number", label: "Registration #", required: true },
                { key: "registration_type", label: "Type", type: "select", options: ["General", "Specialist", "Limited", "Provisional", "Non-practising"] },
                { key: "issued_at", label: "Issued", type: "date" },
                { key: "expires_at", label: "Expires", type: "date" },
              ]}
            />
          </TabsContent>

          <TabsContent value="screening">
            <IndustryListTab
              title="Worker screening clearances"
              endpoint="/healthcare/worker-screening"
              testPrefix="hc-screening"
              accent={TEAL}
              columns={[
                { key: "worker_name", label: "Worker" },
                { key: "screening_type", label: "Type" },
                { key: "clearance_number", label: "Clearance #" },
                { key: "jurisdiction", label: "State" },
                { key: "expires_at", label: "Expires", render: r => r.expires_at ? fmtDate(r.expires_at) : "—" },
                { key: "_status", label: "Status", render: expiryCell },
              ]}
              formFields={[
                { key: "worker_name", label: "Worker name", required: true },
                { key: "screening_type", label: "Type", type: "select", options: ["ndis", "aged_care", "wwcc"], required: true },
                { key: "clearance_number", label: "Clearance #" },
                { key: "jurisdiction", label: "State", type: "select", options: ["NSW", "VIC", "QLD", "SA", "WA", "TAS", "NT", "ACT"] },
                { key: "issued_at", label: "Issued", type: "date" },
                { key: "expires_at", label: "Expires", type: "date" },
              ]}
            />
          </TabsContent>

          <TabsContent value="sirs">
            <div className="mb-4 p-4 border-l-4 bg-white" style={{ borderColor: AMBER }}>
              <div className="font-bold text-sm">Priority 1 (high-harm) categories trigger a 24-hour notification window to the Aged Care Quality & Safety Commission. Priority 2 = 30 days.</div>
            </div>
            <IndustryListTab
              title="SIRS incidents"
              endpoint="/healthcare/sirs-incidents"
              testPrefix="hc-sirs"
              accent={RED}
              columns={[
                { key: "category", label: "Category" },
                { key: "priority", label: "Priority", render: r => r.priority === "one" ? pill("P1 · 24h", RED) : pill("P2 · 30d", AMBER) },
                { key: "summary", label: "Summary" },
                { key: "notify_by_24h", label: "Notify by (P1)", render: r => r.notify_by_24h ? `${fmtDate(r.notify_by_24h)} ${new Date(r.notify_by_24h).toLocaleTimeString("en-AU", { hour: "2-digit", minute: "2-digit" })}` : "—" },
                { key: "status", label: "Status", render: r => pill(r.status?.toUpperCase() || "PENDING", r.status === "submitted" ? GREEN : AMBER) },
              ]}
              formFields={[
                { key: "category", label: "Category", type: "select", options: [
                  "unreasonable_use_of_force", "unlawful_sexual_contact", "psychological_abuse",
                  "neglect_with_serious_harm", "theft_financial_coercion", "unexpected_death",
                  "inappropriate_restraint", "medication_error", "missing_consumer"
                ], required: true },
                { key: "summary", label: "Summary", type: "textarea", required: true },
                { key: "occurred_at", label: "Occurred At", type: "datetime", required: true },
                { key: "consumer_initials", label: "Consumer initials" },
                { key: "service_code", label: "Service Code" },
              ]}
            />
          </TabsContent>

          <TabsContent value="ndis">
            <IndustryListTab
              title="NDIS reportable incidents"
              endpoint="/healthcare/ndis-reportable"
              testPrefix="hc-ndis"
              accent={TEAL}
              columns={[
                { key: "category", label: "Category" },
                { key: "is_high_risk", label: "Tier", render: r => r.is_high_risk ? pill("High · 24h", RED) : pill("Standard · 5d", AMBER) },
                { key: "summary", label: "Summary" },
                { key: "notify_commission_by", label: "Notify by", render: r => r.notify_commission_by ? `${fmtDate(r.notify_commission_by)} ${new Date(r.notify_commission_by).toLocaleTimeString("en-AU", { hour: "2-digit", minute: "2-digit" })}` : "—" },
                { key: "status", label: "Status" },
              ]}
              formFields={[
                { key: "category", label: "Category", type: "select", options: [
                  "death", "serious_injury", "sexual_misconduct", "unauthorised_restraint",
                  "abuse_neglect", "unlawful_physical_contact",
                ], required: true },
                { key: "summary", label: "Summary", type: "textarea", required: true },
                { key: "occurred_at", label: "Occurred At", type: "datetime", required: true },
                { key: "participant_initials", label: "Participant initials" },
              ]}
            />
          </TabsContent>

          <TabsContent value="acqsc">
            <IndustryListTab
              title="ACQSC quality Standards evidence"
              endpoint="/healthcare/acqsc-evidence"
              testPrefix="hc-acqsc"
              accent={GREEN}
              columns={[
                { key: "standard", label: "Std" },
                { key: "title", label: "Title" },
                { key: "evidence_type", label: "Type" },
                { key: "next_review_at", label: "Review due", render: r => r.next_review_at ? fmtDate(r.next_review_at) : "—" },
              ]}
              transformSubmit={(f) => ({ ...f, standard: Number(f.standard) })}
              formFields={[
                { key: "standard", label: "Standard (1-8)", type: "select", options: ["1", "2", "3", "4", "5", "6", "7", "8"], required: true },
                { key: "title", label: "Title", required: true },
                { key: "description", label: "Description", type: "textarea" },
                { key: "evidence_type", label: "Evidence type", type: "select", options: ["policy", "procedure", "record", "training", "audit"] },
                { key: "next_review_at", label: "Next review", type: "date" },
              ]}
            />
          </TabsContent>

          <TabsContent value="care-min">
            <IndustryListTab
              title="Care minutes log"
              endpoint="/healthcare/care-minutes"
              testPrefix="hc-caremin"
              accent={TEAL}
              columns={[
                { key: "consumer_initials", label: "Consumer" },
                { key: "care_type", label: "Type" },
                { key: "minutes", label: "Minutes" },
                { key: "clinician", label: "Clinician" },
                { key: "date", label: "Date" },
              ]}
              transformSubmit={(f) => ({ ...f, minutes: Number(f.minutes) })}
              formFields={[
                { key: "consumer_initials", label: "Consumer initials", required: true },
                { key: "care_type", label: "Care type", type: "select", options: ["rn", "direct_care", "allied_health"], required: true },
                { key: "minutes", label: "Minutes", type: "number", required: true },
                { key: "date", label: "Date", type: "date" },
                { key: "notes", label: "Notes", type: "textarea" },
              ]}
            />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
