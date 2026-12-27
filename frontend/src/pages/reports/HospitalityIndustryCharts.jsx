/**
 * D2 HOSPITALITY, industry-specific analytics (Phase 4).
 * Backed by `/api/analytics/industry-specific?industry=hospitality&chart=...`.
 */
import { useEffect, useState } from "react";
import api from "@/lib/api";
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend, ComposedChart, Area,
} from "recharts";
import { Check, X, Thermometer, ForkKnife, ListChecks, Buildings } from "@phosphor-icons/react";

function buildParams(period, siteId, customFrom, customTo, extra) {
  const out = { industry: "hospitality", period, site_id: siteId || "all", ...extra };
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
function Gauge({ pct, subtitle }) {
  const colour = pct >= 90 ? "var(--success)" : pct >= 70 ? "var(--warning)" : "var(--danger)";
  return (
    <div className="flex items-center justify-center h-40">
      <div className="relative w-40 h-40">
        <svg viewBox="0 0 36 36" className="-rotate-90 w-full h-full">
          <circle cx="18" cy="18" r="16" fill="none" stroke="var(--border-subtle)" strokeWidth="3" />
          <circle cx="18" cy="18" r="16" fill="none" stroke={colour} strokeWidth="3" strokeDasharray={`${pct} 100`} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <div className="font-display text-3xl font-semibold">{pct}%</div>
          {subtitle && <div className="text-[10px] text-muted-foreground mt-1">{subtitle}</div>}
        </div>
      </div>
    </div>
  );
}

// D2.1
function TempMonitoring(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "temp_monitoring" }));
  const rows = data?.data || [];
  return (
    <ChartFrame title="D2.1 · Temperature monitoring compliance" subtitle="Last 12 ISO weeks · % in-range + breach count" testid="chart-d2-temp" empty={!loading && rows.every((r) => r.compliance_pct === 0 && r.breaches === 0)}>
      <ResponsiveContainer width="100%" height={220}>
        <ComposedChart data={rows}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
          <XAxis dataKey="bucket" fontSize={9} tick={{ fill: "var(--ink-muted)" }} />
          <YAxis yAxisId="l" fontSize={10} unit="%" domain={[0, 100]} />
          <YAxis yAxisId="r" orientation="right" fontSize={10} allowDecimals={false} />
          <Tooltip contentStyle={{ fontSize: 12 }} />
          <Legend wrapperStyle={{ fontSize: 10 }} />
          <Area yAxisId="l" type="monotone" dataKey="compliance_pct" name="Compliance %" stroke="var(--success)" fill="var(--success)" fillOpacity={0.18} />
          <Bar yAxisId="r" dataKey="breaches" name="Breaches" fill="var(--danger)" />
        </ComposedChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

// D2.2
function FSSCoverage(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "fss_coverage" }));
  return (
    <ChartFrame title="D2.2 · food safety supervisor coverage" subtitle={`${data?.current ?? 0} of ${data?.workers ?? 0} workers with a current FSS certificate`} testid="chart-d2-fss" empty={!loading && (data?.workers ?? 0) === 0}>
      <Gauge pct={data?.pct ?? 0} subtitle="current FSS" />
    </ChartFrame>
  );
}

// D2.3
function HACCPCompletion(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "haccp_completion" }));
  return (
    <ChartFrame title="D2.3 · HACCP task completion" subtitle={`${data?.current ?? 0} of ${data?.total ?? 0} CCP tasks completed`} testid="chart-d2-haccp" empty={!loading && (data?.total ?? 0) === 0}>
      <Gauge pct={data?.pct ?? 0} subtitle="completed" />
    </ChartFrame>
  );
}

// D2.4
function CouncilReadiness(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "council_readiness" }));
  const items = data?.items || {};
  const LABELS = {
    fss: "FSS certificate current",
    temp_logs: "Temperature logs uploaded",
    cleaning: "Cleaning schedule on file",
    haccp: "HACCP plan documented",
    allergen: "Allergen / PEAL matrix on file",
  };
  const empty = !loading && Object.keys(items).length === 0;
  return (
    <ChartFrame title="D2.4 · Council inspection readiness" subtitle={`Readiness score: ${data?.pct ?? 0}%`} testid="chart-d2-council" empty={empty}>
      <div className="space-y-1">
        {Object.entries(LABELS).map(([k, lbl]) => (
          <div key={k} className={`flex items-center gap-2 px-3 py-2 text-xs ${items[k] ? "bg-emerald-50 dark:bg-emerald-950/30" : "bg-red-50 dark:bg-red-950/30"}`}>
            {items[k] ? <Check size={14} weight="bold" className="text-emerald-700" /> : <X size={14} weight="bold" className="text-red-700" />}
            <span className="flex-1">{lbl}</span>
            <span className={`text-[10px] font-bold ${items[k] ? "text-emerald-700" : "text-red-700"}`}>{items[k] ? "READY" : "MISSING"}</span>
          </div>
        ))}
      </div>
    </ChartFrame>
  );
}

export function HospitalityIndustrySection({ industry, period, compareTo, siteId, customFrom, customTo }) {
  if (industry !== "hospitality") return null;
  const p = { period, compareTo, siteId, customFrom, customTo };
  return (
    <div className="pt-2" data-testid="industry-section-hospitality">
      <div className="label-eyebrow text-[10px] mb-3 flex items-center gap-2">
        <span>Section D2 · hospitality</span>
        <span className="text-[9px] font-normal text-muted-foreground tracking-normal">industry-specific, locked to your account</span>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <TempMonitoring {...p} />
        <FSSCoverage {...p} />
        <HACCPCompletion {...p} />
        <CouncilReadiness {...p} />
      </div>
    </div>
  );
}
