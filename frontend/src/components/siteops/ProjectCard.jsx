import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Buildings, NavigationArrow, Phone } from "@phosphor-icons/react";
import api from "@/lib/api";

const Row = ({ label, value, testid, children }) => (value || children) ? (
  <div className="grid grid-cols-[120px_1fr] gap-3 py-2.5 border-b border-border-subtle last:border-0" data-testid={testid}>
    <span className="text-[14px] font-semibold text-ink-secondary">{label}</span><span className="text-[15px]">{children || value}</span>
  </div>) : null;

export function SiteMap({ p, className = "h-[260px]" }) {
  if (!p?.map_url) return <div className={`${className} rounded-lg bg-surface-sunken grid place-items-center text-[14px] text-ink-secondary`} data-testid="project-map-missing">Map appears once the address is set</div>;
  return <iframe title={`Map of ${p.project_name}`} src={p.map_url} className={`${className} w-full rounded-lg border border-border-subtle`} data-testid="project-map" />;
}

// The worker's project card: map, client, address, manager, access pass, and a switcher when they work across several projects.
export function ProjectCard({ p, projects = [], current, onChange, compact }) {
  const [pass, setPass] = useState(null);
  const [pick, setPick] = useState(false);
  useEffect(() => { api.get("/siteops/passport").then((r) => setPass(r.data)).catch(() => {}); }, []);
  if (!p) return null;
  return (
    <section className={compact ? "" : "rounded-lg border border-border-strong bg-surface overflow-hidden"} data-testid="project-card">
      {!compact && <div className="flex items-center justify-between gap-3 bg-[#1e1b4b] text-white px-4 py-3">
        <p role="heading" aria-level={2} className="font-display text-[20px] font-semibold flex items-center gap-2 text-white"><Buildings size={22} />Project Details</p>
        {projects.length > 1 && <button type="button" onClick={() => setPick(!pick)} className="h-10 px-4 rounded-md bg-white/15 border border-white/40 font-semibold hover:bg-white/25" data-testid="project-change">Change</button>}
      </div>}
      {pick && <ul className="border-b border-border-subtle" data-testid="project-picker">{projects.map((x) => (
        <li key={x.site_id}><button type="button" onClick={() => { setPick(false); onChange?.(x.site_id); }} className={`w-full text-left px-4 min-h-[48px] hover:bg-brand-50 ${x.site_id === current ? "font-bold" : ""}`} data-testid={`project-pick-${x.site_id}`}>
          {x.name} <span className="text-[13px] text-ink-secondary">{x.group === "upcoming" ? "· upcoming" : ""}</span></button></li>))}</ul>}
      <div className={`grid lg:grid-cols-[1fr_minmax(0,1.1fr)] gap-4 ${compact ? "" : "p-4"}`}>
        <div>
          <Row label="Project Name" value={p.project_name} testid="project-name" />
          <Row label="Client Name" value={[p.client_name, p.client_abn && `(ABN ${p.client_abn})`].filter(Boolean).join(" ")} testid="project-client" />
          <Row label="Address" value={p.address} testid="project-address" />
          <Row label="Manager" testid="project-manager">{p.manager_name && <span className="flex flex-wrap items-center gap-2">{p.manager_name}
            {p.manager_phone && <a href={`tel:${p.manager_phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1 h-9 px-3 rounded-md border border-border-strong font-semibold" data-testid="project-manager-call"><Phone size={16} />{p.manager_phone}</a>}</span>}</Row>
          <Row label="Starts" value={p.start_date && new Date(p.start_date).toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })} testid="project-start" />
          <Row label="Site Hours" value={p.access_hours} testid="project-hours" />
          <Row label="Parking" value={p.parking} testid="project-parking" />
          <Row label="PPE" value={(p.ppe || []).join(", ")} testid="project-ppe" />
          <Row label="Bring" value={p.what_to_bring} testid="project-bring" />
          <div className="flex flex-wrap items-center gap-3 mt-3">
            {!compact && pass?.qr_code && <div className="flex items-center gap-3 rounded-lg bg-[#312e81] text-white p-3" data-testid="project-access-pass"><div className="bg-white p-1.5 rounded"><QRCodeSVG value={pass.qr_code} size={64} /></div><span className="font-semibold">Access Pass</span></div>}
            <a href={p.navigate_url} target="_blank" rel="noreferrer" className="h-12 px-4 inline-flex items-center gap-2 rounded-md bg-brand text-ink-inverse font-semibold" data-testid="project-directions"><NavigationArrow size={18} />Directions</a>
          </div>
        </div>
        <SiteMap p={p} />
      </div>
    </section>
  );
}
