import { useEffect, useState } from "react";
import api from "@/lib/api";
import { Input } from "@/components/ui/input";

const name = (c) => c.business_name || c.name || "";
const detail = (c) => [c.trade, c.contact_name, c.contact_phone || c.phone, c.contact_email, c.abn && `ABN ${c.abn}`].filter(Boolean).join(" · ");

// Contractor box: pick a contractor in the system (with their details) or type a new one.
export function ContractorInput({ value, onChange, onPick, testId = "contractor-input", className = "" }) {
  const [list, setList] = useState([]);
  useEffect(() => { api.get("/contractors", { silent: true }).then((r) => setList(r.data.contractors || r.data.rows || r.data.items || (Array.isArray(r.data) ? r.data : []))).catch(() => {}); }, []);
  const change = (v) => {
    onChange(v);
    const c = list.find((x) => name(x) === v);
    if (c && onPick) onPick(c);
  };
  return (
    <>
      <Input list={`${testId}-list`} value={value || ""} onChange={(e) => change(e.target.value)} placeholder="Pick a contractor or type a new one" className={className} data-testid={testId} />
      <datalist id={`${testId}-list`}>{list.filter((c, i) => list.findIndex((x) => name(x) === name(c)) === i).map((c) => <option key={c.contractor_id} value={name(c)}>{detail(c)}</option>)}</datalist>
    </>
  );
}

export const contractorDetails = (c) => ({ contact: c.contact_name, contact_name: c.contact_name, phone: c.contact_phone || c.phone, email: c.contact_email, abn: c.abn, trade: c.trade, licence: c.licence_number });
