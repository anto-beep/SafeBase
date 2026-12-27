import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { Copy, ArrowsClockwise, CheckCircle } from "@phosphor-icons/react";
import api from "@/lib/api";
import PageHeader from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";
import { notify, fmtDate } from "@/lib/notify";
import { Field, Tabs, errText, inputCls, usePolicy } from "@/lib/usePolicy";
import { DateInput } from "@/components/DateInput";

const GROUPS = [["worker", "Worker"], ["supervisor", "Supervisor or team lead"], ["site_manager", "Site, venue, fleet or store manager"], ["safety_manager", "Safety or quality manager"], ["administrator", "Administrator"], ["billing_manager", "Billing manager"], ["external", "External or read only"]];
const EXPIRY = { administrator: "72 hours", billing_manager: "72 hours", safety_manager: "72 hours", site_manager: "7 days", supervisor: "7 days", worker: "14 days", external: "7 days or the end date, whichever is sooner" };

function InviteList({ reload }) {
  const [rows, setRows] = useState([]);
  const load = () => api.get("/people/invites").then((r) => setRows(r.data.invites || [])).catch(() => {});
  useEffect(() => { load(); }, [reload]);
  const act = async (id, what) => {
    try { const r = await api.post(`/people/invites/${id}/${what}`); notify("saved", what === "resend" ? "Invite sent again" : "Invite revoked", what === "resend" ? "The earlier link no longer works." : ""); if (r.data.link && !r.data.emailed) copy(r.data.link); load(); }
    catch (e) { notify("gap", "Not done", errText(e)); }
  };
  if (!rows.length) return null;
  return (
    <div className="surface-card p-6 lg:col-span-2" data-testid="invite-list">
      <h3 className="font-semibold">Invitations</h3>
      <table className="mt-3 w-full text-[14px]"><thead className="text-left text-ink-secondary"><tr><th className="py-1">Email</th><th>Group</th><th>Status</th><th>Expires</th><th /></tr></thead>
        <tbody>{rows.map((i) => (
          <tr key={i.invite_id} className="border-t border-border-subtle" data-testid={`invite-row-${i.invite_id}`}>
            <td className="py-2">{i.email}</td><td>{i.policy_group}</td><td>{i.status}</td><td>{fmtDate(i.expires_at)}</td>
            <td className="text-right whitespace-nowrap">{i.status === "pending" && <>
              <Button size="sm" variant="outline" onClick={() => act(i.invite_id, "resend")} data-testid={`invite-resend-${i.invite_id}`}>Resend</Button>
              <Button size="sm" variant="ghost" onClick={() => act(i.invite_id, "revoke")} data-testid={`invite-revoke-${i.invite_id}`}>Revoke</Button></>}</td>
          </tr>))}</tbody></table>
    </div>
  );
}
const copy = (t) => navigator.clipboard?.writeText(t).then(() => notify("saved", "Link copied", t));

function BulkInvite({ sites }) {
  const [f, setF] = useState({ emails: "", policy_group: "worker", site_id: "", expires_at: "" });
  const [res, setRes] = useState(null);
  const send = async () => {
    try { const r = await api.post("/people/invites/bulk", f); setRes(r.data); notify("saved", "Invites created", r.data.summary); }
    catch (e) { notify("gap", "Invites not sent", errText(e)); }
  };
  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <div className="surface-card p-6 space-y-4">
        <Field label="Email addresses" required hint="Paste from a spreadsheet or email. Commas, spaces and new lines all work.">
          <textarea rows={6} className={`${inputCls} h-auto py-2`} value={f.emails} onChange={(e) => setF({ ...f, emails: e.target.value })} data-testid="invite-emails" />
        </Field>
        <Field label="Policy group" required>
          <select className={inputCls} value={f.policy_group} onChange={(e) => setF({ ...f, policy_group: e.target.value })} data-testid="invite-group">{GROUPS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </Field>
        <Field label="Site" hint="Leave blank for every site the group allows.">
          <select className={inputCls} value={f.site_id} onChange={(e) => setF({ ...f, site_id: e.target.value })} data-testid="invite-site"><option value="">No single site</option>{sites.map((s) => <option key={s.site_id} value={s.site_id}>{s.name}</option>)}</select>
        </Field>
        {f.policy_group === "external" && <Field label="Access ends on" required><DateInput className={inputCls} value={f.expires_at} onChange={(e) => setF({ ...f, expires_at: e.target.value })} data-testid="invite-expires" /></Field>}
        <Button onClick={send} data-testid="invite-send">Send Invites</Button>
      </div>
      <div className="surface-card p-6" data-testid="invite-results">
        <h3 className="font-semibold">What Happens Next</h3>
        <p className="mt-1 text-[14px] text-ink-secondary">Each person gets a single-use link to set their own password, complete their profile and upload their own credentials. This link lasts {EXPIRY[f.policy_group]}, and never past the end of a trial.</p>
        <p className="mt-2 text-[14px] font-semibold" data-testid="invite-no-cost">An invitation grants no paid capacity and costs nothing.</p>
        {res && <ul className="mt-4 space-y-2 text-[13.5px]">
          {res.sent.map((s) => <li key={s.email} className="flex items-center gap-2"><CheckCircle className="text-success" size={16} />{s.email}<span className="text-ink-muted">{s.emailed ? "emailed" : "email not configured, copy the link"}</span><button type="button" className="ml-auto text-brand-700" onClick={() => copy(s.link)} aria-label={`Copy link for ${s.email}`}><Copy size={16} /></button></li>)}
          {res.skipped.map((s) => <li key={s.email} className="text-ink-muted">{s.email}: {s.reason}</li>)}
        </ul>}
      </div>
      <InviteList reload={res} />
    </div>
  );
}

