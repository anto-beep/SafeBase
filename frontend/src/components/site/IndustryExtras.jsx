import { titleCase } from "@/lib/titleCase";
import { Link } from "react-router-dom";
import { CalendarCheck, Lightning, ArrowRight, Scales } from "@phosphor-icons/react";
import { Band, Container, Eyebrow, H2 } from "@/components/site/Primitives";

export function ChangedSection({ x, slug }) {
  return (
    <Band testid="industry-changed">
      <div className="grid lg:grid-cols-12 gap-10">
        <div className="lg:col-span-4 lg:sticky lg:top-24 self-start">
          <Eyebrow>What changed</Eyebrow>
          <H2 className="mt-2">{x.changedTitle}</H2>
          <p className="mt-4 text-[16px] leading-[26px] text-ink-secondary">{x.changedLead}</p>
          <p className="mt-6 inline-flex items-start gap-2 rounded-lg bg-brand-50 border border-brand-100 p-4 text-[14px] text-brand-800" data-testid="industry-changed-checked">
            <CalendarCheck size={20} className="shrink-0 mt-0.5" aria-hidden="true" />{x.checked}
          </p>
        </div>
        <ol className="lg:col-span-8 space-y-4">
          {x.changed.map(([t, d], i) => (
            <li key={t} className="relative rounded-xl bg-surface border border-border-subtle p-6 pl-16 hover:border-brand-300 transition-colors duration-150" data-testid={`industry-changed-${slug}-${i}`}>
              <span className="absolute left-5 top-6 h-8 w-8 rounded-full bg-brand text-ink-inverse grid place-items-center text-[14px] font-semibold">{i + 1}</span>
              <h3 className="font-semibold text-[17px]">{t}</h3>
              <p className="mt-2 text-[15px] leading-[24px] text-ink-secondary">{d}</p>
            </li>
          ))}
        </ol>
      </div>
    </Band>
  );
}

export function DayOneSection({ x, slug }) {
  return (
    <section className="py-16 md:py-24 bg-brand-900 text-ink-inverse" data-testid="industry-day-one">
      <Container className="grid lg:grid-cols-12 gap-10 items-start">
        <div className="lg:col-span-5">
          <p className="inline-flex items-center gap-2 text-[14px] font-semibold text-brand-200"><Lightning size={18} weight="fill" aria-hidden="true" />Configured on day one</p>
          <h2 className="mt-3 font-display font-semibold text-[28px] md:text-[34px] leading-[1.15] tracking-[-0.02em] [text-wrap:balance] !text-white">{x.dayOneTitle}</h2>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to={`/register?industry=${slug}`} className="inline-flex items-center h-11 px-5 rounded-md bg-surface text-brand-800 text-[15px] font-semibold hover:bg-brand-50" data-testid="industry-day-one-trial">Start 14 Day Free Trial</Link>
            {x.dayOneLink && <Link to={x.dayOneLink.to} className="inline-flex items-center gap-2 h-11 px-5 rounded-md border border-brand-300 text-ink-inverse text-[15px] font-semibold hover:bg-brand-800" data-testid="industry-day-one-link">{titleCase(x.dayOneLink.label)}<ArrowRight size={16} aria-hidden="true" /></Link>}
          </div>
        </div>
        <div className="lg:col-span-7 space-y-5">
          {x.dayOne.map((t) => <p key={t.slice(0, 24)} className="text-[16px] leading-[27px] text-brand-100">{t}</p>)}
        </div>
      </Container>
    </section>
  );
}

export function HonestLine({ text }) {
  return (
    <Band wash testid="industry-honest">
      <div className="max-w-[72ch] rounded-2xl bg-surface border border-border-subtle p-7 md:p-9 shadow-sm">
        <p className="inline-flex items-center gap-2 text-[14px] font-semibold text-brand-700"><Scales size={20} aria-hidden="true" />The honest version.</p>
        <p className="mt-3 text-[16px] leading-[27px] text-ink-secondary">{text}</p>
        <Link to="/compare" className="mt-5 inline-flex items-center gap-2 text-[15px] font-semibold text-brand-700 hover:underline" data-testid="industry-honest-compare">How We Compare, Including Where We Lose<ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
    </Band>
  );
}
