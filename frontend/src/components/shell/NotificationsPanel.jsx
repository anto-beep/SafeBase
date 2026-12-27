import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, Check } from "@phosphor-icons/react";
import api from "@/lib/api";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const WAITING_TYPES = new Set(["sent", "awaiting_signature", "awaiting_approval", "invite_sent"]);

function Group({ title, items, onDone, testid }) {
  return (
    <section data-testid={testid}>
      <h3 className="sidebar-group-header px-4 pt-3 pb-1">{title}</h3>
      {items.length === 0 && <p className="px-4 pb-2 text-[13px] text-ink-muted">Nothing here.</p>}
      {items.map((n) => (
        <div key={n.notification_id || n.id} className="px-4 py-2 flex gap-3 items-start border-b border-border-subtle last:border-0">
          <div className="flex-1 min-w-0">
            <p className="text-[13.5px] font-medium truncate">{n.title}</p>
            {n.body && <p className="text-[12px] text-ink-muted line-clamp-2">{n.body}</p>}
          </div>
          {onDone && (
            <button type="button" onClick={() => onDone(n)} className="shrink-0 inline-flex items-center gap-1 h-8 px-2 rounded-md border border-border-subtle text-[12px] hover:bg-surface-hover" data-testid={`notif-ack-${n.notification_id || n.id}`}>
              <Check size={12} aria-hidden="true" /> Acknowledge
            </button>
          )}
        </div>
      ))}
    </section>
  );
}

export default function NotificationsPanel() {
  const [items, setItems] = useState([]);
  const load = () => api.get("/notifications").then((r) => setItems(r.data || [])).catch(() => {});
  useEffect(() => { load(); const id = setInterval(load, 60000); return () => clearInterval(id); }, []);
  const unread = items.filter((n) => !n.read);
  const needs = unread.filter((n) => !WAITING_TYPES.has(n.type));
  const waiting = unread.filter((n) => WAITING_TYPES.has(n.type));
  const done = items.filter((n) => n.read).slice(0, 5);
  const ack = async (n) => {
    await api.post(`/notifications/${n.notification_id || n.id}/read`).catch(() => {});
    setItems((xs) => xs.map((x) => (x === n ? { ...x, read: true } : x)));
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="relative h-10 w-10 inline-flex items-center justify-center rounded-md hover:bg-surface-hover" aria-label={`Notifications, ${unread.length} unread`} data-testid="topbar-notifications">
          <Bell size={20} aria-hidden="true" />
          {unread.length > 0 && <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-danger text-ink-inverse font-mono text-[10px] leading-[18px] text-center ring-2 ring-surface pointer-events-none" data-testid="topbar-notifications-count">{unread.length > 99 ? "99+" : unread.length}</span>}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[380px] p-0 rounded-lg shadow-md" data-testid="notifications-panel">
        <div className="max-h-[440px] overflow-y-auto">
          <Group title="Needs you" items={needs.slice(0, 8)} onDone={ack} testid="notif-group-needs" />
          <Group title="Waiting on others" items={waiting.slice(0, 5)} testid="notif-group-waiting" />
          <Group title="Done" items={done} testid="notif-group-done" />
        </div>
        <Link to="/dashboard/notifications" className="block text-center text-[13px] text-brand py-2 border-t border-border-subtle hover:bg-surface-hover" data-testid="notifications-view-all">View all alerts</Link>
      </PopoverContent>
    </Popover>
  );
}
