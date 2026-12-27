import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Scales } from "@phosphor-icons/react";
import api from "@/lib/api";

export function LawWatchBanner({ kind }) {
  const [n, setN] = useState(0);
  useEffect(() => { api.get("/gov/law-watch", { params: { kind } }).then((r) => setN(r.data.records || 0)).catch(() => {}); }, [kind]);
  if (!n) return null;
  return (
    <Link to="/dashboard/governance/law-changes" className="flex items-center gap-3 rounded-lg border-2 border-amber-300 bg-amber-50 px-4 py-3 hover:bg-amber-100 transition-colors duration-150" data-testid={`law-watch-${kind}`}>
      <Scales size={22} className="text-amber-800 shrink-0" aria-hidden="true" />
      <span className="flex-1 text-[15px]"><span className="font-semibold">{n} {kind === "risk" ? (n === 1 ? "risk" : "risks") : (n === 1 ? "document" : "documents")} may need review</span> because a law or standard changed after they were last updated.</span>
      <span className="font-semibold text-[14px] text-amber-900 whitespace-nowrap">Review Changes</span>
    </Link>
  );
}
