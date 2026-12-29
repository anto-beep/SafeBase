import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import api from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useCapabilities } from "@/context/CapabilitiesContext";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { initials } from "./shellUtils";

const ROLE = { owner: "Owner", manager: "Manager", safety_lead: "Safety manager", supervisor: "Supervisor", worker: "Worker" };

export default function ProfileMenu() {
  const { user, logout } = useAuth();
  const { caps } = useCapabilities();
  const signOut = async () => { await logout(); window.location.assign("/"); };
  const [prof, setProf] = useState(null);
  useEffect(() => { api.get("/policy/my-profiles", { silent: true }).then((r) => setProf(r.data)).catch(() => {}); }, []);
  const switchTo = async (k) => { try { await api.post("/policy/switch-profile", { policy_group: k }); window.location.assign("/dashboard"); } catch (e) { toast.error("Could not switch profile"); } };
  const link = (to, label, id) => (
    <DropdownMenuItem asChild><Link to={to} data-testid={id}>{label}</Link></DropdownMenuItem>
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="h-10 w-10 inline-flex items-center justify-center rounded-full" aria-label="Profile and account" data-testid="topbar-user">
          <span className="w-8 h-8 rounded-full bg-brand-tint-strong text-brand font-semibold text-[13px] inline-flex items-center justify-center">{initials(user?.name)}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64" data-testid="profile-menu">
        <div className="px-2 py-2">
          <p className="text-[14px] font-semibold truncate">{user?.name}</p>
          <p className="text-[12px] text-ink-muted truncate">{user?.email}</p>
          <p className="text-[12px] text-ink-muted truncate">{ROLE[user?.role_variant] || "Owner"}{caps?.business_name ? ` · ${caps.business_name}` : ""}</p>
        </div>
        {prof?.profiles?.length > 1 && <><DropdownMenuSeparator /><p className="px-2 pt-1 text-[12px] font-semibold text-ink-secondary">Switch Profile</p>
          {prof.profiles.map((p) => <DropdownMenuItem key={p.key} disabled={p.key === prof.current} onSelect={() => switchTo(p.key)} data-testid={`profile-switch-${p.key}`}>{p.label}{p.key === prof.current ? " (Current)" : ""}</DropdownMenuItem>)}</>}
        <DropdownMenuSeparator />
        {link("/dashboard/settings?tab=profile", "My details and password", "profile-my-details")}
        {link("/dashboard/my-credentials", "My Credentials", "profile-my-credentials")}
        {link("/dashboard/settings?tab=notifications", "Profile and notifications", "profile-notifications")}
        {link("/dashboard/settings?tab=accessibility", "Accessibility", "profile-accessibility")}
        <DropdownMenuItem onSelect={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }))} data-testid="profile-shortcuts">Keyboard shortcuts</DropdownMenuItem>
        {link("/resources", "Help", "profile-help")}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={signOut} className="text-danger focus:text-danger" data-testid="logout-btn">Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
