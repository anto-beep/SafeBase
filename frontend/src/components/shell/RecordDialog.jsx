import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ArrowSquareOut, ArrowCounterClockwise, Trash } from "@phosphor-icons/react";
import api from "@/lib/api";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { titleCase } from "@/lib/titleCase";
import { fmtDate } from "@/lib/notify";
import { fmtDateTime } from "@/lib/tz";

const DETAIL = {
  incidents: (id) => `/dashboard/incidents/${id}`, risks: (id) => `/dashboard/risk-register/${id}`, sites: (id) => `/dashboard/sites/${id}`,
  swms: (id) => `/dashboard/swms/${id}`, documents: (id) => `/dashboard/document-library/doc/${id}`,
};
const ISO = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?/;
const show = (v) => {
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "string" && ISO.test(v)) return v.length > 10 ? fmtDateTime(v) : fmtDate(v);
  if (typeof v === "string" && /^[a-z][a-z0-9_]*$/.test(v)) return titleCase(v.replace(/_/g, " "));
  if (Array.isArray(v)) return v.map((x) => (typeof x === "object" ? x?.name || x?.title || x?.display_name || JSON.stringify(x) : x)).join(", ");
  return String(v);
};

export async function changeRecord(regKey, row, action) {
  if (action === "delete" && !window.confirm(`Delete "${row.title}"? You can restore it later from the Deleted view.`)) return false;
  try {
    await api.post(`/explore/${regKey}/${encodeURIComponent(row.id)}/${action}`);
    toast.success(action === "delete" ? "Record deleted. It no longer counts in totals or charts." : "Record restored");
    window.dispatchEvent(new Event("sb:records-changed"));
    return true;
  } catch (e) {
    toast.error(e?.response?.data?.detail || "That did not work");
    return false;
  }
}

export function RecordActions({ regKey, row, onDone }) {
  const act = async (e, a) => { e.stopPropagation(); if (await changeRecord(regKey, row, a)) onDone?.(); };
  return row.state === "deleted"
    ? <button type="button" onClick={(e) => act(e, "restore")} className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md border border-success text-success text-[13px] font-semibold hover:bg-emerald-50" data-testid={`insights-restore-${row.id}`}><ArrowCounterClockwise size={14} aria-hidden="true" />Restore</button>
    : <button type="button" onClick={(e) => act(e, "delete")} className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md border border-danger text-danger text-[13px] font-semibold hover:bg-red-50" data-testid={`insights-delete-${row.id}`}><Trash size={14} aria-hidden="true" />Delete</button>;
}

export function RecordDialog({ regKey, row, onClose, onDone }) {
  const nav = useNavigate();
  const [d, setD] = useState(null);
  useEffect(() => {
    if (!row) return;
    setD(null);
    api.get(`/explore/${regKey}/${encodeURIComponent(row.id)}`).then((r) => setD(r.data)).catch(() => setD({ fields: [] }));
  }, [regKey, row]);
  if (!row) return null;
  const to = DETAIL[regKey]?.(row.id);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto" data-testid="record-dialog">
        <DialogHeader><DialogTitle className="font-display text-[22px]">{row.title}</DialogTitle></DialogHeader>
        {!d ? <p className="text-ink-secondary">Loading…</p> : (
          <dl className="grid sm:grid-cols-[200px_1fr] gap-x-4 gap-y-2 text-[15px]" data-testid="record-dialog-fields">
            {d.fields.map((f) => <div key={f.key} className="contents"><dt className="font-semibold text-ink-secondary">{titleCase(f.label)}</dt><dd className="break-words">{show(f.value)}</dd></div>)}
          </dl>
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-4 border-t border-border-subtle">
          <RecordActions regKey={regKey} row={row} onDone={() => { onDone?.(); onClose(); }} />
          {to && <Button onClick={() => nav(to)} data-testid="record-dialog-open"><ArrowSquareOut className="mr-2" />Open Full Record</Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
