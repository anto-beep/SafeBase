import { useEffect, useState } from "react";
import api from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, Trash, Clipboard, QrCode, CheckCircle } from "@phosphor-icons/react";
import { toast } from "sonner";
import { AssignPanel, InductionEditor, ProgressPanel } from "@/components/inductions/Builder";
import { QRCodeSVG } from "qrcode.react";
import StarterInductions from "@/components/inductions/StarterInductions";

function KioskLog() {
  const [d, setD] = useState(null);
  useEffect(() => {
    const load = () => api.get("/tradeinduct/kiosk-log").then((r) => setD(r.data)).catch(() => setD(false));
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, []);
  if (d === false) return null;
  return (
    <section className="bg-surface border border-border-subtle rounded-lg p-5" data-testid="kiosk-log">
      <div className="flex flex-wrap items-baseline gap-3"><h2 className="font-display text-[20px] font-semibold flex-1">Inducted Today</h2>
        <span className="text-[14px] font-semibold text-brand-800" data-testid="kiosk-log-count">{d ? `${d.completed} completed` : "Loading"}{d?.failed ? ` · ${d.failed} not yet passed` : ""}</span>
        <span className="text-[12px] text-ink-secondary">Updates every 20 seconds</span></div>
      {d && d.rows.length === 0 && <p className="text-ink-secondary mt-2">Nobody has completed a site QR induction today.</p>}
      {d && d.rows.length > 0 && <div className="overflow-x-auto mt-3"><table className="w-full text-[14px]"><thead><tr className="text-left text-ink-secondary">{["Time", "Name", "Type", "Company", "Induction", "Certificate"].map((h) => <th key={h} className="pb-2 pr-3">{h}</th>)}</tr></thead>
        <tbody>{d.rows.map((r) => <tr key={r.submission_id} className="border-t border-border-subtle" data-testid={`kiosk-log-${r.submission_id}`}><td className="py-2 pr-3 whitespace-nowrap">{new Date(r.at).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit" })}</td>
          <td className="py-2 pr-3 font-semibold">{r.name}</td><td className="py-2 pr-3 capitalize">{r.visitor_type}</td><td className="py-2 pr-3">{r.company || "-"}</td><td className="py-2 pr-3">{r.program_title}</td>
          <td className="py-2 pr-3 font-mono">{r.passed ? r.certificate_id : <span className="text-[#8a3a06] font-sans font-semibold">Not passed ({r.score}%)</span>}</td></tr>)}</tbody></table></div>}
    </section>
  );
}

export default function Tradeinduct() {
  const [programs, setPrograms] = useState([]);
  const [submissions, setSubmissions] = useState({});
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: "", site: "", trade: "" });
  const [defaultQs, setDefaultQs] = useState({ industry: "trades", questions: [] });
  const [panel, setPanel] = useState(null);
  const tab = (p, k, l) => <button type="button" onClick={() => setPanel(panel?.pid === p.program_id && panel.k === k ? null : { pid: p.program_id, k })} className={`h-10 px-3 rounded-md border text-[14px] font-semibold ${panel?.pid === p.program_id && panel.k === k ? "bg-brand text-white border-brand" : "border-border-strong"}`} data-testid={`induction-${k}-${p.program_id}`}>{l}</button>;

  const load = () => api.get("/tradeinduct/programs").then((r) => setPrograms(r.data)).catch(() => {});
  const [sites, setSites] = useState([]);
  useEffect(() => { load(); api.get("/sites").then((r) => setSites(r.data || [])).catch(() => {}); }, []);
  // Fetch the industry-aware default question bank so the modal preview shows
  // the right credential checks (RSA for hospitality, AHPRA for healthcare,
  // White Card for trades, etc.)
  useEffect(() => {
    api.get("/tradeinduct/default-questions").then((r) => setDefaultQs(r.data)).catch(() => {});
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post("/tradeinduct/programs", form);
      toast.success("Induction program created");
      setForm({ title: "", site: "", trade: "" });
      setOpen(false);
      load();
    } catch (e2) { toast.error(e2?.response?.data?.detail || "Failed"); }
  };

  const remove = async (id) => {
    await api.delete(`/tradeinduct/programs/${id}`);
    toast.success("Removed");
    load();
  };

  const loadSubs = async (pid) => {
    const r = await api.get(`/tradeinduct/programs/${pid}/submissions`);
    setSubmissions((s) => ({ ...s, [pid]: r.data }));
  };

  const copyLink = (code) => {
    const url = `${window.location.origin}/induct/${code}`;
    navigator.clipboard.writeText(url);
    toast.success("Induction link copied");
  };

  return (
    <div className="space-y-6" data-testid="tradeinduct-page">
      <div className="flex items-end justify-between flex-wrap gap-4 border-b border-border pb-6">
        <div>
<h1 className="font-display text-4xl font-semibold mt-1">Induction Portal.</h1>
          <p className="text-muted-foreground mt-2 max-w-xl">Build an induction step by step, add questions with a pass mark, assign it to people, roles or sites, and track who has finished. Workers complete it in SafeBase and sign. Visitors can still use the invite code.</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button className="btn-sharp h-12 bg-brand text-white hover:bg-brand-hover" data-testid="induction-create-btn">
              <Plus className="mr-2" weight="bold" />New induction
            </Button>
          </DialogTrigger>
          <DialogContent className="rounded-md max-w-lg border-border-strong">
            <DialogHeader>
              <DialogTitle className="font-display text-2xl">New induction program</DialogTitle>
              <DialogDescription className="sr-only">Create a reusable induction with an invite code.</DialogDescription>
            </DialogHeader>
            <form onSubmit={submit} className="space-y-4">
              <div><Label className="label-eyebrow">Title</Label><Input list="induction-title-options" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Choose one or type your own" className="mt-2 h-11 rounded-md border-border-strong" required data-testid="induction-f-title" />
                <datalist id="induction-title-options">{["General Site Induction", "Contractor Induction", "Visitor Induction", "New Starter Induction", "Working At Heights Induction", "Confined Space Induction", "Hot Works Induction", "Plant And Equipment Induction", "Emergency Procedures Induction"].map((t) => <option key={t} value={t} />)}</datalist></div>
              <div><Label className="label-eyebrow">Site</Label>
                <select value={form.site} onChange={(e) => setForm({ ...form, site: e.target.value })} className="mt-2 h-11 w-full px-3 rounded-md border border-border-strong bg-surface" data-testid="induction-f-site">
                  <option value="">All sites</option>{sites.map((x) => <option key={x.site_id} value={x.name}>{x.name}</option>)}</select></div>
              <div><Label className="label-eyebrow">Trade Or Work Type (Optional)</Label><Input list="induction-trade-options" value={form.trade} onChange={(e) => setForm({ ...form, trade: e.target.value })} placeholder="e.g. Electrical. Leave blank for everyone" className="mt-2 h-11 rounded-md border-border-strong" data-testid="induction-f-trade" />
                <p className="mt-1 text-[13px] text-ink-secondary">Only fill this in if the induction is for one trade. Workers of that trade see it first.</p>
                <datalist id="induction-trade-options">{["Electrical", "Plumbing", "HVAC", "Carpentry", "Concreting", "Scaffolding", "Painting", "Labourer", "Plant Operator"].map((t) => <option key={t} value={t} />)}</datalist></div>
              {defaultQs.questions?.length > 0 && (
                <div className="border border-border-strong/20 bg-muted p-3" data-testid="induction-industry-preview">
                  <div className="label-eyebrow text-ink">Default {defaultQs.industry} questions</div>
                  <ul className="mt-2 text-xs text-muted-foreground space-y-1 list-disc pl-5">
                    {defaultQs.questions.slice(0, 4).map((q, i) => (
                      <li key={i}>{q.q}{q.required && <span className="text-red-600 font-bold ml-1">*</span>}</li>
                    ))}
                    {defaultQs.questions.length > 4 && (
                      <li className="text-[10px] text-muted-foreground/70">+ {defaultQs.questions.length - 4} more, auto-applied on create</li>
                    )}
                  </ul>
                </div>
              )}
              <div className="flex justify-end gap-2"><Button type="button" variant="outline" className="btn-sharp border-border-strong" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" className="btn-sharp bg-brand text-white" data-testid="induction-submit">Create</Button></div>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {programs.length === 0 ? (
        <div className="border-2 border-dashed border-border p-16 text-center">
          <QrCode size={48} weight="duotone" className="mx-auto opacity-40" />
          <div className="font-display text-xl font-bold mt-4">No inductions yet</div>
          <div className="text-sm text-muted-foreground mt-1">Create your first site induction. Worker invites go live instantly.</div>
        </div>
      ) : (<>
        <StarterInductions sites={sites} />
        <KioskLog />
        <div className="grid grid-cols-1 gap-4">
          {programs.map((p) => (
            <div key={p.program_id} className="border border-border bg-background p-5" data-testid={`induction-card-${p.program_id}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-display text-lg font-semibold">{p.title}</div>
                  <div className="text-xs text-muted-foreground">{p.site || "Any site"} · {p.trade || "all trades"}</div>
                </div>
                <Button variant="ghost" size="sm" onClick={() => remove(p.program_id)} className="text-destructive" data-testid={`induction-del-${p.program_id}`}><Trash /></Button>
              </div>
              <div className="mt-4 bg-surface border border-border-subtle rounded-lg text-warning p-4 flex items-center justify-between">
                <div>
                  <div className="label-eyebrow">Invite Code</div>
                  <div className="font-display text-3xl font-semibold">{p.code}</div>
                </div>
                <Button variant="ghost" size="sm" onClick={() => copyLink(p.code)} className="text-warning hover:bg-highlight-tint/10" data-testid={`induction-copy-${p.program_id}`}><Clipboard className="mr-1" />Copy link</Button>
              </div>
              <p className="mt-3 text-[14px] text-ink-secondary">{(p.sections || []).length} steps · {(p.quiz || []).length} questions · pass mark {p.pass_mark || 80}% · {p.refresher_months ? `refresher every ${p.refresher_months} months` : "no refresher"}</p>
              <div className="mt-3 flex flex-wrap gap-2">{tab(p, "edit", "Set Up Steps And Quiz")}{tab(p, "assign", "Assign")}{tab(p, "progress", "Progress")}{tab(p, "qr", "Site QR Code")}</div>
              {panel?.pid === p.program_id && <div className="mt-4 border-t border-border-subtle pt-4">
                {panel.k === "edit" && <InductionEditor p={p} onSaved={(n) => setPrograms((ps) => ps.map((x) => (x.program_id === n.program_id ? n : x)))} onClose={() => setPanel(null)} />}
                {panel.k === "assign" && <AssignPanel p={p} />}
                {panel.k === "qr" && <div className="flex flex-wrap gap-5 items-center" data-testid={`induction-qr-panel-${p.program_id}`}>
                  <div id={`qr-${p.program_id}`} className="p-4 bg-white rounded-lg border border-border-subtle"><QRCodeSVG value={`${window.location.origin}/induct/${p.code}`} size={200} data-testid={`induction-qr-${p.program_id}`} /></div>
                  <div className="space-y-2 max-w-sm"><p className="font-semibold">Visitors and subcontractors scan this at the gate. No account needed.</p>
                    <p className="text-[14px] text-ink-secondary">Print it for the site entry, or open the kiosk on a site tablet. Each person gets a certificate when they pass.</p>
                    <div className="flex flex-wrap gap-2"><a href={`/induct/${p.code}`} target="_blank" rel="noreferrer" className="h-10 px-3 rounded-md bg-brand text-white font-semibold inline-flex items-center" data-testid={`induction-kiosk-open-${p.program_id}`}>Open Kiosk</a>
                      <button type="button" className="h-10 px-3 rounded-md border border-border-strong font-semibold" onClick={() => { const w = window.open(""); w.document.write(`<h1 style="font-family:sans-serif">${p.title}</h1><p style="font-family:sans-serif">Scan to complete your site induction</p>${document.getElementById(`qr-${p.program_id}`).innerHTML}`); w.print(); }} data-testid={`induction-qr-print-${p.program_id}`}>Print QR Poster</button></div></div></div>}{panel.k === "progress" && <ProgressPanel p={p} />}</div>}
              <div className="mt-4">
                <button onClick={() => loadSubs(p.program_id)} className="label-eyebrow text-ink hover:underline" data-testid={`induction-view-subs-${p.program_id}`}>Show submissions</button>
                {submissions[p.program_id] && (
                  <div className="mt-3 space-y-1 text-sm max-h-40 overflow-y-auto">
                    {submissions[p.program_id].length === 0 ? (
                      <div className="text-xs text-muted-foreground">No submissions yet.</div>
                    ) : submissions[p.program_id].map((s) => (
                      <div key={s.submission_id} className="flex justify-between border-b border-border py-1">
                        <span className="font-bold">{s.worker_name || s.worker_email}</span>
                        <span className="text-xs text-muted-foreground flex items-center gap-1"><CheckCircle weight="fill" className="text-emerald-600" size={14} />{new Date(s.submitted_at).toLocaleDateString("en-AU")}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div></>
      )}
    </div>
  );
}
