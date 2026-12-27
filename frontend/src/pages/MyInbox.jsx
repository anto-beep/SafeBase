import { useEffect, useMemo, useState } from "react";
import { titleCase } from "@/lib/titleCase";
import { Link } from "react-router-dom";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import {
  Tray as Inbox, Warning, ListChecks, ShieldWarning, ArrowSquareOut, Clock,
} from "@phosphor-icons/react";
import { personLabel } from "@/components/PeoplePicker";

/**
 * "Mentioned me" inbox, single "what's mine?" view that aggregates CAPA,
 * risk-owner, risk actions, and incident actions assigned to the current user.
 */
export default function MyInbox() {
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState({ total: 0, open: 0, overdue: 0, by_kind: {} });
  const [filter, setFilter] = useState("all");

  const load = async () => {
    try {
      const [r, s] = await Promise.all([
        api.get("/me/inbox"),
        api.get("/me/inbox/summary"),
      ]);
      setItems(Array.isArray(r.data) ? r.data : []);
      setSummary(s.data || {});
    } catch (e) { /* */ }
  };
  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => {
    if (filter === "all") return items;
    if (filter === "overdue") {
      const now = new Date().toISOString();
      return items.filter((i) => i.due_date && i.due_date < now && i.status !== "closed");
    }
    return items.filter((i) => i.kind === filter);
  }, [items, filter]);

  return (
    <div className="space-y-6" data-testid="inbox-page">
      <div className="border-b border-border pb-4">
        <h1 className="font-display text-4xl font-semibold mt-2 flex items-center gap-3" data-testid="inbox-title">
          <Inbox size={30} className="text-warning" aria-hidden="true" />My Inbox
        </h1>
        <p className="text-muted-foreground mt-2 text-[15px]">
          Every CAPA, risk and incident action assigned to you across this account, in one view.
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3" data-testid="inbox-stats">
        <Stat shade={0} label="Total" value={summary.total} icon={<Inbox weight="bold" />} />
        <Stat shade={1} label="Open" value={summary.open} icon={<ListChecks className="text-blue-600" weight="bold" />} />
        <Stat shade={2} label="Overdue" value={summary.overdue} icon={<Warning className="text-red-600" weight="bold" />} red={summary.overdue > 0} />
        <Stat shade={4} label="Risk actions" value={(summary.by_kind?.risk_action || 0) + (summary.by_kind?.risk_owner || 0)} icon={<ShieldWarning weight="bold" />} />
      </div>

      {/* Filter pills */}
      <div className="flex flex-wrap gap-2 border-b border-border pb-3" data-testid="inbox-filters">
        {[
          ["all", "All"],
          ["overdue", "Overdue"],
          ["capa", "CAPA"],
          ["risk_owner", "Risks I own"],
          ["risk_action", "Risk Actions"],
          ["incident_corrective_action", "Incident Actions"],
        ].map(([key, label]) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            className={`text-xs px-3 py-1.5 border transition-colors ${
              filter === key
                ? "border-border-strong bg-brand text-white"
                : "border-border bg-background hover:border-border-strong"
            }`}
            data-testid={`inbox-filter-${key}`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* List */}
      <div className="space-y-2" data-testid="inbox-list">
        {filtered.length === 0 && (
          <div className="text-sm text-muted-foreground italic py-12 text-center border border-dashed border-border">
            Nothing assigned to you in this view. Good to go.
          </div>
        )}
        {filtered.map((it) => {
          const overdue = it.due_date && it.due_date < new Date().toISOString() && it.status !== "closed";
          return (
            <div key={`${it.kind}-${it.id}`} className="border border-border bg-background p-3 flex items-start gap-3" data-testid={`inbox-item-${it.id}`}>
              <KindIcon kind={it.kind} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="font-bold text-sm truncate">{it.title}</div>
                  <span className="text-[9px] bg-muted text-muted-foreground px-1.5 py-0.5">
                    {it.kind.replace(/_/g, " ")}
                  </span>
                  {it.priority && (
                    <span className={`text-[9px] px-1.5 py-0.5 ${
                      it.priority === "critical" || it.priority === "high" ? "bg-red-100 text-red-800"
                      : it.priority === "medium" ? "bg-amber-100 text-amber-800"
                      : "bg-muted text-muted-foreground"
                    }`}>{it.priority}</span>
                  )}
                </div>
                <div className="text-xs text-muted-foreground mt-1">
                  {it.linked_entity_label && <span>{it.linked_entity_label} · </span>}
                  Assigned to {personLabel(it.assigned_to)}
                  {it.due_date && (
                    <span className={overdue ? "text-red-600 font-bold ml-2" : "ml-2"}>
                      <Clock size={10} className="inline -mt-0.5 mr-0.5" />
                      Due {new Date(it.due_date).toLocaleDateString("en-AU")}
                      {overdue && " · overdue"}
                    </span>
                  )}
                </div>
              </div>
              <Link
                to={it.open_url}
                className="text-xs underline shrink-0"
                data-testid={`inbox-open-${it.id}`}
              >
                Open <ArrowSquareOut size={11} className="inline -mt-0.5" />
              </Link>
            </div>
          );
        })}
      </div>
    </div>
  );
}


function Stat({ label, value, icon, red, shade = 0 }) {
  return (
    <div className={`sb-tile sb-tile-${red ? 3 : shade} rounded-lg p-4 flex items-center gap-3 shadow-xs`}>
      <div className="shrink-0">{icon}</div>
      <div>
        <div className="text-3xl font-display font-semibold">{value}</div>
        <div className="text-[14px] font-semibold text-ink-secondary">{titleCase(label)}</div>
      </div>
    </div>
  );
}

function KindIcon({ kind }) {
  if (kind === "capa") return <ListChecks size={20} weight="bold" className="text-amber-600 mt-0.5" />;
  if (kind === "risk_owner" || kind === "risk_action") return <ShieldWarning size={20} weight="bold" className="text-blue-600 mt-0.5" />;
  return <Warning size={20} weight="bold" className="text-red-600 mt-0.5" />;
}
