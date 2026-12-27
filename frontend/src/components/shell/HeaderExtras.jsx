import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ShieldCheck, Lifebuoy, GraduationCap, ArrowCounterClockwise, SignOut, Tray } from "@phosphor-icons/react";
import { toast } from "sonner";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { resetPolicyCache } from "@/lib/usePolicy";
import TrainingChallenges from "./TrainingChallenges";

export function useFileUrl(fileId) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!fileId) { setUrl(null); return undefined; }
    let u;
    api.get(`/files/${fileId}`, { responseType: "blob" }).then((r) => { u = URL.createObjectURL(r.data); setUrl(u); }).catch(() => setUrl(null));
    return () => u && URL.revokeObjectURL(u);
  }, [fileId]);
  return url;
}

export function BrandMark({ link = true, testid = "topbar-home", alwaysName = false }) {
  const [b, setB] = useState(null);
  useEffect(() => {
    const load = () => api.get("/branding").then((r) => setB(r.data)).catch(() => {});
    load();
    window.addEventListener("sb-branding", load);
    return () => window.removeEventListener("sb-branding", load);
  }, []);
  const logo = useFileUrl(b?.logo_file_id);
  const inner = (
    <>
      <span className="w-8 h-8 shrink-0 rounded-md bg-gradient-to-br from-brand-500 to-brand-800 text-ink-inverse inline-flex items-center justify-center" data-testid={`${testid}-safebase-logo`}><ShieldCheck size={18} weight="fill" aria-hidden="true" /></span>
      <span className={`font-display font-semibold text-[16px] ${alwaysName ? "" : "hidden min-[400px]:inline"}`}>SafeBase</span>
      {logo && <>
        <span className="w-px h-6 bg-border-strong shrink-0" aria-hidden="true" />
        <img src={logo} alt={`${b?.company_name || "Company"} logo`} className="h-7 sm:h-9 max-w-[72px] sm:max-w-[140px] object-contain" data-testid={`${testid}-company-logo`} />
      </>}
    </>
  );
  const cls = "flex items-center gap-2 min-w-0 shrink-0 rounded-md px-1 h-10";
  return link ? <Link to="/dashboard" className={cls} data-testid={testid}>{inner}</Link> : <span className={cls} data-testid={testid}>{inner}</span>;
}

export function SupportButton() {
  return (
    <Link to="/dashboard/support" className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-gradient-to-r from-[#0369a1] to-brand-700 text-white text-[14px] font-semibold shadow-sm hover:shadow-md transition-shadow" data-testid="topbar-support">
      <Lifebuoy size={16} weight="fill" aria-hidden="true" />Support
    </Link>
  );
}

function useSwitch() {
  const { checkAuth } = useAuth();
  const navigate = useNavigate();
  return async (token, real) => {
    if (real) localStorage.setItem("sb_live_token", localStorage.getItem("st_token") || "");
    localStorage.setItem("st_token", token);
    resetPolicyCache();
    await checkAuth();
    navigate("/dashboard");
    window.location.reload();
  };
}

export function TrainingToggle() {
  const { user } = useAuth();
  const sw = useSwitch();
  if (user?.is_training) return null;
  const enter = async () => {
    const r = await api.post("/training/enter", null, { silent: true });
    toast.success("Switched to your training environment. Nothing here touches live records.");
    await sw(r.data.token, true);
  };
  return (
    <button type="button" onClick={enter} className="hidden md:inline-flex items-center gap-1.5 h-9 px-3 rounded-full border border-warning bg-warning-tint text-[14px] font-semibold text-ink hover:shadow-sm" data-testid="topbar-training">
      <GraduationCap size={16} weight="fill" aria-hidden="true" />Training
    </button>
  );
}

export function TrainingBanner() {
  const { user } = useAuth();
  const sw = useSwitch();
  if (!user?.is_training) return null;
  const exit = async () => {
    const live = localStorage.getItem("sb_live_token");
    localStorage.removeItem("sb_live_token");
    if (!live) { localStorage.removeItem("st_token"); window.location.href = "/login"; return; }
    await sw(live, false);
  };
  const reset = async () => {
    await api.post("/training/reset", null, { silent: true });
    toast.success("Training environment reset with fresh sample data");
    window.location.reload();
  };
  return (
    <div className="sticky top-14 z-30 flex flex-wrap items-center gap-3 px-4 lg:px-8 py-2.5 bg-[repeating-linear-gradient(135deg,#fef3c7_0_14px,#fde68a_14px_28px)] border-b-2 border-warning" role="status" data-testid="training-banner">
      <GraduationCap size={20} weight="fill" aria-hidden="true" />
      <p className="font-semibold text-[15px]">Training environment. Practice freely: nothing here reaches your live records, people or regulators.</p>
      <div className="ml-auto flex gap-2">
        <TrainingChallenges />
        <button type="button" onClick={reset} className="h-9 px-3 rounded-md bg-surface border border-border-strong text-[14px] font-semibold inline-flex items-center gap-1.5" data-testid="training-reset"><ArrowCounterClockwise size={15} aria-hidden="true" />Reset sample data</button>
        <button type="button" onClick={exit} className="h-9 px-3 rounded-md bg-ink text-white text-[14px] font-semibold inline-flex items-center gap-1.5" data-testid="training-exit"><SignOut size={15} aria-hidden="true" />Back to live</button>
      </div>
    </div>
  );
}

export function InboxButton() {
  const [n, setN] = useState(null);
  useEffect(() => {
    const load = () => api.get("/inbox-count").then((r) => setN(r.data)).catch(() => {});
    load();
    const t = setInterval(load, 30000);
    window.addEventListener("focus", load);
    window.addEventListener("sb:drafts-changed", load);
    return () => { clearInterval(t); window.removeEventListener("focus", load); window.removeEventListener("sb:drafts-changed", load); };
  }, []);
  const total = n?.total || 0;
  return (
    <Link to="/dashboard/inbox" className="relative inline-flex items-center gap-1.5 h-9 px-3 rounded-full border border-border-strong text-[14px] font-semibold hover:bg-brand-50" aria-label={`Inbox, ${total} unopened`} data-testid="topbar-inbox">
      <Tray size={17} weight="fill" aria-hidden="true" />Inbox
      {total > 0 && <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-danger text-white text-[12px] font-bold inline-flex items-center justify-center" data-testid="topbar-inbox-count">{total > 99 ? "99+" : total}</span>}
    </Link>
  );
}
