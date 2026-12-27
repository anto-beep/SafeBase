import { toast } from "sonner";

const EDGE = { saved: "var(--success)", edited: "var(--info)", deleted: "var(--danger)", gap: "var(--warning)" };
const DURATION = { saved: 4000, edited: 8000, deleted: 10000, gap: 10000 };

/**
 * The four confirmation shapes. Always name the record and what changed.
 * notify("edited", "Credential updated", "White card expiry changed from 14/03/2027 to 02/04/2029.", { label: "Undo", onClick })
 */
export function notify(kind, title, description, action) {
  return toast(title, {
    description,
    duration: DURATION[kind],
    action: action ? { label: action.label, onClick: action.onClick } : undefined,
    style: { borderLeft: `4px solid ${EDGE[kind]}` },
    className: `sb-toast-${kind}`,
  });
}

export const fmtDate = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-AU", { day: "2-digit", month: "2-digit", year: "numeric" });
};
