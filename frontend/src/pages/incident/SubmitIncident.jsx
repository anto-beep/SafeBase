import PersonField from "@/components/PersonField";
import { useState, useEffect } from "react";
import Attachments from "@/components/Attachments";
import { useNavigate } from "react-router-dom";
import api from "@/lib/api";
import { DateTimeInput, TimeInput } from "@/components/DateTimeInput";
import { nowLocalInput, tzShort } from "@/lib/tz";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sparkle, ArrowRight, ArrowLeft, CheckCircle, User, UsersThree, Buildings, Warning, MapPin, House } from "@phosphor-icons/react";
import { toast } from "sonner";
import BodyMap from "./BodyMap";
import AddressAutocomplete from "@/components/AddressAutocomplete";
import { INCIDENT_CATEGORIES, INJURY_NATURES, TREATMENT_OPTIONS } from "./constants";
import { DateInput } from "@/components/DateInput";
import { errText } from "@/lib/usePolicy";
import CareScheme, { CARE_INDUSTRIES, schemeGaps } from "@/components/incident/CareScheme";

const INVOLVED = [
  { key: "me", label: "ME", desc: "I was involved in this incident", icon: User },
  { key: "other", label: "Someone else", desc: "This happened to another person", icon: UsersThree },
  { key: "property", label: "Property only", desc: "No person was injured", icon: Buildings },
  { key: "near_miss", label: "Near miss", desc: "Nothing was damaged but something nearly happened", icon: Warning },
];

