import { useEffect, useState } from "react";
import { CalendarBlank } from "@phosphor-icons/react";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const toText = (iso) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
const toIso = (txt) => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(txt.trim());
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
};

// Drop-in replacement for <input type="date">: always shows and accepts DD/MM/YYYY, emits YYYY-MM-DD.
export function DateInput({ value, onChange, className = "", min, max, disabled, required, id, ...rest }) {
  const [text, setText] = useState(toText(value));
  const [open, setOpen] = useState(false);
  useEffect(() => { setText(toText(value)); }, [value]);
  const emit = (iso) => onChange?.({ target: { value: iso } });
  const commit = (t) => {
    if (!t.trim()) return emit("");
    const iso = toIso(t);
    if (!iso || (min && iso < min) || (max && iso > max)) return setText(toText(value));
    emit(iso);
  };
  const sel = value ? new Date(`${value.slice(0, 10)}T00:00:00`) : undefined;
  return (
    <div className="relative">
      <input id={id} type="text" inputMode="numeric" placeholder="DD/MM/YYYY" value={text} disabled={disabled} required={required}
        onChange={(e) => { setText(e.target.value); if (toIso(e.target.value)) commit(e.target.value); }}
        onBlur={(e) => commit(e.target.value)}
        className={`flex h-10 w-full rounded-md border border-input bg-background pl-3 pr-10 py-2 text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${className}`} {...rest} />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" disabled={disabled} aria-label="Choose date" className="absolute right-1 top-1/2 -translate-y-1/2 h-8 w-8 inline-flex items-center justify-center rounded text-ink-secondary hover:bg-brand-50" data-testid={rest["data-testid"] ? `${rest["data-testid"]}-picker` : undefined}>
            <CalendarBlank size={18} aria-hidden="true" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="end">
          <Calendar mode="single" selected={sel} defaultMonth={sel} weekStartsOn={1}
            disabled={(d) => { const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; return (min && iso < min) || (max && iso > max); }}
            onSelect={(d) => { if (!d) return; emit(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`); setOpen(false); }} />
        </PopoverContent>
      </Popover>
    </div>
  );
}
