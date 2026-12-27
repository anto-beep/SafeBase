import { useEffect, useState } from "react";
import { toast } from "sonner";
import api from "@/lib/api";

const inp = "h-9 w-full px-2 rounded-md border border-border-strong text-[14px]";

// Account risk matrix: level names and rating bands used for every score.
export function RiskMatrixSettings() {
  const [open, setOpen] = useState(false);
  const [m, setM] = useState(null);
  useEffect(() => { if (open && !m) api.get("/risk-matrix").then((r) => setM(r.data)).catch(() => {}); }, [open, m]);
  const setArr = (k, i, v) => setM((x) => ({ ...x, [k]: x[k].map((y, j) => (j === i ? v : y)) }));
  const setBand = (i, k, v) => setM((x) => ({ ...x, bands: x.bands.map((b, j) => (j === i ? { ...b, [k]: v } : b)) }));
  const save = () => api.put("/risk-matrix", m).then((r) => { setM(r.data); toast.success("Risk matrix saved. New and edited risks use it."); }).catch((e) => toast.error(e?.response?.data?.detail || "Not saved"));
  return (
    <section className="rounded-xl border border-border-subtle bg-surface" data-testid="risk-matrix-settings">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="w-full text-left px-5 py-3 font-semibold flex justify-between" data-testid="risk-matrix-toggle">Your Risk Matrix<span className="text-ink-secondary font-normal">{open ? "Hide" : "Set up the levels and rating bands"}</span></button>
      {open && m && (
        <div className="px-5 pb-5 space-y-4">
          <div className="grid md:grid-cols-2 gap-4">
            {[["likelihood", "Likelihood Levels (1 to 5)"], ["consequence", "Consequence Levels (1 to 5)"]].map(([k, l]) => (
              <div key={k}><p className="text-[14px] font-semibold mb-1">{l}<span className="req-tag">Required</span></p>
                <div className="space-y-1.5">{m[k].map((v, i) => <div key={i} className="flex items-center gap-2"><span className="w-5 font-mono text-[13px]">{i + 1}</span><input className={inp} value={v} onChange={(e) => setArr(k, i, e.target.value)} data-testid={`matrix-${k}-${i}`} /></div>)}</div></div>
            ))}
          </div>
          <div><p className="text-[14px] font-semibold mb-1">Rating Bands (score = likelihood x consequence, up to 25)<span className="req-tag">Required</span></p>
            <div className="grid md:grid-cols-4 gap-2">{m.bands.map((b, i) => (
              <div key={i} className="rounded-md border border-border-subtle p-2"><label className="text-[12px] font-semibold">Up to score<input type="number" min="1" max="25" className={inp} value={b.max} onChange={(e) => setBand(i, "max", e.target.value)} data-testid={`matrix-band-max-${i}`} /></label>
                <label className="text-[12px] font-semibold mt-1 block">Level<input className={inp} value={b.level} onChange={(e) => setBand(i, "level", e.target.value)} data-testid={`matrix-band-level-${i}`} /></label></div>))}</div></div>
          <div className="flex justify-end"><button type="button" onClick={save} className="h-10 px-5 rounded-md bg-brand text-white font-semibold" data-testid="risk-matrix-save">Save Risk Matrix</button></div>
        </div>
      )}
    </section>
  );
}
