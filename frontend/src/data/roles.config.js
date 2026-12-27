/**
 * Role configuration per industry, Part 1 of the Multi-Industry brief.
 *
 * Each role maps to a `variant` that drives which dashboard layout the
 * user lands on after login:
 *   - owner          → Full management dashboard (existing rich Dashboard)
 *   - safety_lead    → Compliance-lead dashboard (compliance score dominant)
 *   - supervisor     → Team dashboard (today's team + tasks)
 *   - worker         → Simplified mobile-first worker view
 *
 * The `permission_role` is the persisted server-side role string used by
 * existing API guards, we keep it limited to {owner, worker} since auth
 * was originally trades-only. `role_title` is the human-readable variant.
 */

export const ROLES_BY_INDUSTRY = {
  trades: [
    { id: "owner", label: "Business owner / director", variant: "owner", permission_role: "owner" },
    { id: "supervisor", label: "Site supervisor / foreman", variant: "supervisor", permission_role: "owner" },
    { id: "safety_officer", label: "Safety officer / WHS manager", variant: "safety_lead", permission_role: "owner" },
    { id: "office_manager", label: "Office manager / administrator", variant: "owner", permission_role: "owner" },
    { id: "electrician", label: "Electrician", variant: "worker", permission_role: "worker" },
    { id: "plumber", label: "Plumber", variant: "worker", permission_role: "worker" },
    { id: "carpenter", label: "Carpenter / joiner", variant: "worker", permission_role: "worker" },
    { id: "roofer", label: "Roofer", variant: "worker", permission_role: "worker" },
    { id: "concreter", label: "Concreter", variant: "worker", permission_role: "worker" },
    { id: "builder", label: "Builder / general trades", variant: "worker", permission_role: "worker" },
    { id: "apprentice", label: "Apprentice", variant: "worker", permission_role: "worker" },
    { id: "subcontractor", label: "Subcontractor", variant: "worker", permission_role: "worker" },
  ],
  hospitality: [
    { id: "owner", label: "Owner / director", variant: "owner", permission_role: "owner" },
    { id: "general_manager", label: "General manager", variant: "owner", permission_role: "owner" },
    { id: "operations_manager", label: "Operations manager", variant: "owner", permission_role: "owner" },
    { id: "head_chef", label: "Head chef / executive chef", variant: "supervisor", permission_role: "owner" },
    { id: "sous_chef", label: "Sous chef / kitchen manager", variant: "supervisor", permission_role: "owner" },
    { id: "venue_manager", label: "Restaurant / venue manager", variant: "supervisor", permission_role: "owner" },
    { id: "bar_manager", label: "Bar manager", variant: "supervisor", permission_role: "owner" },
    { id: "foh_manager", label: "Front of house manager", variant: "supervisor", permission_role: "owner" },
    { id: "food_safety_supervisor", label: "Food safety supervisor", variant: "safety_lead", permission_role: "owner" },
    { id: "hr_manager", label: "HR / people manager", variant: "owner", permission_role: "owner" },
    { id: "team_member", label: "Staff member / team member", variant: "worker", permission_role: "worker" },
    { id: "casual", label: "Casual worker", variant: "worker", permission_role: "worker" },
  ],
  transport: [
    { id: "owner", label: "Business owner / director", variant: "owner", permission_role: "owner" },
    { id: "fleet_manager", label: "Transport manager / fleet manager", variant: "owner", permission_role: "owner" },
    { id: "operations_manager", label: "Operations manager / dispatcher", variant: "supervisor", permission_role: "owner" },
    { id: "safety_manager", label: "Safety manager / WHS officer", variant: "safety_lead", permission_role: "owner" },
    { id: "hc_driver", label: "Heavy vehicle driver (HC/MC)", variant: "worker", permission_role: "worker" },
    { id: "hr_driver", label: "Rigid truck driver (HR)", variant: "worker", permission_role: "worker" },
    { id: "courier", label: "Courier / light vehicle driver", variant: "worker", permission_role: "worker" },
    { id: "warehouse_manager", label: "Warehouse manager", variant: "supervisor", permission_role: "owner" },
    { id: "loader", label: "Loader / packer", variant: "worker", permission_role: "worker" },
    { id: "scheduler", label: "Freight manager / scheduler", variant: "supervisor", permission_role: "owner" },
    { id: "admin", label: "Administration", variant: "owner", permission_role: "owner" },
  ],
  healthcare: [
    { id: "owner", label: "Practice owner / director", variant: "owner", permission_role: "owner" },
    { id: "practice_manager", label: "Practice manager / operations manager", variant: "owner", permission_role: "owner" },
    { id: "rn", label: "Registered nurse", variant: "worker", permission_role: "worker" },
    { id: "en", label: "Enrolled nurse", variant: "worker", permission_role: "worker" },
    { id: "physio", label: "Physiotherapist", variant: "worker", permission_role: "worker" },
    { id: "ot", label: "Occupational therapist", variant: "worker", permission_role: "worker" },
    { id: "psychologist", label: "Psychologist", variant: "worker", permission_role: "worker" },
    { id: "allied_health", label: "Allied health practitioner", variant: "worker", permission_role: "worker" },
    { id: "support_worker", label: "Support worker / care worker", variant: "worker", permission_role: "worker" },
    { id: "ndis_coordinator", label: "NDIS support coordinator", variant: "supervisor", permission_role: "owner" },
    { id: "aged_care_manager", label: "Aged care manager", variant: "supervisor", permission_role: "owner" },
    { id: "clinical_governance", label: "Clinical governance officer", variant: "safety_lead", permission_role: "owner" },
    { id: "admin", label: "Administration / reception", variant: "owner", permission_role: "owner" },
  ],
  retail: [
    { id: "owner", label: "Business owner / director", variant: "owner", permission_role: "owner" },
    { id: "store_manager", label: "Store manager", variant: "owner", permission_role: "owner" },
    { id: "assistant_manager", label: "Assistant store manager", variant: "supervisor", permission_role: "owner" },
    { id: "area_manager", label: "Area / district manager", variant: "owner", permission_role: "owner" },
    { id: "shift_supervisor", label: "Shift supervisor", variant: "supervisor", permission_role: "owner" },
    { id: "full_time", label: "Full-time staff member", variant: "worker", permission_role: "worker" },
    { id: "part_time", label: "Part-time staff member", variant: "worker", permission_role: "worker" },
    { id: "casual", label: "Casual worker", variant: "worker", permission_role: "worker" },
    { id: "warehouse", label: "Warehouse / stockroom team", variant: "worker", permission_role: "worker" },
    { id: "hr_manager", label: "HR / people manager", variant: "owner", permission_role: "owner" },
    { id: "admin", label: "Administration", variant: "owner", permission_role: "owner" },
  ],
};

export const VALID_VARIANTS = ["owner", "safety_lead", "supervisor", "worker"];

export function findRole(industry, role_id) {
  const list = ROLES_BY_INDUSTRY[industry] || ROLES_BY_INDUSTRY.trades;
  return list.find((r) => r.id === role_id) || list[0];
}
