import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { MapTrifold } from "@phosphor-icons/react";
import api from "@/lib/api";
import { loadGooglePlaces } from "@/components/AddressAutocomplete";

const tone = (n) => (n >= 3 ? "#be123c" : n >= 1 ? "#b45309" : "#047857");

// Locations on a map. Each marker shows its open incident count as a number, not just a colour.
export default function SitesMap({ label = "Locations" }) {
  const box = useRef(null);
  const nav = useNavigate();
  const [sites, setSites] = useState([]);
  const [err, setErr] = useState("");
  useEffect(() => { api.get("/sites-map").then((r) => setSites(r.data.sites)); }, []);
  const placed = sites.filter((s) => s.lat != null && s.lng != null);
  useEffect(() => {
    if (!placed.length || !box.current) return;
    loadGooglePlaces().then((g) => {
      const map = new g.maps.Map(box.current, { center: { lat: placed[0].lat, lng: placed[0].lng }, zoom: 10, mapTypeControl: false, streetViewControl: false });
      const bounds = new g.maps.LatLngBounds();
      const info = new g.maps.InfoWindow();
      placed.forEach((s) => {
        const m = new g.maps.Marker({
          position: { lat: s.lat, lng: s.lng }, map, title: `${s.name}: ${s.open_incidents} open incidents`,
          label: { text: String(s.open_incidents), color: "#ffffff", fontWeight: "700" },
          icon: { path: g.maps.SymbolPath.CIRCLE, scale: 16, fillColor: tone(s.open_incidents), fillOpacity: 1, strokeColor: "#ffffff", strokeWeight: 3 },
        });
        m.addListener("click", () => {
          info.setContent(`<div style="font-family:inherit;min-width:180px"><strong>${s.name.replace(/</g, "&lt;")}</strong><br/>${s.open_incidents} open of ${s.incidents} incidents<br/><a href="/dashboard/sites/${s.site_id}" style="color:#3730a3;font-weight:600">Open location</a></div>`);
          info.open({ map, anchor: m });
        });
        bounds.extend(m.getPosition());
      });
      if (placed.length > 1) map.fitBounds(bounds, 48);
    }).catch(() => setErr("The map could not load. Locations are still listed below."));
  }, [sites]); // eslint-disable-line react-hooks/exhaustive-deps
  const missing = sites.filter((s) => s.lat == null || s.lng == null);
  return (
    <section className="surface-card p-6" data-testid="sites-map">
      <h2 className="font-display text-[20px] font-semibold flex items-center gap-2"><MapTrifold size={22} className="text-brand-700" aria-hidden="true" />{label} on the map</h2>
      <p className="text-[14px] text-ink-secondary mt-1">The number on each marker is its open incidents. Green has none, amber has one or two, red has three or more. Click a marker to open the location.</p>
      {placed.length ? <div ref={box} className="mt-4 h-[380px] rounded-xl border border-border-subtle overflow-hidden" data-testid="sites-map-canvas" /> : <p className="mt-4 rounded-lg border border-dashed border-border-strong p-6 text-center text-ink-secondary" data-testid="sites-map-empty">Pick an address from the suggestions when you add a location and it appears here.</p>}
      {err && <p className="mt-2 text-[14px] text-warning" role="alert">{err}</p>}
      {missing.length > 0 && <p className="mt-3 text-[14px]">Not on the map yet: {missing.map((s, i) => <button key={s.site_id} type="button" onClick={() => nav(`/dashboard/sites/${s.site_id}`)} className="text-brand-700 underline mr-2" data-testid={`sites-map-missing-${s.site_id}`}>{s.name}{i < missing.length - 1 ? "," : ""}</button>)}</p>}
    </section>
  );
}