function SelfRegister() {
  const [link, setLink] = useState(null);
  useEffect(() => { api.get("/people/self-register").then((r) => setLink(r.data.url.startsWith("http") ? r.data.url : `${window.location.origin}/join/${r.data.token}`)); }, []);
  const rotate = async () => { const r = await api.post("/people/self-register/rotate"); setLink(`${window.location.origin}/join/${r.data.token}`); notify("edited", "New link created", "The old QR code no longer works."); };
  return (
    <div className="surface-card p-6 grid md:grid-cols-[auto,1fr] gap-8 items-center" data-testid="self-register">
      <div className="bg-white p-4 rounded-lg border border-border-subtle inline-block">{link && <QRCodeSVG value={link} size={200} data-testid="self-register-qr" />}</div>
      <div>
        <h3 className="font-display text-[22px] font-semibold">Print This And Put It At The Site Entrance</h3>
        <p className="mt-2 text-[14.5px] text-ink-secondary">Workers scan it, enter their details, upload credentials and complete the site induction on the spot. They land as pending until a manager approves them in one tap.</p>
        <p className="mt-4 font-mono text-[13px] break-all bg-surface-sunken rounded px-3 py-2" data-testid="self-register-link">{link}</p>
        <div className="mt-4 flex gap-2">
          <Button onClick={() => copy(link)} data-testid="self-register-copy"><Copy size={16} className="mr-1" />Copy Link</Button>
          <Button variant="outline" onClick={() => window.print()} data-testid="self-register-print">Print</Button>
          <Button variant="outline" onClick={rotate} data-testid="self-register-rotate"><ArrowsClockwise size={16} className="mr-1" />New Link</Button>
        </div>
      </div>
    </div>
  );
}

function Contractors() {
  const [rows, setRows] = useState([]);
  const [f, setF] = useState({ business_name: "", contact_email: "", abn: "" });
  const load = () => api.get("/contractors").then((r) => setRows(r.data.contractors));
  useEffect(() => { load(); }, []);
  const add = async () => {
    try { const r = await api.post("/contractors", f); notify("saved", `${f.business_name} invited`, "They manage their own people and insurances from the portal link."); setF({ business_name: "", contact_email: "", abn: "" }); copy(r.data.link); load(); }
    catch (e) { notify("gap", "Contractor not invited", errText(e)); }
  };
  return (
    <div className="space-y-6">
      <div className="surface-card p-6 grid md:grid-cols-4 gap-4 items-end">
        <Field label="Business name" required><input className={inputCls} value={f.business_name} onChange={(e) => setF({ ...f, business_name: e.target.value })} data-testid="contractor-name" /></Field>
        <Field label="Contact email" required><input className={inputCls} value={f.contact_email} onChange={(e) => setF({ ...f, contact_email: e.target.value })} data-testid="contractor-email" /></Field>
        <Field label="ABN"><input className={inputCls} value={f.abn} onChange={(e) => setF({ ...f, abn: e.target.value })} data-testid="contractor-abn" /></Field>
        <Button onClick={add} data-testid="contractor-invite">Invite Contractor</Button>
      </div>
      <ul className="grid md:grid-cols-2 gap-4">
        {rows.map((c) => (
          <li key={c.contractor_id} className="surface-card p-5" data-testid={`contractor-${c.contractor_id}`}>
            <div className="flex items-center gap-2"><span className="font-semibold">{c.business_name}</span>
              {c.expired_count > 0 && <span className="text-[12px] px-2 h-6 inline-flex items-center rounded-sm bg-danger/10 text-danger">{c.expired_count} expired</span>}
              <button type="button" className="ml-auto text-brand-700 text-[13px] font-semibold" onClick={() => copy(c.link)} data-testid={`contractor-copy-${c.contractor_id}`}>Copy Portal Link</button></div>
            <p className="mt-1 text-[13.5px] text-ink-secondary">{c.people.length} people · {c.documents.length} documents · next expiry {c.next_expiry ? fmtDate(c.next_expiry) : "none on file"}</p>
            <ul className="mt-2 text-[13px] text-ink-muted">{c.documents.map((d) => <li key={d.document_id}>{d.doc_type} until {fmtDate(d.expiry_date)}</li>)}</ul>
          </li>
        ))}
        {rows.length === 0 && <li className="text-ink-muted text-[14px]">No contractors yet. Invite one and they keep their own people and insurances current.</li>}
      </ul>
    </div>
  );
}

