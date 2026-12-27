import { useEffect, useState } from "react";
import { FileXls, FileCsv, CheckSquare, Square } from "@phosphor-icons/react";
import { toast } from "sonner";
import api from "@/lib/api";
import { downloadExport } from "@/components/shell/ScreenInsights";

export default function ExportsPage() {
  const [regs, setRegs] = useState([]);
  const [sel, setSel] = useState([]);
  const [state, setState] = useState("all");
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get("/exports/registers").then((r) => setRegs(r.data.registers.filter((x) => x.count > 0))); }, []);
  const flip = (k) => setSel((s) => (s.includes(k) ? s.filter((x) => x !== k) : [...s, k]));
  const go = async (fmt) => {
    if (!sel.length) { toast.error("Choose at least one register"); return; }
    setBusy(true);
    try { await downloadExport(sel, fmt, state); toast.success(fmt === "xlsx" ? "Excel workbook downloaded, one sheet per register" : sel.length > 1 ? "CSV files downloaded in one zip" : "CSV downloaded"); }
    catch { toast.error("The export did not work. Try again."); }
    setBusy(false);
  };
  return (
    <div className="space-y-5" data-testid="exports-page">
      <header><h1 className="font-display font-bold text-[30px]">Export records</h1><p className="text-ink-secondary">Pick any registers and download them together as an Excel workbook or as CSV files. Every field is included with readable column names.</p></header>
      <div className="flex flex-wrap gap-2 items-center">
        <button type="button" onClick={() => setSel(sel.length === regs.length ? [] : regs.map((r) => r.key))} className="h-10 px-4 rounded-md border border-border-strong font-semibold" data-testid="exports-select-all">{sel.length === regs.length ? "Clear all" : "Select all"}</button>
        <select value={state} onChange={(e) => setState(e.target.value)} className="h-10 px-3 rounded-md border border-border-strong" aria-label="Records to include" data-testid="exports-state">
          <option value="all">Active, archived and deleted</option><option value="active">Active only</option><option value="archived">Archived only</option><option value="deleted">Deleted only</option>
        </select>
        <div className="ml-auto flex gap-2">
          <button type="button" disabled={busy} onClick={() => go("xlsx")} className="h-11 px-5 rounded-md bg-[#047857] text-white font-semibold inline-flex items-center gap-2" data-testid="exports-xlsx"><FileXls size={20} aria-hidden="true" />Excel</button>
          <button type="button" disabled={busy} onClick={() => go("csv")} className="h-11 px-5 rounded-md bg-brand-800 text-white font-semibold inline-flex items-center gap-2" data-testid="exports-csv"><FileCsv size={20} aria-hidden="true" />CSV</button>
        </div>
      </div>
      <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {regs.map((r) => (
          <li key={r.key}><button type="button" onClick={() => flip(r.key)} aria-pressed={sel.includes(r.key)} className={`w-full flex items-center gap-3 rounded-xl bg-surface p-4 text-left hover:shadow-md ${sel.includes(r.key) ? "border-[3px] border-brand-700" : "border border-border-subtle"}`} data-testid={`exports-reg-${r.key}`}>
            {sel.includes(r.key) ? <CheckSquare size={22} weight="fill" className="text-brand-700" aria-hidden="true" /> : <Square size={22} aria-hidden="true" />}
            <span className="font-semibold flex-1">{r.label}</span><span className="font-mono text-[13px] text-ink-secondary">{r.count}</span>
          </button></li>
        ))}
      </ul>
    </div>
  );
}
