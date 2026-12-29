import { fieldOptions } from "@/lib/fieldOptions";
/**
 * Shared helpers for industry-specific module pages.
 * IndustryListTab renders a list + inline create form side-by-side.
 */
import { useEffect, useState } from "react";
import OtherSelect from "@/components/OtherSelect";
import { isRequired } from "@/lib/fieldRules";
import PersonField, { isPersonKey } from "@/components/PersonField";
import Attachments from "@/components/Attachments";
import api from "@/lib/api";
import { DateTimeInput, TimeInput } from "@/components/DateTimeInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DateInput } from "@/components/DateInput";
import { titleCase } from "@/lib/titleCase";
import { errText } from "@/lib/usePolicy";

const PHRASES = { abuse_neglect: "Abuse or Neglect", theft_financial_coercion: "Theft or Financial Coercion", neglect_with_serious_harm: "Neglect With Serious Harm" };
const ACRONYMS = { ndis: "NDIS", wwcc: "WWCC", ahpra: "AHPRA", sirs: "SIRS", acqsc: "ACQSC", rsa: "RSA", fss: "FSS", hrcw: "HRCW", swms: "SWMS" };
// "serious_injury" -> "Serious Injury"; acronyms stay upper case.
export const human = (v) => (PHRASES[v] || (typeof v === "string" && /^[a-z0-9_]+$/.test(v) ? titleCase(v.split("_").map((w) => ACRONYMS[w] || w).join(" ")) : v));

export function StatChip({ label, value, color = "var(--brand)", testid }) {
  return (
    <div className="border-2 border-black/10 p-4 bg-white" data-testid={testid}>
      <div className="text-xs text-black/60">{label}</div>
      <div className="font-display font-semibold text-3xl mt-1" style={{ color }}>{value}</div>
    </div>
  );
}

const recordId = (r) => (Object.entries(r).find(([k]) => /(_id|^id)$/.test(k) && !["account_id", "user_id", "worker_id", "site_id"].includes(k)) || [])[1];
const fmtVal = (v) => {
  if (v == null || v === "") return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (Array.isArray(v)) return v.map(fmtVal).join(", ") || "—";
  if (typeof v === "object") return null;
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?/.test(v)) { const d = new Date(v); if (!isNaN(d)) return v.length > 10 ? d.toLocaleString("en-AU", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }); }
  return String(human(v));
};
const HIDE = /^(_|account_id$|user_id$|created_by$|updated_by$|signature)/;

