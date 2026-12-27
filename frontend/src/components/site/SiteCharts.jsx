import { useMemo } from "react";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine, BarChart, Bar, LabelList, Legend } from "recharts";
import { SEGMENTS, priceFor, money, unitWord } from "@/lib/pricing";

const STROKE = { essential: { c: "#3730a3", d: "0" }, professional: { c: "#047857", d: "8 4" }, enterprise: { c: "#9a3412", d: "2 3" } };
const axis = { fontSize: 12, fill: "#2c3748" };

function curve(segKey, sites, top) {
  const step = Math.max(1, Math.round(top / 40));
  const rows = [];
  for (let q = 1; q <= top; q += step) {
    const row = { q };
    SEGMENTS[segKey].tiers.forEach((t) => { const p = priceFor(segKey, t.key, q, sites); row[t.key] = p.eligible ? p.monthly : null; });
    rows.push(row);
  }
  return rows;
}

export function PlanPriceChart({ segKey, sites = 1, qty, testid = "plan-price-chart", title }) {
  const seg = SEGMENTS[segKey];
  const top = Math.max(seg.tiers[2].incl * 2, Math.min(seg.cap, (qty || 1) * 2));
  const data = useMemo(() => curve(segKey, sites, top), [segKey, sites, top]);
  return (
    <figure className="rounded-[20px] bg-surface border border-border-subtle p-5 md:p-7 shadow-sm sb-chart" data-testid={testid}>
      <figcaption className="font-display font-semibold text-[20px]">{title || `Monthly price by number of ${seg.units}`}</figcaption>
      <p className="text-[14px] text-ink-secondary mt-1">Drawn from the same published rates as the plan cards. Solid, dashed and dotted lines mark the three plans.</p>
      <div className="h-[300px] mt-4">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 28, right: 16, left: 8, bottom: 8 }}>
            <CartesianGrid stroke="#e5e7eb" strokeDasharray="3 3" />
            <XAxis dataKey="q" tick={axis} minTickGap={28} label={{ value: seg.units, position: "insideBottom", offset: -4, ...axis }} />
            <YAxis tick={axis} tickFormatter={(v) => `A$${v >= 1000 ? `${Math.round(v / 100) / 10}k` : v}`} width={64} />
            <Tooltip formatter={(v, n) => [money(v), n[0].toUpperCase() + n.slice(1)]} labelFormatter={(q) => `${q} ${unitWord(seg, q)}`} />
            <Legend formatter={(v) => v[0].toUpperCase() + v.slice(1)} />
            {qty && qty <= top && <ReferenceLine x={data.reduce((a, r) => (Math.abs(r.q - qty) < Math.abs(a - qty) ? r.q : a), 1)} stroke="#16202b" strokeDasharray="4 2" label={{ value: `You: ${qty}`, position: "top", ...axis }} />}
            {seg.tiers.map((t) => <Line key={t.key} type="linear" dataKey={t.key} stroke={STROKE[t.key].c} strokeDasharray={STROKE[t.key].d} strokeWidth={2.5} dot={false} connectNulls={false} isAnimationActive animationDuration={900} />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

export function StartingPriceChart() {
  const data = Object.values(SEGMENTS).map((s) => ({ name: s.label, price: s.tiers[0].base, unit: `${s.tiers[0].incl} ${unitWord(s, s.tiers[0].incl)}` }));
  return (
    <figure className="rounded-[20px] bg-surface border border-border-subtle p-5 md:p-7 shadow-sm sb-chart" data-testid="home-starting-price-chart">
      <figcaption className="font-display font-semibold text-[20px]">Published starting price by industry</figcaption>
      <p className="text-[14px] text-ink-secondary mt-1">Essential plan, a month, before GST. Every figure is on the pricing page.</p>
      <div className="h-[320px] mt-4">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 72, left: 8, bottom: 4 }}>
            <CartesianGrid stroke="#e5e7eb" strokeDasharray="3 3" horizontal={false} />
            <XAxis type="number" tick={axis} tickFormatter={(v) => `A$${v}`} />
            <YAxis type="category" dataKey="name" tick={axis} width={150} />
            <Tooltip formatter={(v, _n, p) => [`${money(v)} including ${p.payload.unit}`, "From"]} />
            <Bar dataKey="price" fill="#4338ca" radius={[0, 6, 6, 0]} animationDuration={1100}>
              <LabelList dataKey="price" position="right" formatter={(v) => money(v)} style={{ fontSize: 13, fill: "#16202b", fontWeight: 600 }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
