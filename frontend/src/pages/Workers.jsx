import { usePolicy } from "@/lib/usePolicy";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import api from "@/lib/api";
import { errText } from "@/lib/usePolicy";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Users, Plus, Archive } from "@phosphor-icons/react";
import { toast } from "sonner";
import { notify } from "@/lib/notify";
import { EditRecordButton, RecordHistoryButton } from "@/components/RecordHistory";
import { useAuth } from "@/context/AuthContext";
import { ROLES_BY_INDUSTRY } from "@/data/roles.config";
import { CapacityNotice, PersonLifecycle } from "@/components/people/PersonLifecycle";
import { ReadyHistoryButton } from "@/components/worker/CrewTools";

const CUSTOM_ROLE_VALUE = "__custom__";

export default function Workers() {
  const pol = usePolicy();
  const { user } = useAuth();
  const industry = (user?.industry || "trades").toLowerCase();
  const industryRoles = useMemo(() => {
    const list = ROLES_BY_INDUSTRY[industry] || ROLES_BY_INDUSTRY.trades;
    // Normalise: backend roles config uses {id, label}, expose as {value, label}
    return list.map((r) => ({ value: r.id || r.value, label: r.label }));
  }, [industry]);

  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    name: "", email: "", phone: "",
    role_value: "",
    role: "",
    trade: "",
  });
  const [customRole, setCustomRole] = useState("");
  const [impact, setImpact] = useState(null);

  // Initialise role with first industry option once roles are resolved
  useEffect(() => {
    if (industryRoles[0] && !form.role_value) {
      setForm((f) => ({ ...f, role_value: industryRoles[0].value, role: industryRoles[0].label }));
    }
  }, [industryRoles, form.role_value]);

  const handleAddClick = () => {
    setOpen(true);
    setImpact(null);
    api.post("/capacity/preview", { add: 1 }).then((r) => setImpact(r.data)).catch(() => {});
  };
  const requestCapacity = async () => {
    try { const r = await api.post("/capacity/requests", { quantity: 1, reason: `Add ${form.name || "a worker"}` }); toast.success(r.data.message); setOpen(false); } catch (e) { toast.error(errText(e)); }
  };

  const load = () => api.get("/workers").then((r) => setItems(r.data)).catch(() => {});
  useEffect(() => { load(); }, []);

  const onRoleChange = (val) => {
    if (val === CUSTOM_ROLE_VALUE) {
      setForm((f) => ({ ...f, role_value: CUSTOM_ROLE_VALUE, role: "" }));
      return;
    }
    const r = industryRoles.find((x) => x.value === val);
    setForm((f) => ({ ...f, role_value: val, role: r?.label || val }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const finalRole = form.role_value === CUSTOM_ROLE_VALUE ? customRole.trim() : form.role;
    const miss = [[form.name, "Name"], [form.email, "Email"], [form.phone, "Mobile number"], [finalRole, "Role"]].filter(([v]) => !String(v || "").trim()).map(([, l]) => l);
    if (miss.length) {
      toast.error(`Complete the required fields: ${miss.join(", ")}`);
      return;
    }
    try {
      const authorise = impact?.new_cover > 0 && impact?.can_authorise ? "?capacity_authorised=true" : "";
      await api.post(`/workers${authorise}`, {
        name: form.name, first_name: form.first_name, last_name: form.last_name, email: form.email, phone: form.phone,
        role: finalRole,
      });
      notify("saved", "Worker added", `${form.name || "New worker"}. Add their credentials before site clearance.`, { label: "Add credential", onClick: () => { window.location.assign("/dashboard/licences?new=1"); } });
      setOpen(false);
      setCustomRole("");
      setForm({
        name: "", email: "", phone: "",
        role_value: industryRoles[0]?.value || "tradesperson",
        role: industryRoles[0]?.label || "Tradesperson",
        trade: "",
      });
      load();
    } catch (err) {
      const d = err?.response?.data?.detail;
      if (d?.error === "CAPACITY_REQUIRED") { setImpact({ ...d.impact, can_authorise: d.can_authorise }); toast.error(d.message); if (d.needs_payment) window.location.assign("/dashboard/settings?tab=billing&adjust=1"); return; }
      toast.error(d?.message || errText(err));
    }
  };

  const remove = async (id) => {
    const r = await api.delete(`/workers/${id}`);
    load();
    notify("deleted", "Worker archived", r.data.message, { label: "Undo", onClick: async () => { await api.post(`/workers/${id}/restore`); load(); } });
  };

  return (
    <div className="space-y-6" data-testid="workers-page">
      <div className="flex items-end justify-between flex-wrap gap-4 border-b border-border pb-6">
        <div>
<h1 className="font-display text-4xl font-semibold mt-1">Workers</h1>
          <p className="text-muted-foreground mt-2 max-w-xl">Track every worker's role, contact details and licences.</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          {pol.can_edit && <div className="flex items-center gap-2 ml-auto"><Button
            onClick={handleAddClick}
            className="btn-sharp h-12 bg-brand text-white hover:opacity-90"
            data-testid="open-worker-dialog"
          >
            <Plus className="mr-2" weight="bold" />Add Worker
          </Button>
          <Link to="/dashboard/import" className="inline-flex items-center h-12 px-4 rounded-md border border-border-strong text-[14px] font-semibold hover:bg-brand-50" data-testid="open-import">Import People</Link></div>}
          <DialogContent className="rounded-md max-w-md border-border-strong">
            <DialogHeader>
              <DialogTitle className="font-display text-2xl">Add worker</DialogTitle>
            </DialogHeader>
            <form onSubmit={submit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div><Label className="label-eyebrow">First Name <span className="req-tag">Required</span></Label>
                  <Input data-testid="wrk-first-name" required value={form.first_name || ""} onChange={(e) => setForm({ ...form, first_name: e.target.value, name: `${e.target.value} ${form.last_name || ""}`.trim() })} className="mt-2 h-11 rounded-md border-border-strong" /></div>
                <div><Label className="label-eyebrow">Last Name <span className="req-tag">Required</span></Label>
                  <Input data-testid="wrk-last-name" required value={form.last_name || ""} onChange={(e) => setForm({ ...form, last_name: e.target.value, name: `${form.first_name || ""} ${e.target.value}`.trim() })} className="mt-2 h-11 rounded-md border-border-strong" /></div>
              </div>
              <div>
                <Label className="label-eyebrow">Role <span className="req-tag">Required</span></Label>
                <Select value={form.role_value} onValueChange={onRoleChange}>
                  <SelectTrigger className="mt-2 h-11 rounded-md border-border-strong" data-testid="wrk-role-trigger">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {industryRoles.map((r) => (
                      <SelectItem key={r.value} value={r.value} data-testid={`wrk-role-opt-${r.value}`}>
                        {r.label}
                      </SelectItem>
                    ))}
                    <SelectItem value={CUSTOM_ROLE_VALUE} data-testid="wrk-role-opt-custom">
                      Custom…
                    </SelectItem>
                  </SelectContent>
                </Select>
                {form.role_value === CUSTOM_ROLE_VALUE && (
                  <Input
                    placeholder="Type a custom role title"
                    value={customRole}
                    onChange={(e) => setCustomRole(e.target.value)}
                    className="mt-2 h-11 rounded-md border-border-strong"
                    data-testid="wrk-role-custom-input"
                    required
                  />
                )}
              </div>
              <div>
                <Label className="label-eyebrow">Email <span className="req-tag">Required</span></Label>
                <Input data-testid="wrk-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="mt-2 h-11 rounded-md border-border-strong" />
              </div>
              <div>
                <Label className="label-eyebrow">Mobile Number <span className="req-tag">Required</span></Label>
                <Input data-testid="wrk-phone" type="tel" required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mt-2 h-11 rounded-md border-border-strong" />
              </div>
              <CapacityNotice impact={impact} onRequest={requestCapacity} />
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" className="btn-sharp border-border-strong" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit" className="btn-sharp bg-brand text-white hover:opacity-90" data-testid="wrk-submit">Submit</Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      {items.length === 0 ? (
        <div className="border-2 border-dashed border-border p-16 text-center">
          <Users size={48} weight="duotone" className="mx-auto opacity-40" />
          <div className="font-display text-xl font-bold mt-4">No workers yet</div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((w) => (
            <div key={w.worker_id} className="bg-background border border-border p-5" data-testid={`worker-${w.worker_id}`}>
              <div className="flex items-start justify-between">
                <div className="w-12 h-12 rounded-full bg-brand-tint-strong text-brand flex items-center justify-center font-display font-semibold text-lg">{w.name?.[0]?.toUpperCase()}</div>
                <div className="flex">
                {pol.can_edit && <EditRecordButton type="worker" record={w} idKey="worker_id" onSaved={load} fields={[["name", "Full name"], ["phone", "Mobile", "tel"], ["email", "Email", "email"], ["role", "Role"], ["employment_type", "Employment type"], ["start_date", "Start date", "date"], ["white_card_number", "White card number"], ["last_on_site", "Last date on site", "date"]]} />}
                <RecordHistoryButton type="worker" id={w.worker_id} onChanged={load} />
                <ReadyHistoryButton worker={w} />
                {pol.can_edit && w.status !== "offboarded" && <PersonLifecycle worker={w} onDone={load} />}
                {pol.can_edit && <Button variant="ghost" size="sm" onClick={() => remove(w.worker_id)} aria-label={`Archive ${w.name}`} title="Archive" data-testid={`worker-del-${w.worker_id}`}><Archive /></Button>}
                </div>
              </div>
              <div className="font-display font-bold text-lg mt-3">{w.name}</div>
              {w.status === "pending_verification" && <span className="inline-flex mt-1 h-6 px-2 items-center rounded-sm bg-warning-tint text-warning text-[12px] font-semibold" data-testid={`worker-pending-${w.worker_id}`}>Waiting for approval</span>}
              {(w.status === "offboarded" || w.offboard_scheduled) && <span className="inline-flex mt-1 h-6 px-2 items-center rounded-sm bg-surface-sunken text-ink-secondary text-[12px] font-semibold" data-testid={`worker-offboarded-${w.worker_id}`}>{w.status === "offboarded" ? "Offboarded" : "Leaving"} {w.end_date}</span>}
              {w.employer && <div className="text-[12.5px] text-ink-muted">Employed by {w.employer}</div>}
              <div className="label-eyebrow mt-1">{w.role}{w.trade && ` · ${w.trade}`}</div>
              <div className="text-sm text-muted-foreground mt-2">{w.email}</div>
              {w.phone && <div className="text-sm text-muted-foreground">{w.phone}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
