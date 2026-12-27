import SafetyModulePage from "@/components/safety/SafetyModulePage";
import { titleCase } from "@/lib/titleCase";
import { ClipboardText } from "@phosphor-icons/react";
import { ChecklistTemplates } from "@/components/safety/ChecklistTemplates";

export const TEMPLATES = [
  "Site Safety, General Construction", "Pre-Start Vehicle Check",
  "Pre-Start EWP / Boom Lift Check", "Electrical Installation Inspection",
  "Plumbing Work Inspection", "Working at Heights Setup Check",
  "Confined Space Pre-Entry Check", "Scaffold Inspection",
  "Emergency Equipment Check", "Office / Workshop Safety",
].map((t) => ({ v: t, l: t }));

export const STATUS = [
  { v: "scheduled", l: "Scheduled" },
  { v: "passed", l: "Passed" },
  { v: "failed", l: "Failed" },
  { v: "in_progress", l: "In progress" },
];

export default function Inspections() {
  return (
    <div className="space-y-6">
    <ChecklistTemplates />
    <SafetyModulePage
      module="inspections"
      title="Inspections"
      eyebrow="Inspection checklists"
      lead="Pre-start equipment checks, site safety inspections, scaffold and electrical checks, logged and trackable."
      icon={ClipboardText}
      emptyMessage="Log your first inspection or schedule a recurring one."
      openHref={(i) => `/dashboard/inspections/${i.item_id}`}
      fields={[
        { key: "template_name", label: "Template", type: "select", options: TEMPLATES, required: true, span: 2 },
        { key: "site", label: "Site", type: "text" },
        { key: "conducted_by", label: "Conducted by", type: "person" },
        { key: "conducted_at", label: "Date", type: "date" },
        { key: "score", label: "Score (%)", type: "number", min: 0, max: 100 },
        { key: "status", label: "Status", type: "select", options: STATUS, default: "scheduled" },
        { key: "fail_count", label: "Items failed", type: "number", min: 0 },
        { key: "notes", label: "Notes", type: "textarea", span: 2 },
      ]}
      columns={[
        { key: "template_name", label: "Template", render: (i) => <span className="font-bold">{i.template_name}</span> },
        { key: "site", label: "Site" },
        { key: "conducted_at", label: "Date" },
        { key: "conducted_by", label: "Conducted by" },
        { key: "score", label: "Score", render: (i) => i.score != null ? `${i.score}%` : "—" },
        { key: "status", label: "Status", render: (i) => {
          const today = new Date().toISOString().slice(0, 10);
          const st = i.status || "scheduled";
          const overdue = !["passed", "completed", "failed"].includes(st) && i.scheduled_date && i.scheduled_date.slice(0, 10) < today;
          const cls = ["passed", "completed"].includes(st) ? "bg-emerald-700 text-white" : st === "failed" || overdue ? "bg-red-700 text-white" : st === "in_progress" ? "bg-amber-500 text-ink" : "bg-slate-200 text-ink";
          return <span className={`${cls} rounded px-2 py-0.5 text-[12px] font-bold`}>{overdue ? "Overdue" : titleCase(st.replace(/_/g, " "))}</span>;
        }},
      ]}
    />
    </div>
  );
}
