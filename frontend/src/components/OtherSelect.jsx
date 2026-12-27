import { useEffect, useRef, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { titleCase } from "@/lib/titleCase";

const OTHER = "__other";
const val = (o) => (typeof o === "object" ? o.value ?? o.v : o);
const lab = (o) => titleCase(String(typeof o === "object" ? o.label ?? o.l ?? val(o) : o).replace(/_/g, " "));

// Select with an "Other" choice that lets the user type their own option.
export default function OtherSelect({ value, onChange, options = [], testId, placeholder = "Choose", className = "", raw = false }) {
  const known = !value || options.some((o) => val(o) === value);
  const [other, setOther] = useState(!known);
  const picking = useRef(false);
  const prev = useRef(value);
  useEffect(() => {
    if (picking.current) { picking.current = false; prev.current = value; return; }
    if (!value && prev.current) setOther(false); else if (value && !known) setOther(true);
    prev.current = value;
  }, [value, known]);
  return (
    <div className={`space-y-2 ${className}`}>
      <Select value={other ? OTHER : value || ""} onValueChange={(v) => { if (v === OTHER) { picking.current = true; setOther(true); onChange(""); } else { setOther(false); onChange(v); } }}>
        <SelectTrigger data-testid={testId}><SelectValue placeholder={placeholder} /></SelectTrigger>
        <SelectContent>
          {options.filter((o) => val(o) !== "other" && val(o) !== "Other").map((o) => <SelectItem key={val(o)} value={val(o)}>{raw ? String(typeof o === "object" ? o.label ?? val(o) : o) : lab(o)}</SelectItem>)}
          <SelectItem value={OTHER}>Other</SelectItem>
        </SelectContent>
      </Select>
      {other && <Input required value={value || ""} onChange={(e) => { if (!e.target.value) picking.current = true; onChange(e.target.value); }} placeholder="Type the other option" data-testid={testId ? `${testId}-other` : undefined} />}
    </div>
  );
}
