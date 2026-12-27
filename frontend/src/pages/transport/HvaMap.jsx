import { EvidenceMapView } from "@/components/EvidenceMapView";

export default function HvaMap() {
  return <EvidenceMapView endpoint="/hva/evidence-map" markBase="/hva/evidence-map" eyebrow="Heavy Vehicle Accreditation" title="HVA Evidence Map" packLabel="Build the HVA Audit Pack" testid="hva-map" />;
}
