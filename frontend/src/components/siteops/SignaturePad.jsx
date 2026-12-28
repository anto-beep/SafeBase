import { useRef, useState } from "react";

// Finger or mouse signature captured as SVG paths, so the same record works on web and phone.
export function SignaturePad({ onChange, testid = "signature-pad" }) {
  const ref = useRef(null);
  const [paths, setPaths] = useState([]);
  const drawing = useRef(false);
  const pt = (e) => { const r = ref.current.getBoundingClientRect(); return `${Math.round(e.clientX - r.left)} ${Math.round(e.clientY - r.top)}`; };
  const emit = (p) => { setPaths(p); onChange?.(p.length ? { paths: p, width: ref.current?.clientWidth, height: 160 } : null); };
  const down = (e) => { e.preventDefault(); ref.current.setPointerCapture?.(e.pointerId); drawing.current = true; emit([...paths, `M${pt(e)}`]); };
  const move = (e) => { if (!drawing.current) return; const p = [...paths]; p[p.length - 1] += ` L${pt(e)}`; emit(p); };
  const up = () => { drawing.current = false; };
  return (
    <div>
      <svg ref={ref} className="w-full h-[160px] rounded-md border-2 border-dashed border-border-strong bg-white touch-none cursor-crosshair" onPointerDown={down} onPointerMove={move}
        onPointerUp={up} onPointerLeave={up} data-testid={testid} aria-label="Signature area. Draw your signature.">
        {paths.map((d, i) => <path key={i} d={d} fill="none" stroke="#111827" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />)}
        {!paths.length && <text x="50%" y="55%" textAnchor="middle" fill="#9ca3af" fontSize="15">Sign here with your finger or mouse</text>}
      </svg>
      <button type="button" className="mt-2 h-10 px-3 rounded-md border border-border-strong text-[14px] font-semibold" onClick={() => emit([])} data-testid={`${testid}-clear`}>Clear Signature</button>
    </div>
  );
}

export function SignatureView({ sig, className = "h-16" }) {
  if (!sig?.paths?.length) return null;
  return (
    <svg viewBox={`0 0 ${sig.width || 400} 160`} className={`${className} bg-white rounded border border-border-subtle`}>
      {sig.paths.map((d, i) => <path key={i} d={d} fill="none" stroke="#111827" strokeWidth="2.5" />)}
    </svg>
  );
}
