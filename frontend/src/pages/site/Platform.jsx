import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CaretDown } from "@phosphor-icons/react";
import MarketingLayout from "@/components/marketing/Layout";
import ProductScreen from "@/components/site/ProductScreens";
import { CtaRow, PageHero, Section, useHashScroll, usePageMeta } from "@/components/site/Blocks";
import { PLATFORM_V2 as P } from "@/data/website.v2";
import { titleCase } from "@/lib/titleCase";

function Group({ g, open, toggle, wash }) {
  return (
    <Section id={g.id} title={g.title} wash={wash} testid={`platform-group-${g.id}`}>
      {(g.alias || []).map((a) => <span key={a} id={a} className="block -mt-20 pt-20" aria-hidden="true" />)}
      <div className="grid lg:grid-cols-12 gap-8 items-start">
        <ul className="lg:col-span-7 space-y-3">
          {g.items.map(([t, d], i) => {
            const on = open || i < 2;
            return (
              <li key={t} className="sbx-card rounded-2xl border border-border-subtle bg-surface p-6 shadow-xs">
                <h3 className="font-display font-bold text-[19px]">{titleCase(t)}</h3>
                {on && <p className="mt-2 text-[15.5px] leading-[25px] text-ink-secondary">{d}</p>}
              </li>
            );
          })}
          {g.items.length > 2 && (
            <button type="button" aria-expanded={open} onClick={toggle} className="inline-flex items-center gap-2 min-h-11 px-4 rounded-md border border-border-strong font-semibold hover:bg-surface-hover" data-testid={`platform-expand-${g.id}`}>
              {open ? "Show Less" : `Show All ${g.items.length} Details`}<CaretDown size={16} className={open ? "rotate-180" : ""} aria-hidden="true" />
            </button>
          )}
        </ul>
        <div className="lg:col-span-5 min-w-0"><ProductScreen name={g.screen} />{g.link && <Link to={g.link[1]} className="mt-5 inline-flex items-center gap-2 font-semibold text-brand-800 hover:underline" data-testid={`platform-link-${g.id}`}>{g.link[0]} <ArrowRight size={16} aria-hidden="true" /></Link>}</div>
      </div>
    </Section>
  );
}

export default function Platform() {
  usePageMeta("/platform");
  const [open, setOpen] = useState({});
  const groupOf = (id) => P.groups.find((g) => g.id === id || (g.alias || []).includes(id))?.id;
  useHashScroll(P.anchorMap, (id) => { const g = groupOf(id); if (g) setOpen((o) => ({ ...o, [g]: true })); });
  return (
    <MarketingLayout>
      <PageHero testid="platform-hero" eyebrow={P.eyebrow} h1={P.h1} lede={P.lede} ctas={P.groups.map((g) => [g.title, `#${g.id}`])} />
      {P.groups.map((g, i) => <Group key={g.id} g={g} wash={i % 2 === 0} open={!!open[g.id]} toggle={() => setOpen((o) => ({ ...o, [g.id]: !o[g.id] }))} />)}
      <Section id="next" tone="dark" title="See It With Your Own Team" testid="platform-next"><CtaRow ctas={[["See the worker app", "/platform/workers"], ["Compare plans", "/pricing"]]} testid="platform-next-cta" /></Section>
    </MarketingLayout>
  );
}
