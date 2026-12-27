import { useEffect, useState } from "react";
import { Eye } from "@phosphor-icons/react";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

export default function SuperViewSwitcher() {
  const { user } = useAuth();
  const [d, setD] = useState(null);
  const cur = localStorage.getItem("sb_act_as") || "";
  useEffect(() => { if (user?.is_super && !user?.is_training) api.get("/super/accounts").then((r) => setD(r.data)).catch(() => {}); }, [user?.is_super, user?.is_training, user?.industry]);
  if (!user?.is_super || user?.is_training || !d) return null;
  const pick = async (v) => {
    await api.post("/super/act-as", { account_id: v || null }, { silent: true }).catch(() => {});
    if (v) localStorage.setItem("sb_act_as", v); else localStorage.removeItem("sb_act_as");
    window.location.assign("/dashboard");
  };
  return (
    <label className="hidden md:inline-flex items-center gap-1.5 h-9 pl-2 pr-1 rounded-md border border-border-strong bg-surface text-[13px] font-semibold" data-testid="super-view-switcher">
      <Eye size={15} aria-hidden="true" /><span className="sr-only">Viewing organisation</span>
      <select value={d.accounts.some((a) => a.account_id === cur) ? cur : ""} onChange={(e) => pick(e.target.value)} className="h-8 max-w-[220px] bg-transparent outline-none" data-testid="super-view-select">
        <option value="">Sample business</option>
        {d.accounts.map((a) => <option key={a.account_id} value={a.account_id}>{a.name} · {a.email}</option>)}
      </select>
    </label>
  );
}
