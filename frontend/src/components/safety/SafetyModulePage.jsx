import { fieldOptions } from "@/lib/fieldOptions";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import OtherSelect from "@/components/OtherSelect";
import { isRequired } from "@/lib/fieldRules";
import PersonField, { isPersonKey } from "@/components/PersonField";
import { titleCase } from "@/lib/titleCase";
import api from "@/lib/api";
import { DateInput } from "@/components/DateInput";
import { DateTimeInput, TimeInput } from "@/components/DateTimeInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, Trash } from "@phosphor-icons/react";
import { toast } from "sonner";
import { PeoplePicker, personLabel } from "@/components/PeoplePicker";
import { AddressAutocomplete } from "@/components/AddressAutocomplete";

/**
 * SafetyModulePage, generic list + create/delete page for a safety module.
 * Props:
 *  - module: backend module slug
 *  - title, eyebrow, lead, header text
 *  - icon, Phosphor icon component
 *  - fields — [{ key, label, type: 'text'|'textarea'|'date'|'select'|'number'|'person'|'address', options?, required?, span? }]
 *  - columns — [{ key, label, render?: (item) => ReactNode, className? }]
 *  - computeDefaults, (form) => updates, called when user opens dialog (optional)
 *  - emptyMessage, string
 *  - openHref, (item) => string. If provided, the first text column becomes a clickable link to that route.
 */
