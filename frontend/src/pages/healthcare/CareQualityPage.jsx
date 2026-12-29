/**
 * HealthcareCareQuality, main healthcare operations page.
 * Clinical white + teal + soft green.
 * Tabs: AHPRA, Worker Screening, SIRS, NDIS, ACQSC evidence, Care minutes.
 */
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

export default function HealthcareCareQuality() {
  return (
    <div className="min-h-screen p-4 md:p-8" style={{ background: BG }} data-testid="hc-care-quality-page">
      <Tabs defaultValue="ahpra" className="w-full">
        <TabsList className="w-full h-auto p-2 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2 rounded-2xl bg-white border border-[var(--border-subtle)] shadow-[0_20px_50px_-30px_rgba(49,46,129,0.45)]">
          {TABS.map(([v, label, sub, Icon]) => (
            <TabsTrigger key={v} value={v} data-testid={`hc-tab-${v}`}
              className="group h-auto justify-start gap-3 rounded-xl px-4 py-3.5 text-left whitespace-normal border border-transparent transition-[background-color,box-shadow,transform] hover:bg-[var(--surface-sunken)] data-[state=active]:bg-gradient-to-br data-[state=active]:from-[#312e81] data-[state=active]:to-[#4338ca] data-[state=active]:text-white data-[state=active]:shadow-[0_12px_28px_-12px_rgba(67,56,202,0.9)] data-[state=active]:-translate-y-0.5">
              <span className="shrink-0 w-11 h-11 rounded-xl inline-flex items-center justify-center bg-[#eef2ff] text-[#4338ca] group-data-[state=active]:bg-white/15 group-data-[state=active]:text-white"><Icon size={22} weight="duotone" aria-hidden="true" /></span>
              <span className="min-w-0"><span className="block font-display font-bold text-[17px] leading-tight">{label}</span><span className="block mt-0.5 text-[13px] font-normal text-[var(--ink-secondary)] group-data-[state=active]:text-[#e0e7ff]">{sub}</span></span>
            </TabsTrigger>
          ))}
        </TabsList>

        <div className="mt-6 rounded-2xl bg-white border border-[var(--border-subtle)] shadow-[0_20px_50px_-35px_rgba(49,46,129,0.4)] p-5 md:p-7">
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
