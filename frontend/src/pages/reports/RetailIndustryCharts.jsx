/**
 * D5 RETAIL — industry-specific analytics (Phase 4).
 * Backed by `/api/analytics/industry-specific?industry=retail&chart=...`.
 */
import { useEffect, useState } from "react";
import api from "@/lib/api";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  Legend,
} from "recharts";
import { Check, X, Warning } from "@phosphor-icons/react";

function buildParams(period, siteId, customFrom, customTo, extra) {
  const out = { industry: "retail", period, site_id: siteId || "all", ...extra };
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

// D5.1
function LoneWorkerStatus(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "lone_worker_status" }));
  const rows = data?.data || [];
  return (
    <ChartFrame title="D5.1 · Active lone-worker sessions" subtitle={`${rows.length} session(s) currently open`} testid="chart-d5-lone-worker" empty={!loading && rows.length === 0}>
      <div className="max-h-72 overflow-y-auto space-y-0.5">
        {rows.map((r, i) => (
          <div key={i} className="flex items-center gap-2 px-3 py-2 text-xs border-l-2 border-purple-500 bg-purple-50/40">
            <span className="flex-1 truncate">{r.worker_name || r.user_name || r.user_id || "Worker"}</span>
            <span className="text-[10px] text-muted-foreground tabular-nums">{(r.started_at || r.last_checkin_at || "").slice(11, 16) || "—"}</span>
            <span className="text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 bg-purple-700 text-white">{r.status || "active"}</span>
          </div>
        ))}
      </div>
    </ChartFrame>
  );
}

// D5.2
function CustomerInjuryTrends(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "customer_injury_trends" }));
  const rows = data?.data || [];
  return (
    <ChartFrame title="D5.2 · Customer / public injury trends" subtitle="Monthly count · last 12 months" testid="chart-d5-customer-injuries" empty={!loading && rows.length === 0}>
      <ResponsiveContainer width="100%" height={220}>
        <LineChart data={rows}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
          <XAxis dataKey="bucket" fontSize={9} tick={{ fill: "#6B7280" }} />
          <YAxis fontSize={10} allowDecimals={false} />
          <Tooltip contentStyle={{ fontSize: 12 }} />
          <Legend wrapperStyle={{ fontSize: 10 }} />
          <Line type="monotone" dataKey="count" stroke="#DC2626" strokeWidth={2} dot={{ r: 3 }} name="Customer incidents" />
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

// D5.3
const RETAIL_COLS = [
  { k: "compliance", label: "Compliance" },
  { k: "incidents", label: "Incidents" },
  { k: "credentials", label: "Credentials" },
  { k: "training", label: "Training" },
  { k: "lone_worker", label: "Lone-worker" },
  { k: "audit", label: "Audit" },
];
function ragColour(v) {
  if (v == null) return "#E5E7EB";
  if (v >= 80) return "#10B981";
  if (v >= 60) return "#F59E0B";
  return "#DC2626";
}
function MultiStoreHeatmap(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "multi_store_heatmap" }));
  const rows = data?.rows || [];
  return (
    <ChartFrame title="D5.3 · Multi-store compliance heatmap" subtitle="Site × metric · green ≥80, amber ≥60, red <60" testid="chart-d5-multi-store" empty={!loading && rows.length === 0}>
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr>
              <th className="px-2 py-1 text-left text-[10px] uppercase tracking-widest text-muted-foreground">Site</th>
              {RETAIL_COLS.map((c) => (
                <th key={c.k} className="px-2 py-1 text-[10px] uppercase tracking-widest text-muted-foreground">{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-t border-border">
                <td className="px-2 py-1 font-bold">{r.site}</td>
                {RETAIL_COLS.map((c) => (
                  <td key={c.k} className="px-2 py-1 text-center text-white font-bold tabular-nums" style={{ backgroundColor: ragColour(r[c.k]) }}>{r[c.k] ?? "—"}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ChartFrame>
  );
}

// D5.4
function AgeRestrictedSales(p) {
  const { data, loading } = useEndpoint(buildParams(p.period, p.siteId, p.customFrom, p.customTo, { chart: "age_restricted_sales" }));
  const empty = !loading && data == null;
  const Row = ({ label, ok, note }) => (
    <div className={`flex items-center gap-2 px-3 py-2 text-xs ${ok ? "bg-emerald-50 dark:bg-emerald-950/30" : "bg-red-50 dark:bg-red-950/30"}`}>
      {ok ? <Check size={14} weight="bold" className="text-emerald-700" /> : <X size={14} weight="bold" className="text-red-700" />}
      <span className="flex-1">{label}</span>
      <span className={`text-[10px] font-bold ${ok ? "text-emerald-700" : "text-red-700"}`}>{note}</span>
    </div>
  );
  return (
    <ChartFrame title="D5.4 · Age-restricted sales readiness" subtitle="RSA · Tobacco · Vaping" testid="chart-d5-age-restricted" empty={empty}>
      <div className="space-y-1">
        <Row label="RSA — Responsible Service of Alcohol" ok={!!data?.rsa_current} note={data?.rsa_current ? "CURRENT" : "MISSING"} />
        <Row label="Tobacco retailer licence" ok={!!data?.tobacco_current} note={data?.tobacco_current ? "CURRENT" : "MISSING"} />
        <div className="flex items-center gap-2 px-3 py-2 text-xs bg-amber-50 dark:bg-amber-950/30">
          <Warning size={14} weight="bold" className="text-amber-700" />
          <span className="flex-1">Vaping — Therapeutic Goods (Vaping Reforms) Act 2024</span>
          <span className="text-[10px] font-bold text-amber-700">PRESCRIPTION ONLY</span>
        </div>
      </div>
    </ChartFrame>
  );
}

export function RetailIndustrySection({ industry, period, compareTo, siteId, customFrom, customTo }) {
  if (industry !== "retail") return null;
  const p = { period, compareTo, siteId, customFrom, customTo };
  return (
    <div className="pt-2" data-testid="industry-section-retail">
      <div className="label-eyebrow text-[10px] mb-3 flex items-center gap-2">
        <span>Section D5 · Retail</span>
        <span className="text-[9px] font-normal text-muted-foreground tracking-normal">— industry-specific, locked to your account</span>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <LoneWorkerStatus {...p} />
        <CustomerInjuryTrends {...p} />
        <MultiStoreHeatmap {...p} />
        <AgeRestrictedSales {...p} />
      </div>
    </div>
  );
}
