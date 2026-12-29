import { TabsList, TabsTrigger } from "@/components/ui/tabs";

export const panel = "rounded-2xl bg-white border border-[var(--border-subtle)] shadow-[0_20px_50px_-35px_rgba(49,46,129,0.4)] p-5 md:p-7";

// Large icon tabs for industry operations screens. tabs: [value, label, sub, Icon]
export function PremiumTabsList({ tabs, prefix }) {
  const cols = tabs.length > 6 ? "xl:grid-cols-4" : "xl:grid-cols-6";
  return (
    <TabsList className={`w-full h-auto p-2 grid grid-cols-2 md:grid-cols-3 ${cols} gap-2 rounded-2xl bg-white border border-[var(--border-subtle)] shadow-[0_20px_50px_-30px_rgba(49,46,129,0.45)]`}>
      {tabs.map(([v, label, sub, Icon]) => (
        <TabsTrigger key={v} value={v} data-testid={`${prefix}-tab-${v}`}
          className="group h-auto justify-start gap-3 rounded-xl px-4 py-3.5 text-left whitespace-normal text-[var(--ink)] border border-transparent transition-[background-color,box-shadow,transform] hover:bg-[var(--surface-sunken)] data-[state=active]:bg-gradient-to-br data-[state=active]:from-[#312e81] data-[state=active]:to-[#4338ca] data-[state=active]:text-white data-[state=active]:shadow-[0_12px_28px_-12px_rgba(67,56,202,0.9)] data-[state=active]:-translate-y-0.5">
          <span className="shrink-0 w-11 h-11 rounded-xl inline-flex items-center justify-center bg-[#eef2ff] text-[#4338ca] group-data-[state=active]:bg-white/15 group-data-[state=active]:text-white"><Icon size={22} weight="duotone" aria-hidden="true" /></span>
          <span className="min-w-0"><span className="block font-display font-bold text-[17px] leading-tight">{label}</span><span className="block mt-0.5 text-[13px] font-normal text-[var(--ink-secondary)] group-data-[state=active]:text-[#e0e7ff]">{sub}</span></span>
        </TabsTrigger>
      ))}
    </TabsList>
  );
}

export function SummaryTile({ label, value, note, tone = "#4338ca", testid }) {
  return (
    <div className="rounded-2xl bg-white border border-[var(--border-subtle)] p-5 shadow-[0_16px_40px_-30px_rgba(49,46,129,0.5)] relative overflow-hidden" data-testid={testid}>
      <span className="absolute inset-x-0 top-0 h-1" style={{ background: tone }} aria-hidden="true" />
      <p className="text-[14px] font-semibold text-[var(--ink-secondary)]">{label}</p>
      <p className="mt-2 font-mono font-semibold text-[34px] leading-none" style={{ color: tone }}>{value ?? "—"}</p>
      {note && <p className="mt-2 text-[13.5px] text-[var(--ink-secondary)]">{note}</p>}
    </div>
  );
}
