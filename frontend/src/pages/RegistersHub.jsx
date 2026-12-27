import { Link } from "react-router-dom";
import { useCapabilities } from "@/context/CapabilitiesContext";
import PageHeader from "@/components/shell/PageHeader";
import { NavIcon } from "@/components/shell/shellUtils";

const REGISTER_KEYS = ["hazards", "first_aid", "plant", "substances", "inspections", "swms_revisions", "sites", "actions", "competency"];

export default function RegistersHub() {
  const { caps } = useCapabilities();
  const items = (caps?.modules || []).filter((m) => REGISTER_KEYS.includes(m.key) && m.allowed);
  const icon = Object.fromEntries((caps?.search_items || []).map((s) => [s.key, s.icon]));
  return (
    <div data-testid="registers-hub">
      <PageHeader title="Registers" context="Every register your industry requires, kept in one place so an auditor can see them together." />
      {!caps && <div className="h-32 rounded-lg bg-surface-sunken animate-pulse" />}
      <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {items.map((m) => (
          <li key={m.key}>
            <Link to={m.path} className="surface-card flex gap-3 p-4 hover:border-border-strong transition-colors duration-[80ms]" data-testid={`register-link-${m.key}`}>
              <span className="w-9 h-9 rounded-md bg-surface-sunken inline-flex items-center justify-center shrink-0"><NavIcon name={icon[m.key]} /></span>
              <span>
                <span className="block font-semibold text-[15px]">{m.label}</span>
                <span className="block text-[13.5px] text-ink-secondary">{m.description}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