export default function SubmitIncident() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [step, setStep] = useState(1);
  const [aiBusy, setAiBusy] = useState(false);
  const [workers, setWorkers] = useState([]);
  const [people, setPeople] = useState([]);
  const [privacy, setPrivacy] = useState({ anonymous: false, notify_choice: "manager", restricted_to: [] });
  const [draftId, setDraftId] = useState(() => new URLSearchParams(window.location.search).get("draft") || new URLSearchParams(window.location.search).get("resume_draft"));
  const [sites, setSites] = useState([]);
  const [sub, setSub] = useState({
    involved_type: "", // me / other / property / near_miss
    involved_people: [],
    description: "",
    category: "",
    was_hurt: "",
    body_parts: [],
    injury_natures: [],
    treatment_given: "",
    treatments: [],
    ambulance: "",
    hospital: "",
    hospital_name: "",
    work_stopped: "",
    first_aider: "",
    treatment_notes: "",
    site: "",
    site_id: "",
    site_location: "",
    location_type: "site", // site / map / wfh
    map_address: "",
    map_lat: null,
    map_lng: null,
    state: "NSW",
    date: nowLocalInput().slice(0, 10),
    time: nowLocalInput().slice(11, 16),
    commuting: "no",
    shift_duration: "",
    witnessed: "",
    witnesses: [],
    other_info: "",
  });

  useEffect(() => {
    api.get("/workers").then((r) => setWorkers(r.data || []));
    api.get("/people-directory").then((r) => setPeople(r.data.people || [])).catch(() => {});
    if (draftId) api.get(`/drafts/${draftId}`).then((r) => { setSub((x) => ({ ...x, ...(r.data.data?.sub || {}) })); setPrivacy((x) => ({ ...x, ...(r.data.data?.privacy || {}) })); setStep(r.data.data?.step || 1); }).catch(() => {});
    api.get("/sites").then((r) => setSites(r.data || [])).catch(() => {});
  }, []);

  useEffect(() => {
    // Auto-fill submitter as the involved person when "ME" selected
    if (sub.involved_type === "me" && sub.involved_people.length === 0 && user) {
      setSub((s) => ({ ...s, involved_people: [{ name: user.name, role: user.role || "", source: "self" }] }));
    }
  }, [sub.involved_type, user]);

  const patch = (k, v) => setSub((s) => ({ ...s, [k]: v }));
  const care = CARE_INDUSTRIES.includes((user?.industry || "").toLowerCase());
  const [fill, setFill] = useState({ fields: {}, gaps: [] });
  const autofill = (site_id) => api.get("/autofill", { params: { form: "incident", site_id: site_id || undefined } }).then((r) => {
    setFill(r.data);
    const f = r.data.fields;
    setSub((s) => ({ ...s, site_id: f.site_id?.value || s.site_id, site: f.site_name?.value || s.site, site_location: s.site_location || f.location?.value || "", state: f.jurisdiction?.value || s.state }));
  }).catch(() => {});
  useEffect(() => { autofill(""); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const src = (k) => fill.fields[k] && <span className="block mt-1 text-[11.5px] text-ink-muted" data-testid={`autofill-src-${k}`}>Filled {fill.fields[k].source}. You can change it.</span>;

  const aiCategorise = async () => {
    if (!sub.description.trim()) return toast.error("Describe what happened first");
    setAiBusy(true);
    try {
      const r = await api.post("/incident-workflow/ai/categorise", { description: sub.description });
      patch("category", r.data.category || "");
      if (r.data.fallback) toast.info("AI unavailable, showing standard suggestion");
      else toast.success(`AI suggests: ${r.data.category}`);
    } catch { toast.error("AI failed"); }
    setAiBusy(false);
  };

  const gaps = (n) => {
    const g = [];
    const blank = (v) => !String(v ?? "").trim();
    if (privacy.notify_choice !== "manager" && n === 1 && !privacy.restricted_to.length) g.push("Who should see this report");
    if (sub.sensitive_type === "sexual_assault") return n === 5 && blank(sub.date) ? ["Date"] : g;
    if (n === 1) {
      if (care) g.push(...schemeGaps(sub));
      if (blank(sub.involved_type)) g.push("Who was involved");
      if (sub.involved_type === "other" && !sub.involved_known) g.push("Do you know the person");
      if (sub.involved_type === "other" && sub.involved_known === "yes" && blank(sub.involved_people[0]?.name)) g.push("Name of the person involved");
    }
    if (n === 2) {
      if (sub.description.trim().length < 10) g.push("What happened (at least 10 characters)");
      if (blank(sub.category)) g.push("Category");
    }
    if (n === 3 && sub.involved_type !== "property") {
      if (blank(sub.was_hurt)) g.push("Was anyone hurt");
      if (sub.was_hurt === "yes" && !sub.body_parts.length) g.push("Body parts injured");
      if (sub.was_hurt === "yes" && !sub.injury_natures.length) g.push("Nature of injury");
    }
    if (n === 4) {
      if (blank(sub.treatment_given)) g.push("Was treatment given");
      if (sub.treatment_given === "yes") {
        if (!sub.treatments.length) g.push("Treatments provided");
        if (blank(sub.ambulance)) g.push("Ambulance called");
        if (blank(sub.hospital)) g.push("Taken to hospital");
        if (sub.hospital === "yes" && blank(sub.hospital_name)) g.push("Which hospital");
        if (blank(sub.work_stopped)) g.push("Work stopped");
      }
    }
    if (n === 5) {
      if (sub.location_type === "site" && blank(sub.site_id) && blank(sub.site)) g.push("Site");
      if (sub.location_type === "map" && blank(sub.map_address)) g.push("Address");
      if (sub.location_type === "wfh" && blank(sub.site_location)) g.push("Specific location");
      if (blank(sub.state)) g.push("State or territory");
      if (blank(sub.date)) g.push("Date");
      if (blank(sub.time)) g.push("Time");
    }
    if (n === 6) {
      if (blank(sub.witnessed)) g.push("Did anyone see what happened");
      if (sub.witnessed === "yes" && !sub.witnesses.some((w) => !blank(w.name))) g.push("At least one witness name");
    }
    return g;
  };
  const [showGaps, setShowGaps] = useState(false);
  const [fileIds, setFileIds] = useState([]);
  const guard = (n) => { const g = gaps(n); if (g.length) { setShowGaps(true); toast.error(`Complete the required fields: ${g.join(", ")}`); return false; } setShowGaps(false); return true; };
  const next = () => { if (guard(step)) setStep((s) => Math.min(6, s + 1)); };
  const back = () => setStep((s) => Math.max(1, s - 1));

  const submit = async () => {
    for (let n = 1; n <= 6; n += 1) { if (gaps(n).length) { setStep(n); guard(n); return; } }
    try {
      const payload = {
        title: sub.description.slice(0, 80) || "Incident",
        incident_type: sub.category || null,
        submission: sub,
        anonymous: privacy.anonymous,
        notify_choice: privacy.notify_choice,
        restricted_to: privacy.notify_choice === "manager" ? [] : privacy.restricted_to,
      };
      const r = await api.post("/incident-workflow", payload, { silent: true });
      if (fileIds.length) await api.post("/files/attach", { file_ids: fileIds, record_type: "incident", record_id: r.data.incident_id }, { silent: true }).catch(() => {});
      toast.success(`Lodged. Record Number: ${r.data.reference}`);
      if (draftId) api.delete(`/drafts/${draftId}`, { silent: true }).catch(() => {});

      // AUTO-TRIAGE: run the incident against SIRS / NDIS / NHVR matrices.
      // If any pipeline fires, create a draft regulator case so the 24h clock starts
      // automatically, no owner needs to remember to run triage manually.
      try {
        const industry = user?.industry || "trades";
        const triageBody = {
          industry,
          incident_type: [sub.category, sub.injury_type, sub.treatment].filter(Boolean).join(" "),
          description: sub.description || "",
          state: sub.state || "",
        };
        const tr = await api.post("/regulator-pipeline/triage", triageBody);
        if (tr?.data?.match_count > 0) {
          const drafted = await api.post("/regulator-pipeline/draft", { ...triageBody, incident_id: r.data.incident_id }, { silent: true }).then(() => true).catch(() => false);
          const names = tr.data.matches.map((m) => `${m.pipeline} (${m.priority})`).join(" · ");
          toast.warning(`Regulator notification required: ${names}. ${drafted ? "Draft case started, review in Regulator Cases." : "Notify the regulator directly, see the incident for details."}`, { duration: 8000 });
        }
      } catch (e) { /* non-blocking */ }

      nav(`/dashboard/incidents/${r.data.incident_id}`);
    } catch (e) { toast.error(errText(e, "Submission failed")); }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6" data-testid="incident-submit">
      <div className="border-b-2 border-border-strong pb-4">
<h1 className="font-display text-3xl font-semibold mt-1">Report an Incident</h1>
        <p className="text-muted-foreground mt-1 text-sm">Step {step} of 6 · takes about 3 minutes · plain language, no jargon.</p>
      </div>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5, 6].map((s) => (
          <div key={s} className={`flex-1 h-1.5 ${s <= step ? "bg-brand" : "bg-muted"}`} data-testid={`progress-${s}`} />
        ))}
      </div>

      {/* STEP 1 */}
      {step === 1 && care && <CareScheme sub={sub} patch={patch} />}
      {step === 1 && (
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-semibold">Who Was Involved? <span className="req-tag">Required</span></h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {INVOLVED.map((o) => (
              <button
                type="button"
                key={o.key}
                onClick={() => setSub((x) => ({ ...x, involved_type: o.key, involved_people: o.key === "other" ? [] : x.involved_people.filter((p) => o.key === "me" && p.source === "self") }))}
                className={`border-2 p-5 text-left transition ${sub.involved_type === o.key ? "border-border-strong bg-brand text-white" : "border-border hover:border-border-strong"}`}
                data-testid={`involved-${o.key}`}
              >
                <o.icon size={28} weight="bold" />
                <div className="font-display font-semibold text-xl mt-2">{o.label}</div>
                <div className="text-xs mt-1 opacity-80">{o.desc}</div>
              </button>
            ))}
          </div>
          <div className="rounded-lg border-2 border-brand-100 bg-brand-50 p-4 flex flex-wrap items-center gap-3" data-testid="anon-report-box">
            <div className="flex-1 min-w-[240px]"><p className="font-semibold text-[16px] text-brand-900">Prefer not to give your name?</p><p className="text-[15px] text-ink-secondary">Report a concern, hazard or incident anonymously or confidentially. Only the named reviewers can read it.</p></div>
            <Button type="button" variant="outline" onClick={async () => {
              // The phone app cannot open new windows, and browsers block a window opened after a wait, so open it first.
              const embedded = localStorage.getItem("sb_embedded") === "1";
              const w = embedded ? null : window.open("", "_blank");
              try {
                const r = await api.get("/speak-up/link");
                const url = `/speak-up/${r.data.token}`;
                if (w) { w.opener = null; w.location.href = url; } else window.location.assign(url);
              } catch (e) { w?.close(); toast.error(errText(e)); }
            }} data-testid="anon-report-btn">Report Anonymously</Button>
          </div>
          {sub.involved_type === "other" && (
            <div className="border border-border p-4 space-y-2">
              <Label className="label-eyebrow">Do you know the person? <span className="req-tag">Required</span></Label>
              <div className="flex gap-2">{[["yes", "Yes, I know them"], ["no", "No, I do not know them"]].map(([k, l]) => (
                <button key={k} type="button" onClick={() => setSub((x) => ({ ...x, involved_known: k, involved_people: k === "no" ? [{ name: "Unknown person", source: "unknown" }] : [] }))}
                  aria-pressed={sub.involved_known === k} className={`h-11 px-4 border-2 font-semibold ${sub.involved_known === k ? "border-border-strong bg-brand text-white" : "border-border"}`} data-testid={`involved-known-${k}`}>{l}</button>))}</div>
              {sub.involved_known === "no" && <Input data-testid="involved-unknown-desc" placeholder="Describe them if you can, for example: visitor in a red jacket" value={sub.involved_people[0]?.role || ""} onChange={(e) => patch("involved_people", [{ name: "Unknown person", role: e.target.value, source: "unknown" }])} className="h-11 rounded-md border-border-strong" />}
            </div>
          )}
          {sub.involved_type === "other" && sub.involved_known === "yes" && (
            <div className="border border-border p-4 space-y-2">
              <Label className="label-eyebrow">Who was involved? <span className="req-tag">Required</span></Label>
              <p className="text-[13px] text-ink-secondary">Choose someone already in SafeBase first. If they are not listed, add them manually.</p>
              <Select value={sub.involved_people[0]?.worker_id || sub.involved_people[0]?.user_id || (sub.involved_people[0]?.source === "manual" ? "__manual__" : "")}
                onValueChange={(v) => {
                  if (v === "__manual__") patch("involved_people", [{ name: "", role: "", source: "manual" }]);
                  else { const w = people.find((x) => x.id === v); patch("involved_people", [{ name: w?.name, role: w?.role, worker_id: w?.kind === "worker" ? v : undefined, user_id: w?.kind === "user" ? v : undefined, source: "roster" }]); }
                }}>
                <SelectTrigger className="h-11 rounded-md border-border-strong" data-testid="involved-select"><SelectValue placeholder="Choose a worker, or add the person manually" /></SelectTrigger>
                <SelectContent>
                  {people.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}{w.role ? ` · ${w.role}` : ""}</SelectItem>)}
                  <SelectItem value="__manual__" data-testid="involved-manual">Not listed: add the person manually</SelectItem>
                </SelectContent>
              </Select>
              {sub.involved_people[0]?.source === "manual" && (
                <div className="grid grid-cols-2 gap-2 mt-2">
                  <Input data-testid="involved-manual-name" placeholder="First and last name (required)" value={sub.involved_people[0].name || ""} onChange={(e) => patch("involved_people", [{ ...sub.involved_people[0], name: e.target.value }])} className="h-11 rounded-md border-border-strong" />
                  <Input data-testid="involved-manual-role" placeholder="Role or relationship, e.g. visitor" value={sub.involved_people[0].role || ""} onChange={(e) => patch("involved_people", [{ ...sub.involved_people[0], role: e.target.value }])} className="h-11 rounded-md border-border-strong" />
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {step === 1 && (
        <section className="mt-6 rounded-xl border-2 border-border p-5 space-y-4" data-testid="incident-privacy">
          <h3 className="font-display text-xl font-semibold">Who should see this report?</h3>
          <div className="grid md:grid-cols-3 gap-2">{[["manager", "Notify my manager", "Your manager and the safety team can see it"], ["hr", "Only HR", "Locked to the HR person you choose"], ["user", "A specific person", "Locked to that one person"]].map(([k, l, d]) => (
            <button key={k} type="button" onClick={() => setPrivacy((x) => ({ ...x, notify_choice: k, restricted_to: [] }))} aria-pressed={privacy.notify_choice === k}
              className={`text-left p-3 border-2 ${privacy.notify_choice === k ? "border-border-strong bg-brand text-white" : "border-border"}`} data-testid={`notify-${k}`}><span className="font-semibold block">{l}</span><span className="text-[13px]">{d}</span></button>))}</div>
          {privacy.notify_choice !== "manager" && (
            <Select value={privacy.restricted_to[0] || ""} onValueChange={(v) => setPrivacy((x) => ({ ...x, restricted_to: [v] }))}>
              <SelectTrigger className="h-11 rounded-md border-border-strong" data-testid="restrict-person"><SelectValue placeholder={privacy.notify_choice === "hr" ? "Choose the HR person" : "Choose the person"} /></SelectTrigger>
              <SelectContent>{people.filter((p) => p.kind === "user").map((p) => <SelectItem key={p.id} value={p.id}>{p.name}{p.role ? ` · ${p.role}` : ""}</SelectItem>)}</SelectContent>
            </Select>
          )}
          <label className="flex items-center gap-2 text-[15px]"><input type="checkbox" checked={sub.sensitive_type === "sexual_assault"} onChange={(e) => { patch("sensitive_type", e.target.checked ? "sexual_assault" : ""); if (e.target.checked) setPrivacy((x) => ({ ...x, notify_choice: x.notify_choice === "manager" ? "user" : x.notify_choice })); }} data-testid="sensitive-sa" />This is about sexual assault or sexual harassment</label>
          {sub.sensitive_type === "sexual_assault" && <p className="rounded-md border-2 border-[#7c3aed] bg-[#f5f3ff] p-3 text-[14px]" data-testid="sensitive-note">You choose how much to share. Only the date and the person you choose above are required; every other detail is optional. Only that person will be able to open this report. Support is available 24 hours a day from 1800RESPECT on 1800 737 732.</p>}
          <label className="flex items-center gap-2 text-[15px]"><input type="checkbox" checked={privacy.anonymous} onChange={(e) => setPrivacy((x) => ({ ...x, anonymous: e.target.checked }))} data-testid="anonymous-check" />Submit without my name</label>
        </section>
      )}

      {/* STEP 2 */}
      {step === 2 && (
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-semibold">Tell Us What Happened <span className="req-tag">Required</span></h2>
          <p className="text-sm text-muted-foreground">Describe it in your own words. Don't worry about being technical.</p>
          <Textarea rows={8} value={sub.description} onChange={(e) => patch("description", e.target.value)}
            placeholder="What were you doing, what went wrong, what did you see or experience?"
            className="rounded-md border-border-strong" data-testid="f-description" />
          <div className="flex items-end justify-between gap-3 flex-wrap">
            <Button onClick={aiCategorise} disabled={aiBusy || !sub.description.trim()} variant="outline"
              className="btn-sharp border-border-strong" data-testid="ai-categorise-btn">
              <Sparkle className="mr-2" weight="fill" />{aiBusy ? "Thinking…" : "AI suggest category"}
            </Button>
            <div className="flex-1 min-w-[220px]">
              <Label className="label-eyebrow">Category <span className="req-tag">Required</span></Label>
              <Select value={sub.category || "__none__"} onValueChange={(v) => patch("category", v === "__none__" ? "" : v)}>
                <SelectTrigger className="mt-1 h-11 rounded-md border-border-strong" data-testid="f-category"><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent><SelectItem value="__none__">—</SelectItem>{INCIDENT_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
        </section>
      )}

      {/* STEP 3 */}
      {step === 3 && (
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-semibold">Were Any Body Parts Injured?{sub.involved_type !== "property" && <span className="req-tag">Required</span>}</h2>
          {sub.involved_type === "property" && <div className="text-sm text-muted-foreground">Skipping, property-only incident.</div>}
          {sub.involved_type !== "property" && (
            <>
              <div className="grid grid-cols-3 gap-2">
                {["yes", "no", "unsure"].map((v) => (
                  <button type="button" key={v} onClick={() => patch("was_hurt", v)}
                    className={`border-2 p-4 text-sm font-bold ${sub.was_hurt === v ? "border-border-strong bg-brand text-white" : "border-border"}`}
                    data-testid={`hurt-${v}`}>
                    {v.toUpperCase()}
                  </button>
                ))}
              </div>
              {sub.was_hurt === "yes" && (
                <>
                  <BodyMap value={sub.body_parts} onChange={(v) => patch("body_parts", v)} />
                  <div>
                    <Label className="label-eyebrow">Nature of injury <span className="req-tag">Required</span></Label>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {INJURY_NATURES.map((n) => (
                        <button type="button" key={n}
                          onClick={() => patch("injury_natures", sub.injury_natures.includes(n) ? sub.injury_natures.filter((x) => x !== n) : [...sub.injury_natures, n])}
                          className={`px-3 py-1 text-xs font-bold border-2 ${sub.injury_natures.includes(n) ? "bg-brand text-ink-inverse border-border-strong" : "bg-background border-border hover:border-border-strong"}`}>
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </section>
      )}

      {/* STEP 4 */}
      {step === 4 && (
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-semibold">Immediate Treatment <span className="req-tag">Required</span></h2>
          <div className="grid grid-cols-3 gap-2">
            {["yes", "no", "unsure"].map((v) => (
              <button type="button" key={v} onClick={() => patch("treatment_given", v)}
                className={`border-2 p-3 text-sm font-bold ${sub.treatment_given === v ? "border-border-strong bg-brand text-white" : "border-border"}`}>
                {v.toUpperCase()}
              </button>
            ))}
          </div>
          {sub.treatment_given === "yes" && (
            <>
              <div>
                <Label className="label-eyebrow">Treatments provided <span className="req-tag">Required</span></Label>
                <div className="mt-2 flex flex-wrap gap-1">
                  {TREATMENT_OPTIONS.map((t) => (
                    <button type="button" key={t}
                      onClick={() => patch("treatments", sub.treatments.includes(t) ? sub.treatments.filter((x) => x !== t) : [...sub.treatments, t])}
                      className={`px-3 py-1 text-xs font-bold border-2 ${sub.treatments.includes(t) ? "bg-brand text-ink-inverse border-border-strong" : "bg-background border-border hover:border-border-strong"}`}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              {sub.treatments.includes("Other") && <Input value={sub.treatment_other || ""} onChange={(e) => patch("treatment_other", e.target.value)} placeholder="Describe the other treatment (required)" className="h-11 rounded-md border-border-strong" data-testid="treatment-other" />}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <Label className="label-eyebrow">Ambulance called? <span className="req-tag">Required</span></Label>
                  <Select value={sub.ambulance || "__none__"} onValueChange={(v) => patch("ambulance", v === "__none__" ? "" : v)}>
                    <SelectTrigger className="mt-1 h-11 rounded-md border-border-strong"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="__none__">—</SelectItem><SelectItem value="yes">Yes</SelectItem><SelectItem value="no">No</SelectItem></SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="label-eyebrow">Taken to hospital? <span className="req-tag">Required</span></Label>
                  <Select value={sub.hospital || "__none__"} onValueChange={(v) => patch("hospital", v === "__none__" ? "" : v)}>
                    <SelectTrigger className="mt-1 h-11 rounded-md border-border-strong"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="__none__">—</SelectItem><SelectItem value="yes">Yes</SelectItem><SelectItem value="no">No</SelectItem></SelectContent>
                  </Select>
                </div>
                {sub.hospital === "yes" && (
                  <Input placeholder="Which hospital / medical facility?" value={sub.hospital_name} onChange={(e) => patch("hospital_name", e.target.value)} className="md:col-span-2 h-11 rounded-md border-border-strong" />
                )}
                <div className="md:col-span-2">
                  <Label className="label-eyebrow">Work stopped? <span className="req-tag">Required</span></Label>
                  <Select value={sub.work_stopped || "__none__"} onValueChange={(v) => patch("work_stopped", v === "__none__" ? "" : v)}>
                    <SelectTrigger className="mt-1 h-11 rounded-md border-border-strong"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">—</SelectItem>
                      <SelectItem value="stopped">Yes, fully stopped</SelectItem>
                      <SelectItem value="area">Yes, area cordoned</SelectItem>
                      <SelectItem value="continued">No, continued</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="md:col-span-2">
                  <Label className="label-eyebrow">First aider (optional)</Label>
                  <div className="mt-1"><PersonField value={sub.first_aider} onChange={(v) => patch("first_aider", v)} testId="sub-first-aider" required={false} /></div>
                </div>
                <Textarea rows={3} placeholder="Additional treatment notes" value={sub.treatment_notes} onChange={(e) => patch("treatment_notes", e.target.value)} className="md:col-span-2 rounded-md border-border-strong" />
              </div>
            </>
          )}
        </section>
      )}

      {/* STEP 5 */}
      {step === 5 && (
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-semibold">Where and When</h2>

          {/* Location type, 3 large tiles: Site / Map / Work from home */}
          <div>
            <Label className="label-eyebrow">Where did it happen? <span className="req-tag">Required</span></Label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2 mt-2">
              {[
                { v: "site", label: "Site", desc: "A registered site / location from your Site Register.", icon: Buildings },
                { v: "map",  label: "Map",  desc: "Anywhere else, pick an address (Google Places).", icon: MapPin },
                { v: "wfh",  label: "Work from home", desc: "The worker's home workplace.", icon: House },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = sub.location_type === opt.v;
                return (
                  <button
                    type="button"
                    key={opt.v}
                    onClick={() => patch("location_type", opt.v)}
                    className={`text-left border-2 p-3 flex gap-3 items-start ${active ? "border-border-strong bg-brand text-white" : "border-border hover:border-border-strong"}`}
                    data-testid={`f-location-type-${opt.v}`}
                  >
                    <Icon size={22} weight="bold" />
                    <div>
                      <div className="font-bold text-sm">{opt.label.toUpperCase()}</div>
                      <div className="text-xs opacity-80 mt-1">{opt.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Conditional fields based on location_type */}
          {sub.location_type === "site" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <Label className="label-eyebrow">Site <span className="req-tag">Required</span></Label>
                <Select
                  value={sub.site_id || "__none__"}
                  onValueChange={(v) => {
                    if (v === "__none__") { patch("site_id", ""); patch("site", ""); return; }
                    const s = sites.find((x) => x.site_id === v);
                    patch("site_id", v); patch("site", s?.name || ""); patch("site_location", ""); autofill(v);
                  }}
                >
                  <SelectTrigger className="mt-1 h-11 rounded-md border-border-strong" data-testid="f-site-id"><SelectValue placeholder="Pick a site from your register" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">— None / not in register —</SelectItem>
                    {sites.map((s) => <SelectItem key={s.site_id} value={s.site_id}>{s.name}{s.address ? ` · ${s.address.slice(0, 40)}` : ""}</SelectItem>)}
                  </SelectContent>
                </Select>
                {src("site_id")}
                {fill.gaps.map((g) => <span key={g.field} className="block text-[11.5px] text-warning" data-testid={`autofill-gap-${g.field}`}>{g.message}. Fix it once and every form fills it.</span>)}
                <a href="/dashboard/sites" target="_blank" rel="noreferrer" className="text-[11px] underline text-muted-foreground mt-1 inline-block">Manage sites →</a>
              </div>
              <div>
                <Label className="label-eyebrow">Site free-text (if not in register)</Label>
                <Input
                  value={sub.site}
                  onChange={(e) => patch("site", e.target.value)}
                  placeholder="Site name or description"
                  className="mt-1 h-11 rounded-md border-border-strong"
                  data-testid="f-site"
                />
              </div>
              <div className="md:col-span-2">
                <Label className="label-eyebrow">Specific location on site</Label>
                <Input value={sub.site_location} onChange={(e) => patch("site_location", e.target.value)} placeholder="e.g. Ground floor bathroom" className="mt-1 h-11 rounded-md border-border-strong" data-testid="f-site-location" />{src("location")}
              </div>
            </div>
          )}

          {sub.location_type === "map" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="md:col-span-2">
                <Label className="label-eyebrow">Address (Google search) <span className="req-tag">Required</span></Label>
                <AddressAutocomplete
                  value={sub.map_address}
                  onChange={(v) => patch("map_address", v)}
                  onSelect={(place) => {
                    patch("map_address", place.formatted_address || place.name || "");
                    const loc = place.geometry?.location;
                    patch("map_lat", loc?.lat ? loc.lat() : null);
                    patch("map_lng", loc?.lng ? loc.lng() : null);
                  }}
                  placeholder="Start typing an address…"
                  data-testid="f-map-address"
                />
              </div>
              <div className="md:col-span-2">
                <Label className="label-eyebrow">Specific location detail (optional)</Label>
                <Input value={sub.site_location} onChange={(e) => patch("site_location", e.target.value)} placeholder="e.g. Footpath outside main entrance" className="mt-1 h-11 rounded-md border-border-strong" />
              </div>
            </div>
          )}

          {sub.location_type === "wfh" && (
            <div className="bg-muted border border-border p-4 text-sm space-y-2">
              <div className="font-bold">Work from home</div>
              <p className="text-muted-foreground">The incident occurred at the worker's home workplace. The worker's address on file will be used as the location reference.</p>
              <div>
                <Label className="label-eyebrow">Specific location (e.g. home office, garage) <span className="req-tag">Required</span></Label>
                <Input value={sub.site_location} onChange={(e) => patch("site_location", e.target.value)} placeholder="e.g. Home office desk" className="mt-1 h-11 rounded-md border-border-strong" />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <Label className="label-eyebrow">State / territory <span className="req-tag">Required</span></Label>
              <Select value={sub.state} onValueChange={(v) => patch("state", v)}>
                <SelectTrigger className="mt-1 h-11 rounded-md border-border-strong" data-testid="f-state"><SelectValue /></SelectTrigger>
                <SelectContent>{["NSW", "VIC", "QLD", "WA", "SA", "TAS", "NT", "ACT"].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label className="label-eyebrow">Date <span className="req-tag">Required</span></Label>
              <DateInput max={nowLocalInput().slice(0, 10)} value={sub.date} onChange={(e) => patch("date", e.target.value)} className="mt-1 h-11 rounded-md border-border-strong" />
            </div>
            <div>
              <Label className="label-eyebrow">Time <span className="req-tag">Required</span></Label>
              <div className="flex items-center gap-2"><TimeInput value={sub.time} onChange={(e) => patch("time", e.target.value)} className="mt-1" data-testid="incident-time" /><span className="mt-1 text-[13px] font-semibold text-ink-secondary" data-testid="incident-time-tz">{tzShort()}</span></div>
            </div>
            <div>
              <Label className="label-eyebrow">Commuting?</Label>
              <Select value={sub.commuting} onValueChange={(v) => patch("commuting", v)}>
                <SelectTrigger className="mt-1 h-11 rounded-md border-border-strong"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="no">No, at work</SelectItem>
                  <SelectItem value="to_work">Yes, to Work</SelectItem>
                  <SelectItem value="from_work">Yes, from work</SelectItem>
                  <SelectItem value="between">Yes, between locations</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="md:col-span-2">
              <Label className="label-eyebrow">Shift duration when it happened</Label>
              <Select value={sub.shift_duration || "__none__"} onValueChange={(v) => patch("shift_duration", v === "__none__" ? "" : v)}>
                <SelectTrigger className="mt-1 h-11 rounded-md border-border-strong"><SelectValue placeholder="Optional" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">—</SelectItem>
                  <SelectItem value="<1">Less than 1 hour</SelectItem>
                  <SelectItem value="1-2">1–2 hours</SelectItem>
                  <SelectItem value="2-4">2–4 hours</SelectItem>
                  <SelectItem value="4-6">4–6 hours</SelectItem>
                  <SelectItem value="6-8">6–8 hours</SelectItem>
                  <SelectItem value=">8">More than 8 hours</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </section>
      )}

      {/* STEP 6 */}
      {step === 6 && (
        <section className="space-y-4">
          <h2 className="font-display text-2xl font-semibold">Did Anyone See What Happened? <span className="req-tag">Required</span></h2>
          <div className="grid grid-cols-3 gap-2">
            {["yes", "no", "unsure"].map((v) => (
              <button type="button" key={v} onClick={() => patch("witnessed", v)}
                className={`border-2 p-3 text-sm font-bold ${sub.witnessed === v ? "border-border-strong bg-brand text-white" : "border-border"}`}>
                {v.toUpperCase()}
              </button>
            ))}
          </div>
          {sub.witnessed === "yes" && (
            <div className="space-y-2">
              {sub.witnesses.map((w, i) => (
                <div key={i} className="grid grid-cols-1 md:grid-cols-4 gap-2 items-center border border-border p-2">
                  <Input placeholder="Name" value={w.name} onChange={(e) => { const n = [...sub.witnesses]; n[i] = { ...n[i], name: e.target.value }; patch("witnesses", n); }} className="h-9 rounded-md border-border-strong" />
                  <Input placeholder="Role" value={w.role || ""} onChange={(e) => { const n = [...sub.witnesses]; n[i] = { ...n[i], role: e.target.value }; patch("witnesses", n); }} className="h-9 rounded-md border-border-strong" />
                  <Input placeholder="Contact" value={w.contact || ""} onChange={(e) => { const n = [...sub.witnesses]; n[i] = { ...n[i], contact: e.target.value }; patch("witnesses", n); }} className="h-9 rounded-md border-border-strong" />
                  <Input placeholder="Brief account" value={w.account || ""} onChange={(e) => { const n = [...sub.witnesses]; n[i] = { ...n[i], account: e.target.value }; patch("witnesses", n); }} className="h-9 rounded-md border-border-strong" />
                </div>
              ))}
              <Button type="button" variant="outline" className="btn-sharp border-border-strong" onClick={() => patch("witnesses", [...sub.witnesses, { name: "" }])} data-testid="add-witness">+ Add witness</Button>
            </div>
          )}
          <div>
            <Label className="label-eyebrow">Anything else?</Label>
            <Textarea rows={3} value={sub.other_info} onChange={(e) => patch("other_info", e.target.value)} placeholder="Any other info you want to add…" className="mt-1 rounded-md border-border-strong" />
            <div className="mt-4"><Attachments recordType="incident" onChange={setFileIds} label="Photos, videos and files" testid="incident-attachments" /></div>
          </div>
          <div className="border-2 border-border-strong bg-muted p-4 text-sm space-y-1" data-testid="review-summary">
            <div className="label-eyebrow">Review</div>
            <div><strong>Who:</strong> {sub.involved_type || "—"}{sub.involved_people[0]?.name ? ` · ${sub.involved_people[0].name}` : ""}</div>
            <div><strong>Category:</strong> {sub.category || "—"}</div>
            <div><strong>Description:</strong> {(sub.description || "").slice(0, 120)}{sub.description.length > 120 ? "…" : ""}</div>
            <div><strong>When:</strong> {sub.date} {sub.time}</div>
            <div><strong>Where:</strong> {sub.location_type === "map" ? (sub.map_address || "Map location") : sub.location_type === "wfh" ? "Work from home" : (sub.site || "—")} ({sub.state})</div>
          </div>
        </section>
      )}

      <div className="flex flex-wrap gap-3 justify-between pt-4 border-t border-border">
        {showGaps && gaps(step).length > 0 && <div role="alert" className="basis-full rounded-md border-2 border-danger bg-danger-tint p-3 text-[15px] text-danger font-semibold" data-testid="incident-gaps">Complete the required fields: {gaps(step).join(", ")}</div>}
        <Button variant="outline" className="btn-sharp border-border-strong h-12" onClick={back} disabled={step === 1} data-testid="step-back"><ArrowLeft className="mr-2" />Back</Button>
        <Button variant="outline" className="btn-sharp border-border-strong h-12 ml-auto" onClick={async () => {
          const r = await api.post("/drafts", { draft_id: draftId, form_key: "incident", title: sub.description.slice(0, 60) || "Incident report", link: "/dashboard/incidents/new", data: { sub, privacy, step } }, { silent: true });
          setDraftId(r.data.draft_id); toast.success("Draft saved. Finish it any time from your Inbox.");
        }} data-testid="save-draft-btn">Save draft</Button>
        {step < 6 ? (
          <Button className="btn-sharp bg-brand text-white hover:bg-brand-hover h-12" onClick={next} data-testid="step-next">Next <ArrowRight className="ml-2" /></Button>
        ) : (
          <Button className="btn-sharp bg-red-700 text-white hover:bg-red-800 h-12" onClick={submit} data-testid="confirm-submit-btn"><CheckCircle className="mr-2" weight="fill" />Confirm & submit</Button>
        )}
      </div>
    </div>
  );
}