function Pending() {
  const [rows, setRows] = useState(null);
  const load = () => api.get("/people/pending").then((r) => setRows(r.data.pending));
  useEffect(() => { load(); }, []);
  const approve = async (w) => { await api.post(`/people/pending/${w.worker_id}/approve`); notify("saved", `${w.name} approved`, "They are now an active worker. Credentials still need verifying."); load(); };
  return (
    <ul className="space-y-3" data-testid="pending-list">
      {rows?.length === 0 && <li className="text-ink-muted text-[14px]">Nobody is waiting for approval.</li>}
      {rows?.map((w) => (
        <li key={w.worker_id} className="surface-card p-5 flex flex-wrap items-center gap-3" data-testid={`pending-${w.worker_id}`}>
          <div><p className="font-semibold">{w.name}</p><p className="text-[13px] text-ink-muted">{w.phone} · {w.credentials.length} credentials uploaded · induction acknowledged</p></div>
          <Button className="ml-auto" onClick={() => approve(w)} data-testid={`approve-${w.worker_id}`}>Approve</Button>
        </li>
      ))}
    </ul>
  );
}

function Overrides() {
  const [rows, setRows] = useState(null);
  useEffect(() => { api.get("/clearance-overrides").then((r) => setRows(r.data.overrides)).catch(() => setRows([])); }, []);
  return (
    <div className="surface-card overflow-x-auto" data-testid="overrides-report">
      <table className="w-full text-[13.5px]"><thead className="bg-surface-sunken text-left"><tr>{["Worker", "Reason", "Blocked by", "By", "When", "State"].map((h) => <th key={h} className="px-4 py-2 font-semibold">{h}</th>)}</tr></thead>
        <tbody>{rows?.map((o) => <tr key={o.override_id} className="border-t border-border-subtle"><td className="px-4 py-2">{o.worker_name}</td><td className="px-4 py-2">{o.reason}</td><td className="px-4 py-2">{o.blockers.map((b) => b.label).join(", ")}</td><td className="px-4 py-2">{o.by_name}</td><td className="px-4 py-2">{new Date(o.created_at).toLocaleString("en-AU")}</td><td className="px-4 py-2">{o.active ? "Active for this shift" : "Ended"}</td></tr>)}</tbody></table>
      {rows?.length === 0 && <p className="p-4 text-ink-muted">No overrides recorded.</p>}
    </div>
  );
}

export default function PeopleAccess() {
  const [sp, setSp] = useSearchParams();
  const tab = sp.get("tab") || "invite";
  const [sites, setSites] = useState([]);
  const pol = usePolicy();
  useEffect(() => { api.get("/sites").then((r) => setSites(r.data)).catch(() => {}); }, []);
  if (!pol.loading && !pol.caps.includes("manage_people")) return <div data-testid="people-access-page"><PageHeader title="People Access" context="Your access does not include inviting or approving people." /></div>;
  return (
    <div data-testid="people-access-page">
      <PageHeader title="People Access" context="Four ways to add people: invite by email, a QR code at the gate, contractors adding their own, or import a spreadsheet." />
      <Tabs value={tab} onChange={(t) => setSp({ tab: t })} testid="people-tabs" tabs={[["invite", "Invite By Email"], ["qr", "QR Self Registration"], ["contractors", "Contractors"], ["pending", "Waiting For Approval"], ["overrides", "Clearance Overrides"]]} />
      {tab === "invite" && <BulkInvite sites={sites} />}
      {tab === "qr" && <SelfRegister />}
      {tab === "contractors" && <Contractors />}
      {tab === "pending" && <Pending />}
      {tab === "overrides" && <Overrides />}
    </div>
  );
}
