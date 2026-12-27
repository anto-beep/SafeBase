import { DateInput } from "@/components/DateInput";
import { nowLocalInput } from "@/lib/tz";

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINS = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, "0"));
const sel = "h-10 rounded-md border border-input bg-background px-2 text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

// 24-hour time picker that emits HH:MM, same onChange shape as a native input.
export function TimeInput({ value, onChange, disabled, className = "", "data-testid": tid, "aria-label": label = "Time" }) {
  const [h, m] = (value || "").split(":");
  const emit = (hh, mm) => onChange?.({ target: { value: hh && mm ? `${hh}:${mm}` : "" } });
  return (
    <div className={`inline-flex items-center gap-1 ${className}`} role="group" aria-label={label} data-testid={tid}>
      <select aria-label="Hour" value={h || ""} disabled={disabled} onChange={(e) => emit(e.target.value, m || "00")} className={sel} data-testid={tid ? `${tid}-hour` : undefined}>
        <option value="">HH</option>{HOURS.map((x) => <option key={x} value={x}>{x}</option>)}
      </select>
      <span aria-hidden="true">:</span>
      <select aria-label="Minute" value={m || ""} disabled={disabled} onChange={(e) => emit(h || "00", e.target.value)} className={sel} data-testid={tid ? `${tid}-minute` : undefined}>
        <option value="">MM</option>{MINS.map((x) => <option key={x} value={x}>{x}</option>)}
      </select>
    </div>
  );
}

// Date (DD/MM/YYYY) plus 24-hour time. Emits YYYY-MM-DDTHH:MM like datetime-local.
export function DateTimeInput({ value, onChange, disabled, className = "", min, max, "data-testid": tid }) {
  const d = (value || "").slice(0, 10);
  const t = (value || "").slice(11, 16);
  const emit = (dd, tt) => onChange?.({ target: { value: dd ? `${dd}T${tt || "00:00"}` : "" } });
  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`} data-testid={tid}>
      <div className="w-[170px]"><DateInput value={d} min={min?.slice(0, 10)} max={max?.slice(0, 10)} disabled={disabled} onChange={(e) => emit(e.target.value, t)} data-testid={tid ? `${tid}-date` : undefined} /></div>
      <TimeInput value={t} disabled={disabled} onChange={(e) => emit(d || nowLocalInput().slice(0, 10), e.target.value)} data-testid={tid ? `${tid}-time` : undefined} />
    </div>
  );
}
