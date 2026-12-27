import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MagnifyingGlass, ArrowRight } from "@phosphor-icons/react";
import api from "@/lib/api";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

const RECENT_KEY = "sb_recent_items";
const loadRecent = () => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); } catch { return []; } };

export function useCommandPalette() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return [open, setOpen];
}

export default function CommandPalette({ open, onOpenChange }) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [groups, setGroups] = useState([]);
  const [sel, setSel] = useState(0);
  const seq = useRef(0);

  useEffect(() => {
    if (!open) return undefined;
    const id = ++seq.current;
    const t = setTimeout(() => {
      if (!q.trim()) {
        const recent = loadRecent();
        api.get("/search", { params: { q: "" } }).then((r) => {
          if (id !== seq.current) return;
          setGroups([...(recent.length ? [{ type: "recent", label: "Recent", items: recent }] : []), ...r.data.groups]);
        }).catch(() => setGroups(recent.length ? [{ type: "recent", label: "Recent", items: recent }] : []));
      } else {
        api.get("/search", { params: { q } }).then((r) => { if (id === seq.current) setGroups(r.data.groups); }).catch(() => {});
      }
      setSel(0);
    }, 150);
    return () => clearTimeout(t);
  }, [q, open]);

  const flat = groups.flatMap((g) => g.items.map((it) => ({ ...it, group: g.type })));
  const go = (it) => {
    if (!it) return;
    const recent = [{ label: it.label, path: it.path, sub: it.sub }, ...loadRecent().filter((r) => r.path !== it.path)].slice(0, 6);
    localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
    onOpenChange(false);
    setQ("");
    navigate(it.path);
  };
  const onKey = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, flat.length - 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
    if (e.key === "Enter") { e.preventDefault(); go(flat[sel]); }
  };

  let i = -1;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="p-0 max-w-xl gap-0 overflow-hidden" data-testid="command-palette">
        <DialogTitle className="sr-only">Search and actions</DialogTitle>
        <div className="flex items-center gap-2 px-4 h-12 border-b border-border-subtle">
          <MagnifyingGlass size={18} className="text-ink-muted" aria-hidden="true" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder="Search workers, credentials, documents, or type an action"
            aria-label="Search"
            className="flex-1 bg-transparent outline-none text-[15px]"
            data-testid="command-palette-input"
          />
        </div>
        <div className="max-h-[420px] overflow-y-auto py-2" role="listbox" data-testid="command-palette-results">
          {flat.length === 0 && <p className="px-4 py-6 text-[13.5px] text-ink-muted">{q ? "Nothing matches that search in your account." : "Type to search."}</p>}
          {groups.map((g) => (
            <div key={g.type} className="mb-1">
              <div className="sidebar-group-header px-4 py-1">{g.label}</div>
              {g.items.map((it) => {
                i += 1;
                const idx = i;
                return (
                  <button
                    type="button"
                    key={`${g.type}-${it.path}-${idx}`}
                    role="option"
                    aria-selected={idx === sel}
                    onMouseEnter={() => setSel(idx)}
                    onClick={() => go(it)}
                    className={`w-full flex items-center gap-3 px-4 h-10 text-left text-[14px] ${idx === sel ? "bg-brand-tint" : ""}`}
                    data-testid={`command-result-${g.type}-${idx}`}
                  >
                    <span className="truncate">{it.label}</span>
                    {it.sub && <span className="font-mono text-[12px] text-ink-muted truncate">{it.sub}</span>}
                    {idx === sel && <ArrowRight size={14} className="ml-auto text-ink-muted" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
