import { PeoplePicker } from "@/components/PeoplePicker";

const PERSON = /(^|_)(by|worker|worker_name|person|person_treated|owner|responsible|assignee|assigned_to|executive|supervisor|site_supervisor|manager|assessor|inspector|first_aider|contact_name|driver|driver_name|licensee_name|attendee|trainer|witness|employee|staff_name|reviewer|approver)($|_)/;
const NOT_PERSON = /(_at$|date|phone|email|signature|count|number|type|_id$)/;
const THING = /(company|business|site_name|product|menu|supplier|venue|store|equipment|plant|vehicle)/;
const ENDS_PERSON = /(^|_)(by|worker|person|owner|responsible|assignee|supervisor|manager|assessor|inspector|first_aider|contact_name|driver|driver_name|licensee_name|attendee|trainer|witness|employee|staff_name|reviewer|approver)$/;

// store_manager, venue_supervisor, vehicle_driver are people; store_name or vehicle_type are not.
export const isPersonKey = (key = "") => PERSON.test(key) && !NOT_PERSON.test(key) && (!THING.test(key) || ENDS_PERSON.test(key));

// Person value stored as plain text: choose a user or worker, add yourself, or type a name not listed.
export default function PersonField({ value, onChange, testId, required = true }) {
  return (
    <div className="relative">
    <input className="sr-only" tabIndex={-1} aria-hidden="true" required={required} value={value || ""} onChange={() => {}} data-person-proxy="1" />
    <PeoplePicker
      value={value || ""}
      onChange={(v) => onChange(v ? (typeof v === "string" ? v : v.display_name || "") : "")}
      placeholder="Choose a person"
      testId={testId}
    />
    </div>
  );
}
