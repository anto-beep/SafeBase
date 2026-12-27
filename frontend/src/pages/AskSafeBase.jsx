import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { ChatCircleText, MagnifyingGlass } from "@phosphor-icons/react";
import api from "@/lib/api";
import { fmtDate } from "@/lib/notify";
import { titleCase } from "@/lib/titleCase";

const EXAMPLES = ["How many open incidents this month?", "Overdue corrective actions", "Expired credentials", "Credentials expiring soon", "High risks", "Risks overdue for review", "Incidents in the last 90 days"];

function Answer({ a, onAsk }) {
  if (a.kind === "clarify") return (
    <section className="surface-card p-6 border-2 border-amber-300" data-testid="ask-clarify">
      <p className="text-[16px]">{a.message}</p>
      <div className="mt-3 flex flex-wrap gap-2">{a.suggestions.map((s) => <button key={s} type="button" onClick={() => onAsk(s)} className="h-9 px-3 rounded-full border border-border-strong text-[14px] font-semibold hover:bg-brand-50" data-testid={`ask-suggest-${s}`}>{s}</button>)}</div>
    </section>
  );
  return (
    <section className="surface-card p-6 space-y-4" data-testid="ask-answer">
      <div className="flex items-end gap-4 flex-wrap">
        <span className="font-display text-6xl font-semibold leading-none" data-testid="ask-value">{a.value}</span>
        <span className="text-[18px] font-semibold pb-1">{a.label}</span>
        <Link to={a.path} className="ml-auto h-10 px-4 inline-flex items-center rounded-md bg-brand text-white font-semibold" data-testid="ask-open-register">Open the Register</Link>
      </div>
      <p className="rounded-md bg-surface-sunken px-3 py-2 text-[14px]" data-testid="ask-interpretation"><strong>How this was worked out:</strong> {a.interpretation}</p>
      {a.empty_reason && <p className="text-[15px] font-semibold" data-testid="ask-unknown">{a.empty_reason}</p>}
      {a.record_count > 0 && (
        <div>
          <p className="text-[14px] font-semibold mb-2" data-testid="ask-record-count">The {a.record_count} records behind this number</p>
          <div className="overflow-x-auto"><table className="w-full text-[14px]"><thead><tr className="text-left border-b border-border-strong bg-surface-sunken">{["Record", "Title", "Status", "Site", "Date"].map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
            <tbody>{a.records.map((r) => <tr key={r.id} className="border-b border-border-subtle" data-testid={`ask-rec-${r.id}`}><td className="px-3 py-2 font-mono text-[12px]">{r.number || r.id}</td><td className="px-3 py-2">{r.title}</td><td className="px-3 py-2">{r.status ? titleCase(String(r.status).replace(/_/g, " ")) : "-"}</td><td className="px-3 py-2">{r.site || "-"}</td><td className="px-3 py-2 whitespace-nowrap">{fmtDate(r.date)}</td></tr>)}</tbody></table></div>
        </div>
      )}
      <p className="text-[12px] text-ink-secondary">Answer {a.answer_id}. Counted by fixed rules, not by AI, and logged with the question, filters and record IDs.</p>
    </section>
  );
}

export default function AskSafeBase() {
  const [q, setQ] = useState("");
  const [a, setA] = useState(null);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState([]);
  const loadLog = () => api.get("/ask/log").then((r) => setLog(r.data || [])).catch(() => {});
  useEffect(() => { loadLog(); }, []);
  const ask = async (text) => {
    const question = (text ?? q).trim();
    if (!question) return;
    setQ(question); setBusy(true);
    try { setA((await api.post("/ask", { question })).data); loadLog(); } catch (e) { toast.error(e?.response?.data?.detail || "No answer"); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-6" data-testid="ask-page">
      <div className="border-b-2 border-border-strong pb-5">
        <div className="label-eyebrow">Insight</div>
        <h1 className="font-display text-4xl font-semibold mt-1 flex items-center gap-3"><ChatCircleText size={36} />Ask SafeBase</h1>
        <p className="text-ink-secondary mt-1">Ask about your own records. Every number comes from a fixed list of measures and links to the exact records behind it.</p>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); ask(); }} className="flex gap-2" data-no-draft="1">
        <div className="relative flex-1"><MagnifyingGlass size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-secondary" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="For example: How many open incidents at Parramatta this month?" className="w-full h-12 pl-10 pr-3 rounded-md border-2 border-border-strong text-[16px]" data-testid="ask-input" /></div>
        <button type="submit" disabled={busy} className="h-12 px-6 rounded-md bg-brand text-white font-semibold" data-testid="ask-submit">{busy ? "Working…" : "Ask"}</button>
      </form>
      <div className="flex flex-wrap gap-2">{EXAMPLES.map((x) => <button key={x} type="button" onClick={() => ask(x)} className="h-9 px-3 rounded-full border border-border-subtle text-[14px] hover:bg-brand-50" data-testid={`ask-example-${x}`}>{x}</button>)}</div>
      {a && <Answer a={a} onAsk={ask} />}
      {log.length > 0 && (
        <section className="surface-card p-5" data-testid="ask-log">
          <h2 className="font-display text-[20px] font-semibold">Recent Questions</h2>
          <ul className="mt-2 divide-y divide-border-subtle text-[14px]">{log.slice(0, 10).map((l) => <li key={l.answer_id} className="py-2 flex flex-wrap gap-3"><button type="button" className="font-semibold hover:underline text-left" onClick={() => ask(l.question)}>{l.question}</button><span className="text-ink-secondary">{l.kind === "metric" ? `${l.value} · ${l.metric}` : "Not in catalogue"} · {l.user} · {fmtDate(l.at)}</span></li>)}</ul>
        </section>
      )}
    </div>
  );
}
