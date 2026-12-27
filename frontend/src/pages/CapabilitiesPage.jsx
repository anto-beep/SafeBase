import { useState } from "react";
import api from "@/lib/api";
import { useCapabilities } from "@/context/CapabilitiesContext";
import PageHeader from "@/components/shell/PageHeader";
import { Switch } from "@/components/ui/switch";

export default function CapabilitiesPage() {
  const { caps, setCaps } = useCapabilities();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const toggle = async (key, on) => {
    setBusy(key);
    setError(null);
    try {
      const r = await api.put(`/capabilities/optional/${key}`, { on });
      setCaps(r.data);
    } catch (e) {
      setError(e?.response?.data?.detail || "That change did not save. Try again.");
    } finally { setBusy(null); }
  };
  return (
    <div data-testid="capabilities-page">
      <PageHeader
        title="Capabilities"
        crumbs={[{ label: "Settings", to: "/dashboard/settings" }, { label: "Capabilities" }]}
        context="Optional parts of SafeBase. Turn one on and it appears under Settings in the menu."
      />
      {error && <p role="alert" className="mb-3 text-[13.5px] text-danger">{error}</p>}
      <ul className="surface-card divide-y divide-border-subtle">
        {(caps?.optional || []).map((o) => (
          <li key={o.key} className="flex items-center gap-4 p-4">
            <div className="flex-1">
              <label htmlFor={`cap-${o.key}`} className="font-semibold text-[15px]">{o.label}</label>
              <p className="text-[13.5px] text-ink-secondary">{o.description}</p>
              {!o.available && <p className="text-[12px] text-ink-muted mt-1">Not included in your current plan.</p>}
            </div>
            <span className="text-[13px] text-ink-muted w-8">{o.on ? "On" : "Off"}</span>
            <Switch id={`cap-${o.key}`} checked={o.on} disabled={!o.available || busy === o.key} onCheckedChange={(v) => toggle(o.key, v)} data-testid={`capability-toggle-${o.key}`} />
          </li>
        ))}
      </ul>
    </div>
  );
}
