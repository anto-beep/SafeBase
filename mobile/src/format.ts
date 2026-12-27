export const auDate = (v?: string | null) => (v ? new Date(v.length === 10 ? `${v}T00:00:00` : v).toLocaleDateString("en-AU") : "—");
export const statusLabel = (s?: string) => (s || "draft").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
export const svc = (a: any) => (a.service_days_left == null ? "" : a.service_days_left < 0 ? ` (overdue by ${-a.service_days_left} days)` : a.service_days_left <= 14 ? ` (due in ${a.service_days_left} days)` : "");

const pad = (n: number) => String(n).padStart(2, "0");
export const todayAu = () => { const d = new Date(); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
// DD/MM/YYYY -> YYYY-MM-DD, or null when it is not a real date
export const auToIsoDate = (v: string) => {
  const m = v.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${pad(mo)}-${pad(d)}`;
};
