/**
 * D4 HEALTHCARE, industry-specific analytics (Phase 4).
 * Backed by `/api/analytics/industry-specific?industry=healthcare&chart=...`.
 */
import { useEffect, useState } from "react";
import api from "@/lib/api";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  Legend, LineChart, Line,
} from "recharts";
import { Warning, Stethoscope } from "@phosphor-icons/react";

function buildParams(period, siteId, customFrom, customTo, extra) {
  const out = { industry: "healthcare", period, site_id: siteId || "all", ...extra };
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

function _fmtHours(h) {
  if (h == null) return "—";
  if (h < 1) return `${Math.round(h * 60)}m`;
  if (h < 48) return `${h.toFixed(1)}h`;
  return `${Math.round(h / 24)}d`;
}

// D4.1
function SirsDashboard(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "sirs_dashboard" }));
  const p1 = data?.p1 || [];
  const p2 = data?.p2 || [];
  const fd = data?.final_due || [];
  const empty = !loading && p1.length === 0 && p2.length === 0 && fd.length === 0;
  const Section = ({ label, items, slaHours, tone }) => (
    <div>
      <div className="flex items-center gap-2 mb-1">
        <div className={`label-eyebrow text-[10px] ${tone}`}>{label}</div>
        <div className="text-[10px] text-muted-foreground">SLA {slaHours}h · {items.length} open</div>
      </div>
      {items.length === 0 ? (
        <div className="text-[11px] text-muted-foreground italic py-1">None open.</div>
      ) : (
        <div className="space-y-0.5">
          {items.slice(0, 5).map((it, i) => (
            <div key={i} className="flex items-center gap-2 px-3 py-1.5 text-xs border-l-2 border-amber-400 bg-amber-50/40">
              <span className="flex-1 truncate">{it.title || it.id}</span>
              <span className="text-[10px] font-bold tabular-nums">{_fmtHours(it.hours_remaining)} left</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
  return (
    <ChartFrame title="D4.1 · SIRS notification dashboard" subtitle="P1 (24h) · P2 (30d) · Final report (60d)" testid="chart-d4-sirs" empty={empty}>
      <div className="space-y-3">
        <Section label="P1, 24h" items={p1} slaHours={24} tone="text-red-700" />
        <Section label="P2, 30d" items={p2} slaHours={720} tone="text-amber-700" />
        <Section label="Final report, 60d" items={fd} slaHours={1440} tone="text-blue-700" />
      </div>
    </ChartFrame>
  );
}

// D4.2
const AHPRA_COLOUR = { current: "var(--success)", expired: "var(--danger)", missing: "var(--ink-muted)", unknown: "var(--warning)" };
function AhpraStatus(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "ahpra_status" }));
  const rows = data?.data || [];
  return (
    <ChartFrame title="D4.2 · AHPRA registration status" subtitle={`${rows.filter((r) => r.status === "current").length} of ${rows.length} clinicians current`} testid="chart-d4-ahpra" empty={!loading && rows.length === 0}>
      <div className="max-h-72 overflow-y-auto space-y-0.5">
        {rows.map((r, i) => (
          <div key={i} className="flex items-center gap-2 px-3 py-2 text-xs border border-border">
            <span className="flex-1">{r.name}</span>
            <span className="text-[10px] font-bold px-2 py-0.5" style={{ backgroundColor: AHPRA_COLOUR[r.status] || "var(--ink)", color: "white" }}>{r.status}</span>
          </div>
        ))}
      </div>
    </ChartFrame>
  );
}

// D4.3
function QiSparklines(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "qi_sparklines" }));
  const axes = data?.axes || [];
  return (
    <ChartFrame title="D4.3 · aged care quality indicators (subset)" subtitle="High-priority QI sparklines · last 6 reporting periods" testid="chart-d4-qi" empty={!loading && axes.length === 0}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {axes.map((a, i) => {
          const series = (a.data || []).map((v, idx) => ({ idx, v }));
          return (
            <div key={i} className="border border-border p-2">
              <div className="text-[11px] font-bold">{a.name}</div>
              <div className="h-16">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={series}>
                    <Line type="monotone" dataKey="v" stroke="var(--ink)" strokeWidth={2} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          );
        })}
      </div>
    </ChartFrame>
  );
}

// D4.4
const RP_TYPES = ["chemical", "environmental", "mechanical", "physical", "seclusion"];
const RP_COLOUR = { chemical: "var(--warning)", environmental: "var(--success)", mechanical: "var(--data-3)", physical: "var(--danger)", seclusion: "var(--data-1)" };
function RestrictivePractices(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "restrictive_practices" }));
  const rows = data?.data || [];
  return (
    <ChartFrame title="D4.4 · Restrictive practices by type" subtitle="Stacked monthly · NDIS quality & safeguards commission" testid="chart-d4-rp" empty={!loading && rows.length === 0}>
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={rows}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border-subtle)" />
          <XAxis dataKey="bucket" fontSize={9} tick={{ fill: "var(--ink-muted)" }} />
          <YAxis fontSize={10} allowDecimals={false} />
          <Tooltip contentStyle={{ fontSize: 12 }} />
          <Legend wrapperStyle={{ fontSize: 10 }} />
          {RP_TYPES.map((t) => (
            <Bar key={t} dataKey={t} stackId="s" fill={RP_COLOUR[t]} name={t} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

export function HealthcareIndustrySection({ industry, period, compareTo, siteId, customFrom, customTo }) {
  if (industry !== "healthcare") return null;
  const p = { period, compareTo, siteId, customFrom, customTo };
  return (
    <div className="pt-2" data-testid="industry-section-healthcare">
      <div className="label-eyebrow text-[10px] mb-3 flex items-center gap-2">
        <span>Section D4 · Healthcare and Aged Care</span>
        <span className="text-[9px] font-normal text-muted-foreground tracking-normal">industry-specific, locked to your account</span>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SirsDashboard {...p} />
        <AhpraStatus {...p} />
        <QiSparklines {...p} />
        <RestrictivePractices {...p} />
      </div>
    </div>
  );
}
