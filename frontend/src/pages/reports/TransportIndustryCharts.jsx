/**
 * D3 TRANSPORT, industry-specific analytics (Phase 4).
 * Backed by `/api/analytics/industry-specific?industry=transport&chart=...`.
 */
import { useEffect, useState } from "react";
import api from "@/lib/api";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  Legend, PieChart, Pie, Cell, RadarChart, PolarGrid, PolarAngleAxis,
  PolarRadiusAxis, Radar,
} from "recharts";
import { Check, X } from "@phosphor-icons/react";

function buildParams(period, siteId, customFrom, customTo, extra) {
  const out = { industry: "transport", period, site_id: siteId || "all", ...extra };
  if (period === "custom") {
    if (customFrom) out.from = customFrom;
    if (customTo) out.to = customTo;
  }
  return out;
}
function useEndpoint(params) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    setLoading(true);
    const sp = new URLSearchParams(params).toString();
    api.get(`/analytics/industry-specific?${sp}`)
      .then((r) => setData(r.data))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [JSON.stringify(params)]); // eslint-disable-line
  return { data, loading };
}
function ChartFrame({ title, subtitle, children, testid, empty }) {
  return (
    <div className="bg-background border border-border p-4" data-testid={testid}>
      <div className="mb-3">
        <div className="label-eyebrow text-[10px]">{title}</div>
        {subtitle && <div className="text-[11px] text-muted-foreground mt-0.5">{subtitle}</div>}
      </div>
      {empty ? <div className="h-48 flex items-center justify-center text-sm text-muted-foreground italic">No data for this period.</div> : children}
    </div>
  );
}

// D3.1
function PretripResults(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "pretrip_results" }));
  const rows = data?.data || [];
  return (
    <ChartFrame title="D3.1 · Pre-trip inspection results" subtitle="Last 14 days · pass vs fail" testid="chart-d3-pretrip" empty={!loading && rows.every((r) => r.pass === 0 && r.fail === 0)}>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={rows}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
          <XAxis dataKey="date" fontSize={9} tick={{ fill: "var(--ink-muted)" }} tickFormatter={(d) => (d || "").slice(5)} />
          <YAxis fontSize={10} allowDecimals={false} />
          <Tooltip contentStyle={{ fontSize: 12 }} />
          <Legend wrapperStyle={{ fontSize: 10 }} />
          <Bar dataKey="pass" stackId="s" name="Pass" fill="var(--success)" />
          <Bar dataKey="fail" stackId="s" name="Fail" fill="var(--danger)" />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

// D3.2
const FLEET_COLOURS = { "On Road": "var(--success)", "Maintenance": "var(--warning)", "OOS": "var(--danger)", "Unscheduled": "var(--ink-muted)" };
function FleetAvailability(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "fleet_availability" }));
  const segs = (data?.segments || []).filter((s) => s.count > 0);
  return (
    <ChartFrame title="D3.2 · Fleet availability" subtitle={`Total fleet: ${data?.total ?? 0}`} testid="chart-d3-fleet" empty={!loading && segs.length === 0}>
      <ResponsiveContainer width="100%" height={220}>
        <PieChart>
          <Pie data={segs} dataKey="count" nameKey="label" innerRadius={50} outerRadius={85} paddingAngle={2}>
            {segs.map((s) => <Cell key={s.label} fill={FLEET_COLOURS[s.label] || "var(--ink)"} />)}
          </Pie>
          <Tooltip contentStyle={{ fontSize: 12 }} />
          <Legend wrapperStyle={{ fontSize: 10 }} />
        </PieChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

// D3.3
function CorRadar(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "cor_radar" }));
  const rows = data?.data || [];
  return (
    <ChartFrame title="D3.3 · Chain of Responsibility radar" subtitle="6-pillar HVNL evidence score (0–100)" testid="chart-d3-cor" empty={!loading && rows.length === 0}>
      <ResponsiveContainer width="100%" height={260}>
        <RadarChart data={rows} outerRadius={90}>
          <PolarGrid stroke="var(--border-subtle)" />
          <PolarAngleAxis dataKey="axis" tick={{ fontSize: 10, fill: "var(--ink-secondary)" }} />
          <PolarRadiusAxis angle={90} domain={[0, 100]} tick={{ fontSize: 9, fill: "var(--ink-muted)" }} />
          <Radar dataKey="score" stroke="var(--data-3)" fill="var(--data-3)" fillOpacity={0.3} />
          <Tooltip contentStyle={{ fontSize: 12 }} />
        </RadarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

// D3.4
function FfdToday(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "ffd_today" }));
  const rows = data?.data || [];
  const signed = rows.filter((r) => r.signed).length;
  return (
    <ChartFrame title="D3.4 · Fit-for-duty declarations today" subtitle={`${signed} of ${rows.length} drivers signed off today`} testid="chart-d3-ffd" empty={!loading && rows.length === 0}>
      <div className="max-h-72 overflow-y-auto space-y-0.5">
        {rows.map((r, i) => (
          <div key={i} className={`flex items-center gap-2 px-3 py-2 text-xs ${r.signed ? "bg-emerald-50 dark:bg-emerald-950/30" : "bg-red-50 dark:bg-red-950/30"}`}>
            {r.signed ? <Check size={14} weight="bold" className="text-emerald-700" /> : <X size={14} weight="bold" className="text-red-700" />}
            <span className="flex-1">{r.worker}</span>
            <span className={`text-[10px] font-bold ${r.signed ? "text-emerald-700" : "text-red-700"}`}>{r.signed ? "SIGNED" : "MISSING"}</span>
          </div>
        ))}
      </div>
    </ChartFrame>
  );
}

export function TransportIndustrySection({ industry, period, compareTo, siteId, customFrom, customTo }) {
  if (industry !== "transport") return null;
  const p = { period, compareTo, siteId, customFrom, customTo };
  return (
    <div className="pt-2" data-testid="industry-section-transport">
      <div className="label-eyebrow text-[10px] mb-3 flex items-center gap-2">
        <span>Section D3 · Transport and Logistics</span>
        <span className="text-[9px] font-normal text-muted-foreground tracking-normal">industry-specific, locked to your account</span>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <PretripResults {...p} />
        <FleetAvailability {...p} />
        <CorRadar {...p} />
        <FfdToday {...p} />
      </div>
    </div>
  );
}
