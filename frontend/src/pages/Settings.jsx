import { useSearchParams } from "react-router-dom";
import { useEffect, useState } from "react";
import { BrandingCard, PlanCard } from "@/components/settings/PlanAndBranding";
import { AddressAutocomplete } from "@/components/AddressAutocomplete";
import api from "@/lib/api";
import TimezoneCard from "@/components/settings/TimezoneCard";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, Trash, Warning, Database, Bell, UsersThree, Buildings, CreditCard, PlugsConnected } from "@phosphor-icons/react";
import { toast } from "sonner";
import BillingPanel from "./BillingPanel";
import { TrialPanel } from "@/components/settings/TrialPanel";
import EnterpriseUpsellModal from "@/components/EnterpriseUpsellModal";
import useTier from "@/hooks/useTier";
import { ROLES_BY_INDUSTRY, findRole } from "@/data/roles.config";

const ROLES = [
  { v: "admin", l: "Owner / Admin", d: "Full access including billing" },
  { v: "safety_manager", l: "Safety Manager", d: "All safety modules, no billing" },
  { v: "supervisor", l: "Supervisor", d: "Assigned sites only" },
  { v: "worker", l: "Worker", d: "Mobile app only" },
];

export default function Settings() {
  const [sp, setSp] = useSearchParams();
  const tabParam = sp.get("tab") || "business";
  const { user, setUser } = useAuth();
  const { isEnterprise } = useTier();
  const [biz, setBiz] = useState({});
  const [team, setTeam] = useState([]);
  const [prefs, setPrefs] = useState({ credential_expiry_days: [60, 30, 14, 7], credential_delivery: "both", incident_score_threshold: 70, weekly_summary: true, legislative_digest: "weekly" });
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteForm, setInviteForm] = useState({ email: "", role: "worker", name: "", phone: "", job_title: "", site_name: "" });
  const [apiUpsellOpen, setApiUpsellOpen] = useState(false);
  const [apiKeys, setApiKeys] = useState([]);
  const [apiTargets, setApiTargets] = useState(null);
  const [newKeyToken, setNewKeyToken] = useState(null);
  const [newKeyLabel, setNewKeyLabel] = useState("");
  const [industry, setIndustry] = useState(user?.industry || "trades");
  const [roleTitle, setRoleTitle] = useState(user?.role_title || "owner");

  const loadApiKeys = async () => {
    try {
      const [k, t] = await Promise.all([
        api.get("/api-keys"),
        api.get("/api-keys/integration-targets"),
      ]);
      setApiKeys(k.data?.keys || []);
      setApiTargets(t.data || null);
    } catch (e) { /* non-blocking */ }
  };

  const generateApiKey = async () => {
    try {
      const r = await api.post("/api-keys", { label: newKeyLabel || "Untitled key", scopes: ["read", "write", "webhook"] });
      setNewKeyToken(r.data.token);
      setNewKeyLabel("");
      await loadApiKeys();
      toast.success("API key created. Copy it now, it will not be shown again.");
    } catch (e) { toast.error(e?.response?.data?.detail?.message || e?.response?.data?.detail || "Failed to create key"); }
  };

  const revokeApiKey = async (id) => {
    if (!window.confirm("Revoke this key? Any integration using it will stop working immediately.")) return;
    try {
      await api.delete(`/api-keys/${id}`);
      await loadApiKeys();
      toast.success("Key revoked.");
    } catch (e) { toast.error("Revoke failed"); }
  };

  const load = async () => {
    const [b, t, p] = await Promise.all([
      api.get("/settings/business").catch(() => ({ data: {} })),
      api.get("/team").catch(() => ({ data: [] })),
      api.get("/settings/notifications").catch(() => ({ data: prefs })),
    ]);
    setBiz(b.data); setTeam(t.data); setPrefs(p.data);
  };
  useEffect(() => { load(); loadApiKeys(); /* eslint-disable-next-line */ }, []);

  const saveBiz = async () => {
    const req = [["company_name", "Company name"], ["abn", "ABN"], ["trade_type", "Business type"], ["primary_state", "Primary state"], ["primary_contact_name", "Primary contact name"], ["primary_contact_phone", "Primary contact phone"], ["address", "Business address"], ["emergency_contact_name", "Emergency contact name"], ["emergency_contact_phone", "Emergency contact phone"], ["whs_rep_name", "WHS representative"]];
    const miss = req.filter(([k]) => !String(biz[k] || "").trim()).map(([, l]) => l);
    if (miss.length) { toast.error(`Complete the required fields: ${miss.join(", ")}`, { id: "required-fields" }); return; }
    try { await api.put("/settings/business", biz); toast.success("Business profile saved"); }
    catch (e) { toast.error(e?.response?.data?.detail || "Save failed"); }
  };
  const saveIndustry = async (nextIndustry) => {
    setIndustry(nextIndustry);
    try {
      await api.patch("/auth/me/industry", { industry: nextIndustry });
      // Reset role to default for new industry, then persist
      const firstRole = (ROLES_BY_INDUSTRY[nextIndustry] || [])[0];
      if (firstRole) {
        setRoleTitle(firstRole.id);
        await api.patch("/auth/me/role", { role_title: firstRole.id, role_variant: firstRole.variant });
        if (setUser && user) setUser({ ...user, industry: nextIndustry, role_title: firstRole.id, role_variant: firstRole.variant });
      } else if (setUser && user) {
        setUser({ ...user, industry: nextIndustry });
      }
      toast.success("Industry updated, dashboard has been re-tuned.");
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not update industry");
      setIndustry(user?.industry || "trades");
    }
  };

  const saveRoleTitle = async (nextRoleId) => {
    setRoleTitle(nextRoleId);
    const role = findRole(industry, nextRoleId);
    try {
      await api.patch("/auth/me/role", { role_title: role.id, role_variant: role.variant });
      if (setUser && user) setUser({ ...user, role_title: role.id, role_variant: role.variant });
      toast.success(`Dashboard view set to: ${role.variant.replace("_", " ")}.`);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Could not update role");
    }
  };
  const savePrefs = async () => {
    try { await api.put("/settings/notifications", prefs); toast.success("Preferences saved"); }
    catch { toast.error("Save failed"); }
  };
  const doInvite = async () => {
    const miss = [["name", "Full name"], ["email", "Email"], ["phone", "Mobile"], ["job_title", "Job title"]].filter(([k]) => !String(inviteForm[k] || "").trim()).map(([, l]) => l);
    if (miss.length) return toast.error(`Complete the required fields: ${miss.join(", ")}`);
    try {
      await api.post("/team/invite", inviteForm);
      toast.success("Invite created");
      setInviteOpen(false);
      setInviteForm({ email: "", role: "worker", name: "", phone: "", job_title: "", site_name: "" });
      load();
    } catch (e) {
      const d = e?.response?.data?.detail;
      toast.error(typeof d === "string" ? d : Array.isArray(d) ? d.map((x) => `${(x.loc || []).slice(-1)[0] || "field"}: ${x.msg}`).join("; ") : "Invite not sent");
    }
  };
  const removeMember = async (id) => { await api.delete(`/team/${id}`); load(); };
  const updateRole = async (id, role) => { await api.patch(`/team/${id}`, { role }); load(); };

  return (
    <div className="space-y-6" data-testid="settings-page">
      <div className="flex items-end justify-between flex-wrap gap-4 border-b border-border pb-6">
        <div>
<h1 className="font-display text-4xl font-semibold mt-1">Settings</h1>
        </div>
      </div>

      <Tabs value={tabParam} onValueChange={(v) => setSp({ tab: v })} className="space-y-4">
        <TabsList className="bg-muted rounded-md border border-border p-1 h-auto flex flex-wrap gap-1">
          <TabsTrigger value="business" className="rounded-md" data-testid="settings-tab-business"><Buildings className="mr-2" />Business profile</TabsTrigger>
          <TabsTrigger value="team" className="rounded-md" data-testid="settings-tab-team"><UsersThree className="mr-2" />Team</TabsTrigger>
          <TabsTrigger value="notifications" className="rounded-md" data-testid="settings-tab-notifications"><Bell className="mr-2" />Notifications</TabsTrigger>
          <TabsTrigger value="billing" className="rounded-md" data-testid="settings-tab-billing"><CreditCard className="mr-2" />Billing</TabsTrigger>
          <TabsTrigger
            value="api"
            className="rounded-md"
            data-testid="settings-tab-api"
          ><PlugsConnected className="mr-2" />API</TabsTrigger>
          <TabsTrigger value="data" className="rounded-md" data-testid="settings-tab-data"><Database className="mr-2" />Data & privacy</TabsTrigger>
          <TabsTrigger value="danger" className="rounded-md text-destructive" data-testid="settings-tab-danger"><Warning className="mr-2" />Danger</TabsTrigger>
        </TabsList>

        {/* BUSINESS */}
        <TabsContent value="business" className="space-y-4">
          <BrandingCard />
          <TimezoneCard />
          {/* Industry, drives vocabulary + gated document library */}
          <div className="bg-background border border-border p-6" data-testid="settings-industry-card">
            <div className="flex items-end justify-between flex-wrap gap-2">
              <div>
                <div className="label-eyebrow">Industry</div>
                <div className="font-display font-bold text-xl mt-1">Which industry are you in?</div>
                <div className="text-sm text-muted-foreground mt-1 max-w-xl">
                  SafeBase tailors your dashboard, terminology, and available document templates to this choice. Change it any time.
                </div>
              </div>
              <div className="w-full md:w-72">
                <Label className="label-eyebrow">Current industry</Label>
                <Select value={industry} onValueChange={saveIndustry}>
                  <SelectTrigger className="mt-2 h-11 rounded-md border-border-strong" data-testid="settings-industry-select">
                    <SelectValue placeholder="Select industry" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="trades" data-testid="settings-industry-trades">Trades and Construction</SelectItem>
                    <SelectItem value="hospitality" data-testid="settings-industry-hospitality">Hospitality</SelectItem>
                    <SelectItem value="transport" data-testid="settings-industry-transport">Transport and Logistics</SelectItem>
                    <SelectItem value="healthcare" data-testid="settings-industry-healthcare">Healthcare and Aged Care</SelectItem>
                    <SelectItem value="retail" data-testid="settings-industry-retail">Retail</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* Role, drives which dashboard variant the user sees */}
          <div className="bg-background border border-border p-6" data-testid="settings-role-card">
            <div className="flex items-end justify-between flex-wrap gap-2">
              <div>
                <div className="label-eyebrow">My profile · Role</div>
                <div className="font-display font-bold text-xl mt-1">Your role in this business</div>
                <div className="text-sm text-muted-foreground mt-1 max-w-xl">
                  Determines which dashboard you land on after login. Owners see a full management view, safety leads see a compliance view, supervisors see today's team, workers see a mobile-first shift view.
                </div>
              </div>
              <div className="w-full md:w-80">
                <Label className="label-eyebrow">Current role</Label>
                <Select value={roleTitle} onValueChange={saveRoleTitle}>
                  <SelectTrigger className="mt-2 h-11 rounded-md border-border-strong" data-testid="settings-role-select">
                    <SelectValue placeholder="Select role" />
                  </SelectTrigger>
                  <SelectContent>
                    {(ROLES_BY_INDUSTRY[industry] || []).map((r) => (
                      <SelectItem key={r.id} value={r.id} data-testid={`settings-role-${r.id}`}>
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <div className="bg-background border border-border p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div><Label className="label-eyebrow">Company name<span className="req-tag">Required</span></Label><Input data-testid="biz-name" value={biz.company_name || ""} onChange={(e) => setBiz({ ...biz, company_name: e.target.value })} className="mt-2 h-11 rounded-md border-border-strong" /></div>
            <div><Label className="label-eyebrow">ABN<span className="req-tag">Required</span></Label><Input data-testid="biz-abn" value={biz.abn || ""} onChange={(e) => setBiz({ ...biz, abn: e.target.value })} className="mt-2 h-11 rounded-md border-border-strong" /></div>
            <div><Label className="label-eyebrow">Business type<span className="req-tag">Required</span></Label><Input value={biz.trade_type || ""} onChange={(e) => setBiz({ ...biz, trade_type: e.target.value })} className="mt-2 h-11 rounded-md border-border-strong" /></div>
            <div><Label className="label-eyebrow">Primary state<span className="req-tag">Required</span></Label><Input value={biz.primary_state || ""} onChange={(e) => setBiz({ ...biz, primary_state: e.target.value })} className="mt-2 h-11 rounded-md border-border-strong" /></div>
            <div><Label className="label-eyebrow">Primary contact name<span className="req-tag">Required</span></Label><Input value={biz.primary_contact_name || ""} onChange={(e) => setBiz({ ...biz, primary_contact_name: e.target.value })} className="mt-2 h-11 rounded-md border-border-strong" /></div>
            <div><Label className="label-eyebrow">Primary contact phone<span className="req-tag">Required</span></Label><Input value={biz.primary_contact_phone || ""} onChange={(e) => setBiz({ ...biz, primary_contact_phone: e.target.value })} className="mt-2 h-11 rounded-md border-border-strong" /></div>
            <div className="md:col-span-2"><Label className="label-eyebrow">Business address<span className="req-tag">Required</span></Label><div className="mt-2"><AddressAutocomplete value={biz.address || ""} onChange={(v) => setBiz((x) => ({ ...x, address: v }))} onState={(st) => setBiz((x) => ({ ...x, primary_state: st }))} testId="settings-address" /></div></div>
            <div><Label className="label-eyebrow">Emergency contact name<span className="req-tag">Required</span></Label><Input value={biz.emergency_contact_name || ""} onChange={(e) => setBiz({ ...biz, emergency_contact_name: e.target.value })} className="mt-2 h-11 rounded-md border-border-strong" /></div>
            <div><Label className="label-eyebrow">Emergency contact phone<span className="req-tag">Required</span></Label><Input value={biz.emergency_contact_phone || ""} onChange={(e) => setBiz({ ...biz, emergency_contact_phone: e.target.value })} className="mt-2 h-11 rounded-md border-border-strong" /></div>
            <div className="md:col-span-2"><Label className="label-eyebrow">WHS representative<span className="req-tag">Required</span></Label><Input value={biz.whs_rep_name || ""} onChange={(e) => setBiz({ ...biz, whs_rep_name: e.target.value })} className="mt-2 h-11 rounded-md border-border-strong" /></div>
          </div>
          <div className="flex justify-end"><Button onClick={saveBiz} className="btn-sharp bg-brand text-white hover:bg-brand-hover h-11" data-testid="biz-save">Submit Business Profile</Button></div>
        </TabsContent>

        {/* TEAM */}
        <TabsContent value="team" className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="font-display font-bold text-lg" data-testid="team-count">{team.length} user(s)</div>
              <div className="text-sm text-muted-foreground">Owner + team members</div>
            </div>
            <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
              <DialogTrigger asChild>
                <Button className="btn-sharp bg-brand text-white hover:bg-brand-hover h-11" data-testid="team-invite-btn"><Plus className="mr-2" />Invite user</Button>
              </DialogTrigger>
              <DialogContent className="rounded-md max-w-md border-border-strong">
                <DialogHeader><DialogTitle className="font-display text-2xl">Invite user</DialogTitle></DialogHeader>
                <div className="space-y-3">
                  <div><Label className="label-eyebrow">Email <span className="req-tag">Required</span></Label><Input type="email" value={inviteForm.email} onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })} className="mt-2 h-11 rounded-md border-border-strong" data-testid="team-invite-email" /></div>
                  {[["name", "Full name"], ["phone", "Mobile"], ["job_title", "Job title"]].map(([k, l]) => (
                    <div key={k}><Label className="label-eyebrow">{l} <span className="req-tag">Required</span></Label><Input value={inviteForm[k]} onChange={(e) => setInviteForm({ ...inviteForm, [k]: e.target.value })} className="mt-2 h-11 rounded-md border-border-strong" data-testid={`team-invite-${k}`} /></div>
                  ))}
                  <div><Label className="label-eyebrow">Site</Label><Input value={inviteForm.site_name} onChange={(e) => setInviteForm({ ...inviteForm, site_name: e.target.value })} className="mt-2 h-11 rounded-md border-border-strong" data-testid="team-invite-site" /></div>
                  <div><Label className="label-eyebrow">Role <span className="req-tag">Required</span></Label>
                    <Select value={inviteForm.role} onValueChange={(v) => setInviteForm({ ...inviteForm, role: v })}>
                      <SelectTrigger className="mt-2 h-11 rounded-md border-border-strong" data-testid="team-invite-role"><SelectValue /></SelectTrigger>
                      <SelectContent>{ROLES.map((r) => <SelectItem key={r.v} value={r.v}><div><div className="font-bold">{r.l}</div><div className="text-xs text-muted-foreground">{r.d}</div></div></SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <Button onClick={doInvite} className="w-full btn-sharp h-11 bg-brand text-white hover:bg-brand-hover" data-testid="team-invite-submit">Send invite</Button>
                </div>
              </DialogContent>
            </Dialog>
          </div>
          <div className="bg-background border border-border overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface border border-border-subtle rounded-lg text-ink">
                <tr>
                  {["Email", "Name", "Role", "Status", "Invited", ""].map((h) => <th key={h} className="text-left px-4 py-3 label-eyebrow text-warning">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {team.map((m) => (
                  <tr key={m.invite_id} className={`border-t border-border ${m.invite_id === user?.user_id ? "bg-highlight-tint/10" : ""}`} data-testid={`team-row-${m.invite_id}`}>
                    <td className="px-4 py-3 font-bold">{m.email}{m.invite_id === user?.user_id && <span className="ml-1 text-xs font-semibold text-ink-secondary">(you)</span>}</td>
                    <td className="px-4 py-3 text-muted-foreground">{m.name || "—"}</td>
                    <td className="px-4 py-3">
                      {m.kind === "owner" || m.invite_id === user?.user_id ? <span className="bg-surface border border-border-subtle rounded-lg text-warning px-2 py-0.5 text-xs font-bold" data-testid={`team-role-label-${m.invite_id}`}>{m.kind === "owner" ? "Owner" : (ROLES.find((r) => r.v === m.role)?.l || m.role)}</span> : <Select value={m.role} onValueChange={(v) => updateRole(m.invite_id, v)}>
                        <SelectTrigger className="h-9 rounded-md border-border-strong w-40" data-testid={`team-role-${m.invite_id}`}><SelectValue /></SelectTrigger>
                        <SelectContent>{ROLES.map((r) => <SelectItem key={r.v} value={r.v}>{r.l}</SelectItem>)}</SelectContent>
                      </Select>}
                    </td>
                    <td className="px-4 py-3"><span className="bg-highlight-tint text-ink px-2 py-0.5 text-xs font-bold">{m.status.toUpperCase()}</span></td>
                    <td className="px-4 py-3 text-muted-foreground">{m.invited_at ? new Date(m.invited_at).toLocaleDateString("en-AU") : "Joined"}</td>
                    <td className="px-4 py-3 text-right">{!m.kind && <Button variant="ghost" size="sm" onClick={() => removeMember(m.invite_id)} className="text-destructive" data-testid={`team-del-${m.invite_id}`}><Trash /></Button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>

        {/* NOTIFICATIONS */}
        <TabsContent value="notifications" className="space-y-4">
          <div className="bg-background border border-border p-6 space-y-6">
            <div>
              <div className="font-display font-bold text-lg mb-3">Credential expiry alerts</div>
              <div className="flex flex-wrap gap-2">
                {[60, 30, 14, 7].map((d) => {
                  const on = prefs.credential_expiry_days.includes(d);
                  return (
                    <button key={d} onClick={() => setPrefs({ ...prefs, credential_expiry_days: on ? prefs.credential_expiry_days.filter((x) => x !== d) : [...prefs.credential_expiry_days, d] })} className={`btn-sharp px-4 py-2 text-sm font-bold ${on ? "bg-brand text-white" : "bg-muted text-foreground border border-border"}`} data-testid={`notif-days-${d}`}>
                      {d} days before
                    </button>
                  );
                })}
              </div>
              <div className="mt-4">
                <Label className="label-eyebrow">Delivery</Label>
                <Select value={prefs.credential_delivery} onValueChange={(v) => setPrefs({ ...prefs, credential_delivery: v })}>
                  <SelectTrigger className="mt-2 h-11 rounded-md border-border-strong max-w-xs" data-testid="notif-delivery"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="email">Email only</SelectItem>
                    <SelectItem value="sms">SMS only</SelectItem>
                    <SelectItem value="both">Email + SMS</SelectItem>
                    <SelectItem value="inapp">In-app only</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="border-t border-border pt-6">
              <div className="font-display font-bold text-lg mb-3">Compliance score</div>
              <div className="flex items-center gap-3">
                <Label className="label-eyebrow">Alert when score drops below</Label>
                <Input type="number" min={0} max={100} value={prefs.incident_score_threshold} onChange={(e) => setPrefs({ ...prefs, incident_score_threshold: parseInt(e.target.value || 0, 10) })} className="h-11 rounded-md border-border-strong w-24" data-testid="notif-threshold" />
              </div>
            </div>

            <div className="border-t border-border pt-6 flex items-center justify-between">
              <div>
                <div className="font-display font-bold">Weekly compliance summary</div>
                <div className="text-sm text-muted-foreground">Emailed every Monday morning.</div>
              </div>
              <Switch checked={prefs.weekly_summary} onCheckedChange={(v) => setPrefs({ ...prefs, weekly_summary: v })} data-testid="notif-weekly" />
            </div>

            <div className="border-t border-border pt-6">
              <div className="font-display font-bold text-lg mb-3">Legislative update digest</div>
              <Select value={prefs.legislative_digest} onValueChange={(v) => setPrefs({ ...prefs, legislative_digest: v })}>
                <SelectTrigger className="h-11 rounded-md border-border-strong max-w-xs" data-testid="notif-digest"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="immediate">Immediate</SelectItem>
                  <SelectItem value="weekly">Weekly digest</SelectItem>
                  <SelectItem value="monthly">Monthly digest</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex justify-end"><Button onClick={savePrefs} className="btn-sharp bg-brand text-white hover:bg-brand-hover h-11" data-testid="notif-save">Save preferences</Button></div>
        </TabsContent>

        {/* BILLING */}
        <TabsContent value="billing" className="space-y-4">
          <TrialPanel />
          <div id="billing-plans"><PlanCard /></div>
          <BillingPanel />
        </TabsContent>

        {/* API & Integrations, included on every plan (Iter43) */}
        <TabsContent value="api" className="space-y-4">
          <div className="bg-background border-2 border-border-strong p-6 space-y-5" data-testid="settings-api-panel">
            <div className="flex items-center gap-2 label-eyebrow text-authority">
              <PlugsConnected /> / API & Integrations · Included on every plan
            </div>

            {/* Generate */}
            <div>
              <div className="font-display font-bold text-xl">Your API keys</div>
              <p className="text-sm text-muted-foreground mt-1">Authenticate any HTTPS request with <code className="bg-muted px-1.5 py-0.5 text-xs">Authorization: Bearer sb_live_…</code>. Tokens inherit your account permissions and can be revoked any time.</p>
              <div className="flex gap-2 mt-3">
                <Input placeholder="Label (e.g. Xero sync · prod)" value={newKeyLabel} onChange={e => setNewKeyLabel(e.target.value)} data-testid="api-key-label" className="max-w-xs" />
                <Button onClick={generateApiKey} className="btn-sharp bg-brand text-white hover:bg-brand-hover h-10" data-testid="api-generate-key">Generate new key</Button>
              </div>
              {newKeyToken && (
                <div className="mt-3 border-2 border-warning bg-highlight-tint/20 p-3" data-testid="api-new-token-callout">
                  <div className="text-xs font-bold mb-1">One-time token, copy now</div>
                  <code className="block break-all text-sm bg-white p-2 border border-border-strong" data-testid="api-new-token">{newKeyToken}</code>
                  <div className="text-xs text-muted-foreground mt-2">SafeBase only stores a hash. If you lose this token, revoke it and generate a new one.</div>
                  <Button size="sm" variant="outline" className="mt-2" onClick={() => { navigator.clipboard?.writeText(newKeyToken); toast.success("Copied"); setNewKeyToken(null); }} data-testid="api-token-copy-clear">Copy & dismiss</Button>
                </div>
              )}
            </div>

            {/* List */}
            <div className="border-t border-border pt-4">
              <div className="font-semibold mb-2">Active keys ({apiKeys.filter(k => !k.revoked_at).length})</div>
              {apiKeys.length === 0 && <div className="text-sm text-muted-foreground">No keys yet. Generate your first key above.</div>}
              <ul className="space-y-2">
                {apiKeys.map(k => (
                  <li key={k.id} className="flex items-center justify-between border border-border p-3" data-testid={`api-key-${k.id}`}>
                    <div>
                      <div className="font-bold text-sm">{k.label}</div>
                      <div className="text-xs text-muted-foreground font-mono mt-0.5">{k.masked} · created {(k.created_at || "").slice(0, 10)} {k.last_used_at ? `· last used ${k.last_used_at.slice(0,10)}` : "· never used"}</div>
                    </div>
                    {k.revoked_at ? <span className="text-xs text-muted-foreground">Revoked {k.revoked_at.slice(0,10)}</span>
                      : <Button size="sm" variant="outline" className="border-destructive text-destructive" onClick={() => revokeApiKey(k.id)} data-testid={`api-revoke-${k.id}`}>Revoke</Button>}
                  </li>
                ))}
              </ul>
            </div>

            {/* Integration targets */}
            {apiTargets && (
              <div className="border-t border-border pt-4" data-testid="api-integration-targets">
                <div className="font-semibold mb-2">Integrates with</div>
                <p className="text-xs text-muted-foreground mb-3">Recommended targets for {apiTargets.industry?.[0]?.toUpperCase() + apiTargets.industry?.slice(1)}. Use the REST API directly or any of the integration platforms below.</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {(apiTargets.industry_targets || []).map(t => (
                    <div key={t.slug} className="flex items-center justify-between border border-border bg-muted/30 px-3 py-2 text-sm" data-testid={`api-target-${t.slug}`}>
                      <span className="font-semibold">{t.label}</span>
                      <span className="text-xs text-muted-foreground">{t.category}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2">
                  {(apiTargets.universal_targets || []).map(t => (
                    <div key={t.slug} className="flex items-center justify-between border border-warning/40 bg-highlight-tint/10 px-3 py-2 text-sm" data-testid={`api-universal-${t.slug}`}>
                      <span className="font-semibold">{t.label}</span>
                      <span className="text-xs text-muted-foreground">{t.category}</span>
                    </div>
                  ))}
                </div>
                <div className="text-xs text-muted-foreground mt-3">Rate limits: {apiTargets.rate_limits?.per_minute}/min · {apiTargets.rate_limits?.per_hour}/hr · burst {apiTargets.rate_limits?.burst}. Full reference at <a href="/integrations" className="underline">/integrations</a>.</div>
              </div>
            )}

            {/* Webhooks shortcut */}
            <div className="border-t border-border pt-4">
              <div className="font-semibold">Outbound webhooks</div>
              <p className="text-sm text-muted-foreground mt-1">Subscribe to real-time events (incident.created, licence.expiring, regulator_case.draft). Manage subscriptions on the Webhooks page.</p>
              <a href="/dashboard/webhooks" className="inline-block mt-2"><Button variant="outline" className="btn-sharp h-10 border-border-strong" data-testid="api-webhooks-link">Manage webhooks</Button></a>
            </div>
          </div>
        </TabsContent>

        {/* DATA */}
        <TabsContent value="data" className="space-y-4">
          <div className="bg-background border border-border p-6 space-y-4">
            <div>
              <div className="font-display font-bold text-lg">Data hosting</div>
              <div className="text-sm text-muted-foreground mt-1">Your data is stored in <strong>AWS Sydney (ap-southeast-2)</strong>. It never leaves Australia.</div>
            </div>
            <div className="border-t border-border pt-4">
              <div className="font-display font-bold text-lg">Export all data</div>
              <div className="text-sm text-muted-foreground mt-1 mb-3">Generates JSON + PDF zip. Emailed within 24 hours.</div>
              <Button variant="outline" className="btn-sharp border-border-strong h-11" data-testid="data-export">Request export</Button>
            </div>
          </div>
        </TabsContent>

        {/* DANGER */}
        <TabsContent value="danger" className="space-y-4">
          <div className="bg-background border-2 border-destructive p-6 space-y-4">
            <div>
              <div className="font-display font-bold text-lg text-destructive">Cancel subscription</div>
              <div className="text-sm text-muted-foreground mt-1 mb-3">Cancel any time. Your data is retained for 30 days after cancellation.</div>
              <Button variant="outline" className="btn-sharp border-destructive text-destructive h-11" data-testid="danger-cancel">Cancel subscription</Button>
            </div>
            <div className="border-t border-destructive/30 pt-4">
              <div className="font-display font-bold text-lg text-destructive">Delete account</div>
              <div className="text-sm text-muted-foreground mt-1 mb-3">Permanent. Cannot be undone. All records permanently destroyed.</div>
              <Button variant="outline" className="btn-sharp border-destructive text-destructive h-11" data-testid="danger-delete">Delete account</Button>
            </div>
          </div>
        </TabsContent>
      </Tabs>
      <EnterpriseUpsellModal open={apiUpsellOpen} onOpenChange={setApiUpsellOpen} trigger="api" />
    </div>
  );
}