function RecordDialog({ row, title, columns, formFields, endpoint, testPrefix, onClose, refresh }) {
  if (!row) return null;
  const labels = Object.fromEntries([...formFields, ...columns].map((f) => [f.key, f.label]));
  const known = [...new Set([...columns.map((c) => c.key), ...formFields.map((f) => f.key)])].filter((k) => !k.startsWith("_") && k in row);
  const extra = Object.keys(row).filter((k) => !known.includes(k) && !HIDE.test(k) && fmtVal(row[k]) !== null && !/_id$/.test(k));
  const status = columns.find((c) => c.key === "_status" && c.render);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="bg-surface max-w-3xl w-[calc(100vw-2rem)] max-h-[90vh] overflow-y-auto" data-testid={`${testPrefix}-record-dialog`}>
        <DialogHeader>
          <DialogTitle className="font-display text-[24px]">{titleCase(title.replace(/s$/, ""))}</DialogTitle>
          <DialogDescription className="text-[15px]">{status ? <span className="inline-flex items-center gap-2">Status {status.render(row, refresh)}</span> : "Record details"}</DialogDescription>
        </DialogHeader>
        <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-4 mt-2">
          {[...known, ...extra].map((k) => {
            const c = columns.find((x) => x.key === k && x.render);
            const v = c ? c.render(row, refresh) : fmtVal(row[k]);
            return v === null ? null : (
              <div key={k} className={String(row[k] || "").length > 60 ? "sm:col-span-2" : ""} data-testid={`${testPrefix}-record-${k}`}>
                <dt className="text-[13.5px] font-semibold text-ink-secondary">{titleCase(labels[k] || k.replace(/_/g, " "))}</dt>
                <dd className="mt-1 text-[16px] whitespace-pre-wrap break-words">{v}</dd>
              </div>
            );
          })}
        </dl>
        {recordId(row) && <div className="mt-4 border-t border-border-subtle pt-4"><Attachments recordType={endpoint.replace(/^\//, "")} recordId={recordId(row)} testid={`${testPrefix}-record-files`} /></div>}
      </DialogContent>
    </Dialog>
  );
}

export function IndustryListTab({
  title, endpoint, columns, formFields, testPrefix,
  accent = "var(--brand)", headerBg = "var(--surface-sunken)",
  submitLabel = "Save", onRowAction,
  transformSubmit,
  extraFooter,
}) {
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState({});
  const [loading, setLoading] = useState(false);
  const [openRow, setOpenRow] = useState(null);

  const refresh = async () => {
    try {
      const { data } = await api.get(endpoint);
      setRows(data.rows || []);
    } catch (err) {
      // silent
    }
  };
  useEffect(() => { refresh(); }, [endpoint]);
  useEffect(() => { const h = () => refresh(); window.addEventListener("sb:records-changed", h); return () => window.removeEventListener("sb:records-changed", h); /* eslint-disable-next-line */ }, [endpoint]);

  const [fileIds, setFileIds] = useState([]);
  const [filesKey, setFilesKey] = useState(0);
  const submit = async (e) => {
    e.preventDefault();
    const miss = formFields.filter((f) => isRequired(f) && !String(form[f.key] ?? "").trim()).map((f) => titleCase(f.label));
    if (miss.length) { toast.error(`Complete the required fields: ${miss.join(", ")}`); return; }
    setLoading(true);
    try {
      const payload = transformSubmit ? transformSubmit(form) : form;
      const r = await api.post(endpoint, payload);
      const rid = r.data && (Object.entries(r.data).find(([k]) => /(_id|^id)$/.test(k) && k !== "account_id" && k !== "user_id") || [])[1];
      if (fileIds.length && rid) await api.post("/files/attach", { file_ids: fileIds, record_type: endpoint.replace(/^\//, ""), record_id: rid }, { silent: true }).catch(() => {});
      toast.success(`${title.replace(/s$/, "")} saved`);
      setForm({});
      setFileIds([]);
      setFilesKey((k) => k + 1);
      refresh();
    } catch (err) {
      toast.error(err.response?.data?.detail?.message || errText(err, "Save failed"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-3 gap-6">
      <RecordDialog row={openRow} title={title} columns={columns} formFields={formFields} endpoint={endpoint} testPrefix={testPrefix} onClose={() => setOpenRow(null)} refresh={refresh} />
      <div className="lg:col-span-2 border-2 border-black/10 bg-white" data-testid={`${testPrefix}-list`}>
        <div className="px-4 py-3 border-b-2 border-black/10 font-display font-semibold text-sm" style={{ background: headerBg }}>
          {title} ({rows.length})
        </div>
        <div className="max-h-[500px] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-black/60 sticky top-0 bg-white">
              <tr>{columns.map(c => <th key={c.key} className="p-3">{titleCase(c.label)}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id || Object.values(r)[0] || i} tabIndex={0} role="button" aria-label={`Open ${title.replace(/s$/, "")} record`}
                  onClick={(e) => { if (!e.target.closest("button,a,input,select,textarea")) setOpenRow(r); }}
                  onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) setOpenRow(r); }}
                  className="border-t border-black/5 cursor-pointer hover:bg-brand-50/60 focus-visible:outline-none focus-visible:bg-brand-50 transition-colors" data-testid={`${testPrefix}-row-${i}`}>
                  {columns.map(c => <td key={c.key} className="p-3">{c.render ? c.render(r, refresh) : String(human(r[c.key]) ?? "—")}</td>)}
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={columns.length} className="p-6 text-center text-black/40">No records yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <form onSubmit={submit} noValidate className="border-2 p-5 bg-white self-start space-y-3" style={{ borderColor: accent }} data-testid={`${testPrefix}-form`}>
        <h3 className="font-display font-semibold text-[18px]" style={{ color: accent }}>{titleCase(`Add ${title.replace(/s$/, "")}`)}</h3>
        {formFields.map(f => (
          <div key={f.key}>
            <Label className="text-[15px] font-semibold">{titleCase(f.label)}{isRequired(f) && <span className="req-tag">Required</span>}</Label>
            {f.type === "select" ? (
              <OtherSelect value={form[f.key] || ""} onChange={v => setForm({ ...form, [f.key]: v })} options={f.options.map(o => (typeof o === "object" ? o : { value: o, label: human(o) }))} testId={`${testPrefix}-${f.key}`} />
            ) : f.type === "date" ? (
              <DateInput value={form[f.key] || ""} onChange={e => setForm({ ...form, [f.key]: e.target.value })} data-testid={`${testPrefix}-${f.key}`} />
            ) : f.type === "datetime" ? (
              <div className="grid grid-cols-[1fr_130px] gap-2">
                <DateInput value={(form[f.key] || "").slice(0, 10)} onChange={e => setForm({ ...form, [f.key]: e.target.value ? `${e.target.value}T${(form[f.key] || "").slice(11, 16) || "09:00"}` : "" })} data-testid={`${testPrefix}-${f.key}`} />
                <TimeInput value={(form[f.key] || "").slice(11, 16)} onChange={e => setForm({ ...form, [f.key]: `${(form[f.key] || "").slice(0, 10)}T${e.target.value}` })} data-testid={`${testPrefix}-${f.key}-time`} />
              </div>
            ) : f.type === "number" ? (
              <Input type="number" step={f.step || "any"} value={form[f.key] ?? ""} onChange={e => setForm({ ...form, [f.key]: e.target.value })} required={isRequired(f)} data-testid={`${testPrefix}-${f.key}`} />
            ) : f.type === "textarea" ? (
              <Textarea value={form[f.key] || ""} onChange={e => setForm({ ...form, [f.key]: e.target.value })} rows={3} required={isRequired(f)} data-testid={`${testPrefix}-${f.key}`} />
            ) : (
              isPersonKey(f.key) ? <PersonField value={form[f.key]} onChange={(v) => setForm({ ...form, [f.key]: v })} testId={`${testPrefix}-${f.key}`} /> : fieldOptions(f.key, f.type) ? <OtherSelect value={form[f.key] || ""} onChange={(v) => setForm({ ...form, [f.key]: v })} options={fieldOptions(f.key, f.type)} testId={`${testPrefix}-${f.key}`} /> : <Input value={form[f.key] || ""} onChange={e => setForm({ ...form, [f.key]: e.target.value })} required={isRequired(f)} data-testid={`${testPrefix}-${f.key}`} />
            )}
          </div>
        ))}
        <Attachments key={filesKey} recordType={endpoint.replace(/^\//, "")} onChange={setFileIds} testid={`${testPrefix}-attachments`} />
        <Button type="submit" className="w-full text-ink-inverse" style={{ background: accent }} disabled={loading} data-testid={`${testPrefix}-submit`}>
          {loading ? "Saving…" : submitLabel}
        </Button>
        {extraFooter}
      </form>
    </div>
  );
}

export function pill(txt, color) {
  return <Badge style={{ background: color, color: "white" }}>{txt}</Badge>;
}
