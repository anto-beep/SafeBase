import MarketingLayout from "@/components/marketing/Layout";
import { Container } from "@/components/site/Primitives";

/** Long-form content page: hero, then titled blocks in a readable column with a side index. */
export default function ContentPage({ eyebrow, title, lede, blocks, testid, aside }) {
  return (
    <MarketingLayout>
      <section className="bg-[image:var(--gradient-wash)]" data-testid={testid}>
        <Container className="py-16 md:py-20">
          <p className="text-[13.5px] font-semibold text-brand-600">{eyebrow}</p>
          <h1 className="mt-2 font-display font-semibold text-[34px] md:text-[46px] leading-[1.06] [text-wrap:balance] max-w-[30ch] tracking-[-0.03em] max-w-[20ch]">{title}</h1>
          {lede && <p className="mt-5 text-[17px] text-ink-secondary max-w-[60ch]">{lede}</p>}
        </Container>
      </section>
      <Container className="py-14 md:py-20 grid lg:grid-cols-12 gap-10">
        <nav className="hidden lg:block lg:col-span-3" aria-label="On this page">
          <ul className="sticky top-24 space-y-1 border-l border-border-subtle">
            {blocks.map((b) => <li key={b.title}><a href={`#${b.title.toLowerCase().replace(/[^a-z]+/g, "-")}`} className="block pl-4 py-1.5 text-[13.5px] text-ink-secondary hover:text-brand-700 hover:border-l-2 hover:border-brand-600 -ml-px">{b.title}</a></li>)}
          </ul>
        </nav>
        <div className="lg:col-span-6 space-y-10">
          {blocks.map((b) => (
            <section key={b.title} id={b.title.toLowerCase().replace(/[^a-z]+/g, "-")} className="scroll-mt-24">
              <h2 className="font-display font-semibold text-[24px] leading-[1.2]">{b.title}</h2>
              {(Array.isArray(b.text) ? b.text : [b.text]).map((t) => <p key={t.slice(0, 24)} className="mt-3 text-[16px] leading-[26px] text-ink-secondary">{t}</p>)}
            </section>
          ))}
        </div>
        {aside && <aside className="lg:col-span-3">{aside}</aside>}
      </Container>
    </MarketingLayout>
  );
}
