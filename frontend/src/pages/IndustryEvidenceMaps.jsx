import { toast } from "sonner";
import api from "@/lib/api";
import { EvidenceMapView } from "@/components/EvidenceMapView";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function FoodSafetyMap() {
  return <EvidenceMapView endpoint="/evidence-maps/food" markBase="/evidence-maps/food" eyebrow="Food Safety and Council Inspections" title="Food Safety Evidence Map" packLabel="Build the Inspector Pack" testid="food-map" />;
}

function Category({ d, load }) {
  const set = (v) => api.put("/evidence-maps/aged-care/category", { category: v }).then(() => { toast.success("Registration category saved"); load(); }).catch((e) => toast.error(e?.response?.data?.detail || "Not saved"));
  return (
    <section className="surface-card p-5 flex flex-wrap items-center gap-4" data-testid="aged-category">
      <div className="flex-1 min-w-[240px]"><p className="font-semibold text-[16px]">Your registration category</p>
        <p className="text-[13px] text-ink-secondary">The standards you are audited against depend on the categories you are registered for.{d.not_applicable?.length ? ` Not audited for this category: ${d.not_applicable.join(", ")}.` : ""}</p></div>
      <Select value={d.category} onValueChange={set}>
        <SelectTrigger className="w-full sm:w-[560px] max-w-full min-h-11 h-auto py-2 text-left whitespace-normal [&>span]:line-clamp-none" data-testid="aged-category-select"><SelectValue /></SelectTrigger>
        <SelectContent className="max-w-[min(92vw,640px)]">{d.categories.map((c) => <SelectItem key={c.value} value={c.value} className="whitespace-normal py-2.5" data-testid={`aged-category-${c.value}`}>{c.label}{c.standards ? ` (${c.standards} standards)` : " (no standards audit)"}</SelectItem>)}</SelectContent>
      </Select>
    </section>
  );
}

export function AgedCareMap() {
  return <EvidenceMapView endpoint="/evidence-maps/aged-care" markBase="/evidence-maps/aged-care" eyebrow="Aged Care Quality" title="Aged Care Standards Map" packLabel="Build the Standards Pack" testid="aged-map" header={(d, load) => <Category d={d} load={load} />} />;
}
