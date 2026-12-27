/**
 * D1 TRADES, industry-specific charts (Phase 4, trades only).
 *
 * Each chart hits `/api/analytics/industry-specific?industry=trades&chart=...`
 * which enforces a 403 if the user's account industry ≠ trades. The wrapper
 * <TradesIndustrySection /> reads the account's industry from the KPI payload
 * and only mounts when it equals "trades".
 */
import { useEffect, useState } from "react";
import api from "@/lib/api";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line, Legend, Cell,
} from "recharts";
import { Check, X } from "@phosphor-icons/react";

function buildParams(period, siteId, customFrom, customTo, extra) {
  const out = { industry: "trades", period, site_id: siteId || "all", ...extra };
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
      <div className="mb-3"><div className="label-eyebrow text-[10px]">{title}</div>
        {subtitle && <div className="text-[11px] text-muted-foreground mt-0.5">{subtitle}</div>}</div>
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

// D1.1
function SwmsByHrcw(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "swms_by_hrcw" }));
  const rows = data?.data || [];
  return (
    <ChartFrame title="D1.1 · SWMS coverage by HRCW category" subtitle={`${data?.covered ?? 0} of ${data?.total ?? 19} categories covered`} testid="chart-d1-swms-hrcw" empty={!loading && rows.length === 0}>
      <div className="max-h-80 overflow-y-auto space-y-0.5">
        {rows.map((r, i) => (
          <div key={i} className={`flex items-center gap-2 px-3 py-2 text-xs ${r.covered ? "bg-emerald-50 dark:bg-emerald-950/30" : "bg-red-50 dark:bg-red-950/30"}`}>
            {r.covered ? <Check size={14} weight="bold" className="text-emerald-700" /> : <X size={14} weight="bold" className="text-red-700" />}
            <span className="flex-1">{r.category}</span>
            <span className={`text-[10px] font-bold ${r.covered ? "text-emerald-700" : "text-red-700"}`}>{r.covered ? `${r.count} SWMS` : "GAP"}</span>
          </div>
        ))}
      </div>
    </ChartFrame>
  );
}

// D1.2
function WhiteCardCurrency(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "white_card_currency" }));
  return (
    <ChartFrame title="D1.2 · White Card currency" subtitle={`${data?.current ?? 0} of ${data?.workers ?? 0} workers with a current card`} testid="chart-d1-white-card" empty={!loading && (data?.workers ?? 0) === 0}>
      <Gauge pct={data?.pct ?? 0} subtitle="current" />
    </ChartFrame>
  );
}

// D1.3
function HRWLRegister(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "hrwl_register" }));
  const rows = data?.data || [];
  return (
    <ChartFrame title="D1.3 · HRWL register by licence type" subtitle="Current · expiring ≤30d · expired" testid="chart-d1-hrwl" empty={!loading && rows.every((r) => r.total === 0)}>
      <ResponsiveContainer width="100%" height={Math.max(180, rows.length * 36)}>
        <BarChart data={rows} layout="vertical">
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
          <XAxis type="number" fontSize={10} allowDecimals={false} />
          <YAxis dataKey="type" type="category" fontSize={10} width={100} tick={{ fill: "var(--ink-muted)" }} />
          <Tooltip contentStyle={{ fontSize: 12 }} />
          <Legend wrapperStyle={{ fontSize: 10 }} />
          <Bar dataKey="current" stackId="s" fill="var(--success)" />
          <Bar dataKey="expiring" stackId="s" fill="var(--warning)" />
          <Bar dataKey="expired" stackId="s" fill="var(--danger)" />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

// D1.4
function PlantInspection(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "plant_inspection" }));
  return (
    <ChartFrame title="D1.4 · Plant inspection compliance" subtitle={`${data?.current ?? 0} of ${data?.total ?? 0} items with current prestart`} testid="chart-d1-plant" empty={!loading && (data?.total ?? 0) === 0}>
      <Gauge pct={data?.pct ?? 0} subtitle="current" />
    </ChartFrame>
  );
}

// D1.5
function ToolboxCompletion(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "toolbox_completion" }));
  const rows = data?.data || [];
  return (
    <ChartFrame title="D1.5 · Toolbox talk completion rate" subtitle="Last 12 ISO weeks · scheduled vs completed" testid="chart-d1-toolbox" empty={!loading && rows.every((r) => r.scheduled === 0)}>
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={rows}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
          <XAxis dataKey="bucket" fontSize={9} tick={{ fill: "var(--ink-muted)" }} />
          <YAxis fontSize={10} allowDecimals={false} />
          <Tooltip contentStyle={{ fontSize: 12 }} />
          <Legend wrapperStyle={{ fontSize: 10 }} />
          <Line type="monotone" dataKey="scheduled" stroke="var(--ink-muted)" strokeWidth={2} dot={{ r: 3 }} />
          <Line type="monotone" dataKey="completed" stroke="var(--success)" strokeWidth={2} dot={{ r: 3 }} />
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

// D1.6
function SubcontractorCompliance(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "subcontractor_compliance" }));
  const rows = data?.data || [];
  const cols = ["insurance", "swms", "induction", "credentials"];
  return (
    <ChartFrame title="D1.6 · Subcontractor compliance heatmap" subtitle="Green = current, red = gap" testid="chart-d1-subs" empty={!loading && rows.length === 0}>
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead><tr><th className="px-2 py-1 text-left text-[10px] text-muted-foreground">Subcontractor</th>{cols.map((c) => <th key={c} className="px-2 py-1 text-[10px] text-muted-foreground">{c}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={i} className="border-t border-border">
              <td className="px-2 py-1 font-bold">{r.name}</td>
              {cols.map((c) => <td key={c} className="px-2 py-1 text-center text-ink-inverse font-bold" style={{ backgroundColor: r[c] ? "var(--success)" : "var(--danger)" }}>{r[c] ? "✓" : "✕"}</td>)}
            </tr>
          ))}</tbody>
        </table>
      </div>
    </ChartFrame>
  );
}

// D1.7
function IncidentsByHrcw(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "incidents_by_hrcw" }));
  const rows = data?.data || [];
  return (
    <ChartFrame title="D1.7 · Incidents by HRCW category" testid="chart-d1-incidents-hrcw" empty={!loading && rows.length === 0}>
      <ResponsiveContainer width="100%" height={Math.max(180, rows.length * 28)}>
        <BarChart data={rows} layout="vertical">
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
          <XAxis type="number" fontSize={10} allowDecimals={false} />
          <YAxis dataKey="category" type="category" fontSize={9} width={210} tick={{ fill: "var(--ink-muted)" }} />
          <Tooltip contentStyle={{ fontSize: 12 }} />
          <Bar dataKey="count" fill="var(--data-3)" />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

export function TradesIndustrySection({ industry, period, compareTo, siteId, customFrom, customTo }) {
  if (industry !== "trades") return null;
  const p = { period, compareTo, siteId, customFrom, customTo };
  return (
    <div className="pt-2" data-testid="industry-section-trades">
      <div className="label-eyebrow text-[10px] mb-3 flex items-center gap-2">
        <span>Section D1 · Trades and Construction</span>
        <span className="text-[9px] font-normal text-muted-foreground tracking-normal">industry-specific, locked to your account</span>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SwmsByHrcw {...p} />
        <WhiteCardCurrency {...p} />
        <HRWLRegister {...p} />
        <PlantInspection {...p} />
        <ToolboxCompletion {...p} />
        <SubcontractorCompliance {...p} />
        <IncidentsByHrcw {...p} />
      </div>
    </div>
  );
}
