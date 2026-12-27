import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { UploadSimple, ClipboardText } from "@phosphor-icons/react";
import api from "@/lib/api";
import { notify } from "@/lib/notify";
import PageHeader from "@/components/shell/PageHeader";
import { Button } from "@/components/ui/button";

const TARGETS = [["", "Do not import"], ["name", "Full name"], ["first_name", "First name"], ["last_name", "Last name"], ["phone", "Mobile"], ["email", "Email"], ["start_date", "Start date"], ["employment_type", "Employment type"], ["role", "Role"], ["trade", "Trade"], ["date_of_birth", "Date of birth"], ["white_card_number", "White card number"]];
const GUESS = { name: "name", fullname: "name", firstname: "first_name", first: "first_name", lastname: "last_name", surname: "last_name", mobile: "phone", phone: "phone", email: "email", startdate: "start_date", started: "start_date", employmenttype: "employment_type", type: "employment_type", role: "role", position: "role", trade: "trade", dob: "date_of_birth", dateofbirth: "date_of_birth", whitecard: "white_card_number" };
const norm = (s) => s.toLowerCase().replace(/[^a-z]/g, "");

function parse(text) {
  const lines = text.replace(/\r/g, "").split("\n").filter((l) => l.trim());
  if (lines.length < 2) return { headers: [], rows: [] };
  const sep = lines[0].includes("\t") ? "\t" : ",";
  const split = (l) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, ""));
  const headers = split(lines[0]);
  return { headers, rows: lines.slice(1).map((l) => Object.fromEntries(split(l).map((v, i) => [headers[i], v]))) };
}

export default function ImportPeople() {
  const [text, setText] = useState("");
  const [mapping, setMapping] = useState({});
  const [preview, setPreview] = useState(null);
  const [done, setDone] = useState(null);
  const { headers, rows } = useMemo(() => parse(text), [text]);
  const load = (t) => {
    setText(t); setPreview(null); setDone(null);
    const p = parse(t);
    setMapping(Object.fromEntries(p.headers.map((h) => [h, GUESS[norm(h)] || ""])));
  };
  const onFile = (e) => { const f = e.target.files?.[0]; if (f) f.text().then(load); };
  const body = { rows, mapping: Object.fromEntries(Object.entries(mapping).filter(([, v]) => v)) };
  const doPreview = async () => setPreview((await api.post("/imports/workers/preview", body)).data);
  const commit = async () => {
    const r = await api.post("/imports/workers/commit", body);
    setDone(r.data);
    notify("saved", "Import complete", r.data.summary, { label: "Undo", onClick: async () => { const u = await api.post(`/imports/${r.data.batch_id}/undo`); notify("deleted", "Import undone", u.data.summary); setDone(null); } });
  };
  return (
    <div data-testid="import-page">
      <PageHeader title="Import People" crumbs={[{ label: "Workers", to: "/dashboard/workers" }, { label: "Import" }]} context="Upload a spreadsheet or paste a table. Map the columns, preview, then commit. Importing never changes your plan or your bill." />
      <div className="grid md:grid-cols-2 gap-4">
        <label className="surface-card p-5 flex items-center gap-3 cursor-pointer hover:border-brand-300" data-testid="import-file-label">
          <UploadSimple size={24} className="text-brand-600" aria-hidden="true" />
          <span><span className="block font-semibold">Upload a CSV</span><span className="text-[13px] text-ink-muted">Export from Excel or Google Sheets as CSV</span></span>
          <input type="file" accept=".csv,.tsv,.txt" className="sr-only" onChange={onFile} data-testid="import-file" />
        </label>
        <div className="surface-card p-5">
          <p className="flex items-center gap-2 font-semibold"><ClipboardText size={20} className="text-brand-600" aria-hidden="true" />Or paste a table</p>
          <textarea value={text} onChange={(e) => load(e.target.value)} placeholder={"Name, Mobile, Start date\nDale Mwangi, 0400 111 222, 2026-11-01"} className="mt-2 w-full h-24 p-2 rounded-md border border-border-strong font-mono text-[12px]" data-testid="import-paste" aria-label="Paste a table" />
        </div>
      </div>
      {headers.length > 0 && (
        <section className="mt-6 surface-card p-5" data-testid="import-mapping">
          <h2 className="font-display font-semibold text-[18px]">Map Your Columns</h2>
          <p className="context-line">{rows.length} rows found. A full name, or first and last name, is <span className="req-tag ml-0">Required</span> in every row.</p>
          <div className="mt-3 grid sm:grid-cols-2 lg:grid-cols-3 gap-3">{headers.map((h) => (
            <label key={h} className="text-[13px] font-medium">{h}
              <select value={mapping[h] || ""} onChange={(e) => setMapping({ ...mapping, [h]: e.target.value })} className="mt-1 w-full h-10 px-2 rounded-md border border-border-strong bg-surface" data-testid={`import-map-${h}`}>{TARGETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            </label>
          ))}</div>
          <Button className="mt-4" onClick={doPreview} data-testid="import-preview-btn">Preview Import</Button>
        </section>
      )}
      {preview && !done && (
        <section className="mt-6 surface-card p-5" data-testid="import-preview">
          <p className="font-semibold" data-testid="import-summary">{preview.summary}</p>
          <table className="mt-3 w-full text-[13px]"><thead><tr className="text-left text-ink-muted"><th className="py-1">Row</th><th>Name</th><th>Mobile</th><th>Start date</th><th>Status</th></tr></thead>
            <tbody>{preview.to_add.map((w) => <tr key={w.row} className="border-t border-border-subtle"><td className="py-1.5 font-mono">{w.row}</td><td>{w.name}</td><td>{w.phone || "—"}</td><td>{w.start_date || "—"}</td><td>{w.incomplete ? "Incomplete" : "Complete"}</td></tr>)}</tbody></table>
          {preview.errors.length > 0 && <ul className="mt-3 text-[13px] text-danger" data-testid="import-errors">{preview.errors.map((e) => <li key={e.row}>Row {e.row}: {e.reason}</li>)}</ul>}
          {preview.duplicates.length > 0 && <ul className="mt-3 text-[13px] text-warning" data-testid="import-dupes">{preview.duplicates.map((d) => <li key={d.row}>Row {d.row}: {d.name} looks like existing worker {d.matches}. Not imported, so nothing merges silently.</li>)}</ul>}
          <Button className="mt-4" disabled={!preview.to_add_count} onClick={commit} data-testid="import-commit-btn">Add {preview.to_add_count} Workers</Button>
        </section>
      )}
      {done && <p className="mt-6 surface-card p-5" role="status" data-testid="import-done">{done.summary} <Link to="/dashboard/workers" className="text-brand font-semibold">View workers</Link></p>}
    </div>
  );
}
