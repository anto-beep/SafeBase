/**
 * ChartExportMenu, three-dot menu on each chart that lets the user
 * download the chart container as PNG (via html-to-image), CSV (from the
 * raw `rows` prop), or open the browser print dialog scoped to that chart.
 *
 * Pass `data` (an array of objects) to enable CSV download; pass `targetRef`
 * (a ref to the chart DOM node) to enable PNG download.
 */
import { useState } from "react";
import { DotsThree, Download } from "@phosphor-icons/react";
import * as htmlToImage from "html-to-image";
import { toast } from "sonner";

function toCsv(rows) {
  if (!rows || rows.length === 0) return "";
  const cols = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const escape = (v) => {
    if (v == null) return "";
    const s = String(v).replace(/"/g, '""');
    return /[",\n]/.test(s) ? `"${s}"` : s;
  };
  return cols.join(",") + "\n" + rows.map((r) => cols.map((c) => escape(r[c])).join(",")).join("\n");
}

export default function ChartExportMenu({ name, targetRef, rows }) {
  const [open, setOpen] = useState(false);

  const downloadPng = async () => {
    if (!targetRef?.current) return toast.error("Chart container not ready");
    try {
      const blob = await htmlToImage.toBlob(targetRef.current, { pixelRatio: 2, backgroundColor: "var(--surface)" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url; a.download = `${name}.png`;
      a.click(); URL.revokeObjectURL(url);
      setOpen(false);
    } catch (e) {
      toast.error("PNG export failed");
    }
  };
  const downloadCsv = () => {
    const csv = toCsv(rows || []);
    if (!csv) return toast.error("No data to export");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${name}.csv`;
    a.click(); URL.revokeObjectURL(url);
    setOpen(false);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-7 h-7 flex items-center justify-center hover:bg-muted"
        aria-label="Export chart"
        data-testid={`chart-export-${name}`}
      ><DotsThree size={18} weight="bold" /></button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-8 z-40 bg-background border-2 border-border-strong shadow-lg w-44 py-1 text-xs">
            <button onClick={downloadPng} className="w-full text-left px-3 py-2 hover:bg-muted flex items-center gap-2"><Download size={12} weight="bold" /> Download PNG</button>
            <button onClick={downloadCsv} className="w-full text-left px-3 py-2 hover:bg-muted flex items-center gap-2"><Download size={12} weight="bold" /> Download CSV</button>
          </div>
        </>
      )}
    </div>
  );
}
