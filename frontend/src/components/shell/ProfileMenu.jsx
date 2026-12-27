import { Link } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { useCapabilities } from "@/context/CapabilitiesContext";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { initials } from "./shellUtils";

const ROLE = { owner: "Owner", manager: "Manager", safety_lead: "Safety manager", supervisor: "Supervisor", worker: "Worker" };

export default function ProfileMenu({ onSwitchBusiness }) {
  const { user, logout } = useAuth();
  const { caps } = useCapabilities();
  const signOut = async () => { await logout(); window.location.assign("/"); };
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
        <DropdownMenuSeparator />
        {link("/dashboard/licences?mine=1", "My credentials", "profile-my-credentials")}
        {link("/dashboard/settings?tab=notifications", "Profile and notifications", "profile-notifications")}
        {link("/dashboard/settings?tab=accessibility", "Accessibility", "profile-accessibility")}
        <DropdownMenuItem onSelect={onSwitchBusiness} data-testid="profile-switch-business">Switch business or industry</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true }))} data-testid="profile-shortcuts">Keyboard shortcuts</DropdownMenuItem>
        {link("/resources", "Help", "profile-help")}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={signOut} className="text-danger focus:text-danger" data-testid="logout-btn">Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