export default function SafetyModulePage({
  module, title, eyebrow, lead, icon: Icon,
  fields, columns, emptyMessage, dataTestid, rowActions, openHref,
}) {
  const nav = useNavigate();
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({});

  const load = () => api.get(`/safety/${module}`).then((r) => setItems(r.data)).catch(() => {});
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [module]);
  useEffect(() => { const h = () => load(); window.addEventListener("sb:records-changed", h); return () => window.removeEventListener("sb:records-changed", h); /* eslint-disable-next-line */ }, [module]);

  const openDialog = () => {
    const defaults = {};
    fields.forEach((f) => { defaults[f.key] = f.default ?? ""; });
    setForm(defaults);
    setOpen(true);
  };

  const submit = async (e) => {
    e.preventDefault();
    const miss = fields.filter((f) => isRequired(f) && !String(form[f.key] ?? "").trim()).map((f) => f.label);
    if (miss.length) { toast.error(`Complete the required fields: ${miss.join(", ")}`); return; }
    try {
      const payload = { ...form };
      // coerce numbers
      fields.forEach((f) => {
        if (f.type === "number" && payload[f.key] !== "" && payload[f.key] != null) {
          payload[f.key] = Number(payload[f.key]);
        }
      });
      await api.post(`/safety/${module}`, payload);
      toast.success(`${title} submitted`);
      setOpen(false);
      load();
    } catch (e2) { toast.error(e2?.response?.data?.detail || "Failed"); }
  };

  const remove = async (id) => {
    await api.delete(`/safety/${module}/${id}`);
    toast.success("Removed");
    load();
  };

  return (
    <div className="space-y-6" data-testid={dataTestid || `${module}-page`}>
      <div className="flex items-end justify-between flex-wrap gap-4 border-b border-border pb-6">
        <div>
<h1 className="font-display text-4xl font-semibold mt-1">{title}</h1>
          {lead && <p className="text-muted-foreground mt-2 max-w-xl">{lead}</p>}
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button onClick={openDialog} className="btn-sharp h-12 bg-brand text-white hover:bg-brand-hover" data-testid={`${module}-add-btn`}>
              <Plus className="mr-2" weight="bold" />Add {title.split(" ")[0]}
            </Button>
          </DialogTrigger>
          <DialogContent className="rounded-md max-w-2xl border-border-strong max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="font-display text-2xl">Add {title.toLowerCase()}</DialogTitle>
              <DialogDescription className="sr-only">Form to add a new {title.toLowerCase()} entry.</DialogDescription>
            </DialogHeader>
            <form onSubmit={submit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {fields.map((f) => (
                <div key={f.key} className={f.span === 2 ? "md:col-span-2" : ""}>
                  <Label className="label-eyebrow">{titleCase(f.label)}{isRequired(f) && <span className="req-tag">Required</span>}</Label>
                  {f.type === "textarea" ? (
                    <Textarea data-testid={`${module}-f-${f.key}`} rows={3} value={form[f.key] || ""} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} className="mt-2 rounded-md border-border-strong" required={isRequired(f)} />
                  ) : f.type === "select" ? (
                    <OtherSelect className="mt-2" value={form[f.key] || ""} onChange={(v) => setForm({ ...form, [f.key]: v })} options={f.options} placeholder={f.placeholder} testId={`${module}-f-${f.key}`} />
                  ) : f.type === "person" ? (
                    <div className="mt-2" data-testid={`${module}-f-${f.key}`}>
                      <PeoplePicker
                        value={form[f.key]}
                        onChange={(v) => setForm({ ...form, [f.key]: v })}
                        placeholder={f.placeholder || "Select person…"}
                        testId={`${module}-picker-${f.key}`}
                      />
                    </div>
                  ) : f.type === "address" ? (
                    <div className="mt-2" data-testid={`${module}-f-${f.key}`}>
                      <AddressAutocomplete
                        value={form[f.key]}
                        onChange={(v) => setForm((x) => ({ ...x, [f.key]: v }))}
                        onState={(st) => setForm((x) => ({ ...x, state: st }))}
                        placeholder={f.placeholder || "Start typing address…"}
                        testId={`${module}-addr-${f.key}`}
                      />
                    </div>
                  ) : (
                    f.type === "datetime-local" ? <DateTimeInput className="mt-2" data-testid={`${module}-f-${f.key}`} value={form[f.key] || ""} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} /> : f.type === "date" ? <div className="mt-2"><DateInput data-testid={`${module}-f-${f.key}`} value={form[f.key] || ""} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} required={isRequired(f)} min={f.min} max={f.max} /></div> : f.type === "time" ? <TimeInput className="mt-2" data-testid={`${module}-f-${f.key}`} value={form[f.key] || ""} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} /> : (!f.type || f.type === "text") && isPersonKey(f.key) ? <div className="mt-2"><PersonField value={form[f.key]} onChange={(v) => setForm({ ...form, [f.key]: v })} testId={`${module}-f-${f.key}`} /></div> : fieldOptions(f.key, f.type) ? <div className="mt-2"><OtherSelect value={form[f.key] || ""} onChange={(v) => setForm({ ...form, [f.key]: v })} options={fieldOptions(f.key, f.type)} testId={`${module}-f-${f.key}`} /></div> : <Input data-testid={`${module}-f-${f.key}`} type={f.type || "text"} value={form[f.key] || ""} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} className="mt-2 h-11 rounded-md border-border-strong" required={isRequired(f)} placeholder={f.placeholder} min={f.min} max={f.max} />
                  )}
                </div>
              ))}
              <div className="md:col-span-2 flex justify-end gap-2">
                <Button type="button" variant="outline" className="btn-sharp border-border-strong" onClick={() => setOpen(false)}>Cancel</Button>
                <Button type="submit" className="btn-sharp bg-brand text-white hover:bg-brand-hover" data-testid={`${module}-submit-btn`}>Submit</Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {items.length === 0 ? (
        <div className="border-2 border-dashed border-border p-16 text-center">
          {Icon && <Icon size={48} weight="duotone" className="mx-auto opacity-40" />}
          <div className="font-display text-xl font-bold mt-4">No entries yet</div>
          <div className="text-sm text-muted-foreground mt-1">{emptyMessage}</div>
        </div>
      ) : (
        <div className="bg-background border border-border overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface border border-border-subtle rounded-lg text-ink">
              <tr>
                {columns.map((c) => <th key={c.key} className={`text-left px-4 py-3 label-eyebrow text-warning ${c.className || ""}`}>{c.label}</th>)}
                <th></th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.item_id} className={`border-t border-border ${openHref ? "cursor-pointer hover:bg-brand-50" : ""}`} onClick={openHref ? (e) => { if (!e.target.closest("button, a")) nav(openHref(it)); } : undefined} data-testid={`${module}-row-${it.item_id}`}>
                  {columns.map((c) => {
                    const raw = it[c.key];
                    const isPerson = raw && typeof raw === "object" && ("display_name" in raw);
                    return (
                      <td key={c.key} className={`px-4 py-3 ${c.className || ""}`}>
                        {c.render ? c.render(it) : isPerson ? personLabel(raw) : (raw ?? "—")}
                      </td>
                    );
                  })}
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {rowActions && rowActions(it, load)}
                    {openHref && <Button variant="outline" size="sm" onClick={() => nav(openHref(it))} className="ml-1" data-testid={`${module}-open-${it.item_id}`}>Open</Button>}
                    {it.can_edit !== false && <Button variant="ghost" size="sm" onClick={() => remove(it.item_id)} className="text-destructive ml-1" data-testid={`${module}-del-${it.item_id}`}><Trash /></Button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
